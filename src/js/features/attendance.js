/**
 * Attendance tracker.
 * Supports two modes:
 * - "subject": per-subject attendance (normal subjects only, never back subjects)
 * - "daily": one tick per day with green/red calendar view across months
 *
 * Target: 80% attendance. Holidays are excluded from calculations in both modes.
 */

import { getSettings, getStorage, saveSettings } from "../core/storage.js";
import { listSubjects } from "../core/subjects.js";
import { createDatePairElement, getTodayIso } from "../core/dates.js";
import { escapeHtml, formatPercent } from "../core/ui.js";

export const TARGET_RATIO = 0.8;

/**
 * Pure attendance calculator for 80% target.
 * Holidays are excluded completely before calling or via status === "holiday".
 *
 * Formulas:
 * - Let P = present, A = absent, T = P + A (total counted classes/days)
 * - If T === 0: percentage is null, needToAttend = 0, canMiss = 0, behind = false.
 * - Percentage = (P / T) * 100
 * - To reach 80%: (P + x) / (T + x) >= 0.8  =>  P + x >= 0.8T + 0.8x  =>  0.2x >= 0.8T - P  =>  x >= 4T - 5P
 * - How many can still miss while staying >= 80%: P / (T + m) >= 0.8  =>  P >= 0.8T + 0.8m  =>  m <= floor(P / 0.8 - T) = floor(1.25*P - T)
 */
export function calculateAttendanceStats(present, absent, targetRatio = TARGET_RATIO) {
  const p = Math.max(0, Math.floor(Number(present) || 0));
  const a = Math.max(0, Math.floor(Number(absent) || 0));
  const total = p + a;

  if (total === 0) {
    return {
      present: 0,
      absent: 0,
      total: 0,
      percentage: null,
      behind: false,
      needToAttend: 0,
      canMiss: 0,
    };
  }

  const ratio = p / total;
  const percentage = Math.round(ratio * 1000) / 10;
  const behind = ratio < targetRatio;

  let needToAttend = 0;
  let canMiss = 0;

  if (behind) {
    // Exact integer ceiling without float drift for targetRatio = 0.8
    const exactNeed = (targetRatio * total - p) / (1 - targetRatio);
    needToAttend = Math.max(0, Math.ceil(exactNeed - 1e-9));
  } else {
    const exactMiss = p / targetRatio - total;
    canMiss = Math.max(0, Math.floor(exactMiss + 1e-9));
  }

  return {
    present: p,
    absent: a,
    total,
    percentage,
    behind,
    needToAttend,
    canMiss,
  };
}

/**
 * Record id format:
 * - daily:   "daily:YYYY-MM-DD"
 * - subject: "subj:<subjectId>:YYYY-MM-DD"
 * status: "present" | "absent" | "holiday"
 */
export async function setAttendanceRecord(
  { mode, dateIso, subjectId = null, status },
  storage = getStorage()
) {
  const id = mode === "daily" ? `daily:${dateIso}` : `subj:${subjectId}:${dateIso}`;
  if (!status) {
    await storage.delete("attendance", id);
    return null;
  }
  const record = { id, mode, dateIso, subjectId, status };
  await storage.put("attendance", record);
  return record;
}

export async function listAttendanceRecords(storage = getStorage()) {
  return storage.getAll("attendance");
}

export async function getAttendanceSummary(storage = getStorage()) {
  const [settings, subjects, records] = await Promise.all([
    getSettings(storage),
    listSubjects(storage),
    listAttendanceRecords(storage),
  ]);

  const holidayDates = new Set(
    records.filter((r) => r.status === "holiday").map((r) => r.dateIso)
  );

  if (settings.attendanceMode === "daily") {
    const dailyRows = records.filter(
      (r) => r.mode === "daily" && !holidayDates.has(r.dateIso)
    );
    const present = dailyRows.filter((r) => r.status === "present").length;
    const absent = dailyRows.filter((r) => r.status === "absent").length;
    return {
      mode: "daily",
      overall: calculateAttendanceStats(present, absent),
      bySubject: [],
      holidaysCount: holidayDates.size,
      semesterLengthMonths: settings.semesterLengthMonths || 6,
    };
  }

  const validSubjectIds = new Set(subjects.map((s) => s.id));
  const subjRows = records.filter(
    (r) =>
      r.mode === "subject" &&
      validSubjectIds.has(r.subjectId) &&
      !holidayDates.has(r.dateIso)
  );

  let totalPresent = 0;
  let totalAbsent = 0;

  const bySubject = subjects.map((subject) => {
    const rows = subjRows.filter((r) => r.subjectId === subject.id);
    const present = rows.filter((r) => r.status === "present").length;
    const absent = rows.filter((r) => r.status === "absent").length;
    totalPresent += present;
    totalAbsent += absent;
    return {
      subject,
      stats: calculateAttendanceStats(present, absent),
    };
  });

  return {
    mode: "subject",
    overall: calculateAttendanceStats(totalPresent, totalAbsent),
    bySubject,
    holidaysCount: holidayDates.size,
    semesterLengthMonths: settings.semesterLengthMonths || 6,
  };
}

let calendarOffsetMonths = 0;

function getMonthCells(year, monthIndex) {
  const firstDay = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDay; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) {
    const mm = String(monthIndex + 1).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    cells.push({ day: d, iso: `${year}-${mm}-${dd}` });
  }
  return cells;
}

export async function renderAttendanceView(container, { settings }) {
  const [summary, subjects, records] = await Promise.all([
    getAttendanceSummary(),
    listSubjects(),
    listAttendanceRecords(),
  ]);
  const todayIso = getTodayIso();
  const recordMap = new Map(records.map((r) => [r.id, r]));

  const overallText =
    summary.overall.percentage === null ? "No records yet" : formatPercent(summary.overall.percentage);

  container.innerHTML = `
    <div class="card" style="margin-bottom: 1rem;">
      <div class="row-actions" style="justify-content: space-between;">
        <div>
          <p class="card__title">Overall attendance (${summary.mode === "daily" ? "Daily mode" : "Subject-wise mode"})</p>
          <p class="card__value">${overallText}</p>
          <p class="card__meta">
            ${summary.overall.present} present · ${summary.overall.absent} missed · ${summary.holidaysCount} holiday(s) excluded
          </p>
        </div>
        <div>
          ${
            summary.overall.total === 0
              ? `<span class="badge">Target: 80%</span>`
              : summary.overall.behind
                ? `<span class="badge badge--danger">Attend ${summary.overall.needToAttend} more to reach 80%</span>`
                : `<span class="badge">Can still miss ${summary.overall.canMiss}</span>`
          }
        </div>
      </div>

      ${
        summary.overall.behind
          ? `<div class="notice notice--danger" style="margin-top: 0.75rem;">Your attendance is below 80%. You need <strong>${summary.overall.needToAttend}</strong> consecutive ${summary.mode === "daily" ? "day(s)" : "class(es)"} to catch up.</div>`
          : ""
      }

      <div class="row-actions" style="margin-top: 1rem;">
        <div class="field" style="flex: 1 1 160px; margin-bottom: 0;">
          <label class="field__label" for="att-mode">Mode</label>
          <select class="select" id="att-mode">
            <option value="subject" ${summary.mode === "subject" ? "selected" : ""}>Subject-wise</option>
            <option value="daily" ${summary.mode === "daily" ? "selected" : ""}>Daily (1 tick/day)</option>
          </select>
        </div>
        <div class="field" style="flex: 1 1 140px; margin-bottom: 0;">
          <label class="field__label" for="att-sem-months">Semester length (months)</label>
          <input class="input" id="att-sem-months" type="number" min="1" max="12" value="${summary.semesterLengthMonths}" />
        </div>
        <div class="field" style="flex: 1 1 160px; margin-bottom: 0;">
          <label class="field__label" for="att-date">Selected date</label>
          <input class="input" id="att-date" type="date" value="${todayIso}" />
        </div>
      </div>
      <div id="att-date-pair" style="margin-top: 0.5rem;"></div>
    </div>

    <div id="att-body"></div>
  `;

  const datePairWrap = container.querySelector("#att-date-pair");
  const dateInput = container.querySelector("#att-date");
  datePairWrap.appendChild(createDatePairElement(dateInput.value, settings.showNepaliDate));

  container.querySelector("#att-mode").addEventListener("change", async (e) => {
    const next = await saveSettings({ attendanceMode: e.target.value });
    Object.assign(settings, next);
    await renderAttendanceView(container, { settings });
  });

  container.querySelector("#att-sem-months").addEventListener("change", async (e) => {
    const months = Math.max(1, Math.min(12, Number(e.target.value) || 6));
    const next = await saveSettings({ semesterLengthMonths: months });
    Object.assign(settings, next);
  });

  const body = container.querySelector("#att-body");

  async function drawBodyForDate(selectedIso) {
    datePairWrap.innerHTML = "";
    datePairWrap.appendChild(createDatePairElement(selectedIso, settings.showNepaliDate));

    const isHoliday = recordMap.get(`daily:${selectedIso}`)?.status === "holiday";

    if (summary.mode === "daily") {
      const currentStatus = recordMap.get(`daily:${selectedIso}`)?.status || "";
      const refDate = new Date();
      refDate.setMonth(refDate.getMonth() + calendarOffsetMonths);
      const year = refDate.getFullYear();
      const monthIndex = refDate.getMonth();
      const monthName = refDate.toLocaleString("en-US", { month: "long", year: "numeric" });
      const cells = getMonthCells(year, monthIndex);

      body.innerHTML = `
        <div class="card" style="margin-bottom: 1rem;">
          <h3>Mark ${escapeHtml(selectedIso)}</h3>
          <div class="row-actions">
            <button type="button" class="btn ${currentStatus === "present" ? "btn--primary" : ""}" data-daily="present">Present</button>
            <button type="button" class="btn ${currentStatus === "absent" ? "btn--danger" : ""}" data-daily="absent">Missed</button>
            <button type="button" class="btn" data-daily="holiday">${currentStatus === "holiday" ? "Holiday ✓" : "Mark holiday"}</button>
            <button type="button" class="btn" data-daily="">Clear</button>
          </div>
        </div>

        <div class="card">
          <div class="row-actions" style="justify-content: space-between; margin-bottom: 0.75rem;">
            <button type="button" class="btn btn--sm" id="cal-prev">Previous</button>
            <strong>${escapeHtml(monthName)}</strong>
            <button type="button" class="btn btn--sm" id="cal-next">Next</button>
          </div>
          <div style="display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; text-align: center;">
            ${["S", "M", "T", "W", "T", "F", "S"].map((d) => `<div class="field__hint">${d}</div>`).join("")}
            ${cells
              .map((c) => {
                if (!c) return `<div></div>`;
                const rec = recordMap.get(`daily:${c.iso}`);
                let bg = "var(--color-surface-muted)";
                let color = "var(--color-text)";
                if (rec?.status === "present") {
                  bg = "var(--color-success)";
                  color = "#ffffff";
                } else if (rec?.status === "absent") {
                  bg = "var(--color-danger)";
                  color = "#ffffff";
                } else if (rec?.status === "holiday") {
                  bg = "var(--color-warning-soft)";
                  color = "var(--color-warning)";
                }
                return `<button type="button" class="btn btn--sm" data-pick-date="${c.iso}" style="min-width: 0; padding: 0; background: ${bg}; color: ${color}; border-color: transparent;">${c.day}</button>`;
              })
              .join("")}
          </div>
        </div>
      `;

      body.querySelectorAll("[data-daily]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          await setAttendanceRecord({
            mode: "daily",
            dateIso: selectedIso,
            status: btn.dataset.daily,
          });
          await renderAttendanceView(container, { settings });
        });
      });

      body.querySelector("#cal-prev").addEventListener("click", () => {
        calendarOffsetMonths -= 1;
        drawBodyForDate(selectedIso);
      });
      body.querySelector("#cal-next").addEventListener("click", () => {
        calendarOffsetMonths += 1;
        drawBodyForDate(selectedIso);
      });
      body.querySelectorAll("[data-pick-date]").forEach((btn) => {
        btn.addEventListener("click", () => {
          dateInput.value = btn.dataset.pickDate;
          drawBodyForDate(btn.dataset.pickDate);
        });
      });
      return;
    }

    // Subject-wise mode
    if (!subjects.length) {
      body.innerHTML = `<div class="empty-state">Add your subjects in <strong>Subjects</strong> first to track subject-wise attendance.</div>`;
      return;
    }

    body.innerHTML = `
      <div class="card" style="margin-bottom: 1rem;">
        <div class="row-actions" style="justify-content: space-between;">
          <span><strong>Date:</strong> ${escapeHtml(selectedIso)} ${isHoliday ? '<span class="badge badge--warning">Holiday</span>' : ""}</span>
          <button type="button" class="btn btn--sm" id="btn-toggle-holiday">${isHoliday ? "Remove holiday" : "Mark day as holiday"}</button>
        </div>
      </div>

      <div class="dashboard-grid">
        ${summary.bySubject
          .map(({ subject, stats }) => {
            const rec = recordMap.get(`subj:${subject.id}:${selectedIso}`);
            const st = isHoliday ? "holiday" : rec?.status || "";
            return `
              <section class="card">
                <p class="card__title">${escapeHtml(subject.name)} ${subject.code ? `<span class="badge">${escapeHtml(subject.code)}</span>` : ""}</p>
                <p class="card__value">${stats.percentage === null ? "—" : formatPercent(stats.percentage)}</p>
                <p class="card__meta">${stats.present}/${stats.total} present · ${
                  stats.total === 0
                    ? "Not marked yet"
                    : stats.behind
                      ? `Need ${stats.needToAttend} more`
                      : `Can miss ${stats.canMiss}`
                }</p>
                <div class="row-actions" style="margin-top: 0.75rem;">
                  <button type="button" class="btn btn--sm ${st === "present" ? "btn--primary" : ""}" data-subj="${escapeHtml(subject.id)}" data-status="present" ${isHoliday ? "disabled" : ""}>Present</button>
                  <button type="button" class="btn btn--sm ${st === "absent" ? "btn--danger" : ""}" data-subj="${escapeHtml(subject.id)}" data-status="absent" ${isHoliday ? "disabled" : ""}>Missed</button>
                  <button type="button" class="btn btn--sm" data-subj="${escapeHtml(subject.id)}" data-status="" ${isHoliday ? "disabled" : ""}>Clear</button>
                </div>
              </section>
            `;
          })
          .join("")}
      </div>
    `;

    body.querySelector("#btn-toggle-holiday").addEventListener("click", async () => {
      await setAttendanceRecord({
        mode: "daily",
        dateIso: selectedIso,
        status: isHoliday ? "" : "holiday",
      });
      await renderAttendanceView(container, { settings });
    });

    body.querySelectorAll("[data-subj]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await setAttendanceRecord({
          mode: "subject",
          subjectId: btn.dataset.subj,
          dateIso: selectedIso,
          status: btn.dataset.status,
        });
        await renderAttendanceView(container, { settings });
      });
    });
  }

  dateInput.addEventListener("change", () => drawBodyForDate(dateInput.value));
  await drawBodyForDate(dateInput.value);
}
