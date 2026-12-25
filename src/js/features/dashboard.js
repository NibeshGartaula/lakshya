/**
 * Visual Dashboard widgets:
 * - Study Forest (matches Focus Timer Overall Study exactly; title has no bracket count)
 * - Attendance percentage ring (target 80%)
 * - Progress bars for assignments and syllabus (hidden only when both are off)
 * - Exam countdown in months, weeks, and days
 * - Nearest assignments list
 * - Topics to revise (linked to Focus Timer sessions + Syllabus when enabled)
 * - Quiz score visual bar
 * - Marks chart with Day / Week / Month / Year time frame selector
 * - Study streak with fire icon + embedded heatmap based on total app-open time (NEVER hidden)
 */

import { DEFAULT_ENABLED_FEATURES, getSettings, getStorage } from "../core/storage.js";
import { listSubjectsForStudy } from "../core/subjects.js";
import { getTodayIso, formatAdDate, formatBsDate } from "../core/dates.js";
import { getDayActiveMinutes } from "../core/app-time-tracker.js";
import { getAttendanceSummary } from "./attendance.js";
import { getLastQuizScore } from "./flashcards.js";
import { formatActiveDuration, getHeatmapLevel } from "./heatmap.js";
import {
  computeDayCompletion,
  computeRecentCompletionSeries,
  getMissedTasksForDate,
  getYesterdayIso,
  requestOpenMissedSection,
} from "./todos.js";
import {
  EXTRA_SUBJECT_ID,
  OVERALL_VIEW_ID,
  buildForestSvg,
  ensureSubjectTreeAssignments,
  getForestSessionsForView,
} from "../core/forest-svg.js";
import { daysBetweenIso, escapeHtml, formatPercent } from "../core/ui.js";

export function formatCountdownBreakdown(daysLeft) {
  if (daysLeft === null || !Number.isFinite(daysLeft)) return null;
  if (daysLeft < 0) return { past: true, months: 0, weeks: 0, days: Math.abs(daysLeft), label: `${Math.abs(daysLeft)} day(s) ago` };
  if (daysLeft === 0) return { past: false, months: 0, weeks: 0, days: 0, label: "Today" };

  const months = Math.floor(daysLeft / 30);
  const remAfterMonths = daysLeft % 30;
  const weeks = Math.floor(remAfterMonths / 7);
  const days = remAfterMonths % 7;

  const parts = [];
  if (months > 0) parts.push(`${months} mo`);
  if (weeks > 0) parts.push(`${weeks} wk`);
  if (days > 0 || parts.length === 0) parts.push(`${days} d`);
  return { past: false, months, weeks, days, label: parts.join(" · ") };
}

/**
 * Compute consecutive active-day streak ending today (or yesterday grace).
 * Works with both legacy `minutes` and new `activeSeconds`.
 */
export function computeStudyStreak(studyRows, todayIso = getTodayIso()) {
  const days = new Set(
    (studyRows || []).filter((r) => getDayActiveMinutes(r) > 0).map((r) => r.id)
  );
  if (!days.size) return 0;

  const today = new Date(`${todayIso}T00:00:00Z`);
  if (!days.has(todayIso)) {
    const yest = new Date(today);
    yest.setUTCDate(yest.getUTCDate() - 1);
    if (!days.has(yest.toISOString().slice(0, 10))) {
      return 0;
    }
    today.setUTCDate(today.getUTCDate() - 1);
  }

  let streak = 0;
  const cursor = new Date(today);
  while (days.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

export function filterMarksByTimeframe(marks, timeframe = "month", todayIso = getTodayIso()) {
  const days = timeframe === "day" ? 1 : timeframe === "week" ? 7 : timeframe === "year" ? 365 : 30;
  const start = new Date(`${todayIso}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  const startIso = start.toISOString().slice(0, 10);
  return (marks || [])
    .filter((m) => m.date >= startIso && m.date <= todayIso)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

export function formatTimeAgoDays(daysAgo) {
  const d = Math.max(0, Math.floor(Number(daysAgo) || 0));
  if (d === 0) return "today";
  if (d === 1) return "1 day ago";
  if (d < 7) return `${d} days ago`;
  const weeks = Math.floor(d / 7);
  if (d < 30) return weeks === 1 ? "1 week ago" : `${weeks} weeks ago`;
  const months = Math.floor(d / 30);
  return months === 1 ? "1 month ago" : `${months} months ago`;
}

/**
 * Build revision reminders from Focus Timer sessions.
 * Shows only subject name, how long ago, and duration — never a topic name.
 */
export function buildFocusRevisionReminders(focusSessions, subjects, todayIso = getTodayIso()) {
  const subjectNames = new Map((subjects || []).map((s) => [s.id, s.name]));
  const latestBySubject = new Map();

  for (const s of focusSessions || []) {
    const sid = s?.subjectId;
    if (!sid || sid === EXTRA_SUBJECT_ID || !subjectNames.has(sid)) continue;
    const prev = latestBySubject.get(sid);
    const key = s.completedAt || s.dateIso || "";
    if (!prev || key > (prev.completedAt || prev.dateIso || "")) {
      latestBySubject.set(sid, s);
    }
  }

  const reminders = [];
  for (const [sid, session] of latestBySubject.entries()) {
    const dateIso = session.dateIso || (session.completedAt ? session.completedAt.slice(0, 10) : null);
    if (!dateIso) continue;
    const daysAgo = daysBetweenIso(dateIso, todayIso);
    if (daysAgo === null || daysAgo < 1) continue;
    const mins = Math.max(1, Number(session.minutes) || 0);
    const subjectName = subjectNames.get(sid);
    reminders.push({
      subjectId: sid,
      subjectName,
      daysAgo,
      minutes: mins,
      text: `You studied ${subjectName} ${formatTimeAgoDays(daysAgo)} (${mins} min). Time to revise.`,
    });
  }

  reminders.sort((a, b) => b.daysAgo - a.daysAgo);
  return reminders;
}

function buildAttendanceRingSvg(pct) {
  const r = 38;
  const c = 2 * Math.PI * r;
  const safe = Math.max(0, Math.min(100, pct));
  const offset = c - (safe / 100) * c;
  const strokeColor = safe >= 80 ? "var(--color-success)" : "var(--color-danger)";
  return `
    <svg viewBox="0 0 96 96" width="96" height="96" role="img" aria-label="Attendance ${safe}%">
      <circle cx="48" cy="48" r="${r}" fill="none" stroke="var(--color-surface-muted)" stroke-width="10" />
      <circle cx="48" cy="48" r="${r}" fill="none" stroke="${strokeColor}" stroke-width="10"
        stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        stroke-linecap="round" transform="rotate(-90 48 48)" />
      <text x="48" y="53" text-anchor="middle" font-size="16" font-weight="700" fill="var(--color-text)">${Math.round(safe)}%</text>
    </svg>
  `;
}

function buildTodoRingSvg(percentage) {
  const safe = Math.min(100, Math.max(0, Number(percentage) || 0));
  const r = 38;
  const c = 2 * Math.PI * r;
  const offset = c - (safe / 100) * c;
  const strokeColor = safe >= 80 ? "var(--color-success)" : safe >= 40 ? "var(--color-primary)" : "var(--color-warning)";
  return `
    <svg viewBox="0 0 96 96" width="96" height="96" role="img" aria-label="To-Do completion ${Math.round(safe)}%">
      <circle cx="48" cy="48" r="${r}" fill="none" stroke="var(--color-surface-muted)" stroke-width="10" />
      <circle cx="48" cy="48" r="${r}" fill="none" stroke="${strokeColor}" stroke-width="10"
        stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        stroke-linecap="round" transform="rotate(-90 48 48)" />
      <text x="48" y="53" text-anchor="middle" font-size="16" font-weight="700" fill="var(--color-text)">${Math.round(safe)}%</text>
    </svg>
  `;
}

function buildTodoBarChartSvg(series) {
  const w = 320;
  const h = 92;
  const padX = 8;
  const padTop = 8;
  const padBottom = 18;
  const chartH = h - padTop - padBottom;
  const count = series.length || 14;
  const slotW = (w - padX * 2) / count;
  const barW = Math.max(6, slotW - 5);
  const bars = series
    .map((pt, i) => {
      const barH = pt.total > 0 ? Math.max(3, (pt.pct / 100) * chartH) : 2;
      const x = padX + i * slotW + (slotW - barW) / 2;
      const y = padTop + chartH - barH;
      const fill = pt.total === 0
        ? "var(--color-surface-muted)"
        : pt.pct >= 80
          ? "var(--color-success)"
          : pt.pct > 0
            ? "var(--color-primary)"
            : "var(--color-danger)";
      const title = `${pt.dateIso}: ${pt.total ? `${pt.done}/${pt.total} (${pt.pct}%)` : "No tasks"}`;
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="3" fill="${fill}"><title>${escapeHtml(title)}</title></rect>`;
    })
    .join("");
  const firstLabel = series[0]?.dateIso?.slice(5) || "";
  const lastLabel = series[series.length - 1]?.dateIso?.slice(5) || "";
  return `
    <div class="todo-chart-wrap">
      <svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="14-day To-Do completion percentage bar chart">
        <line x1="${padX}" y1="${padTop + chartH}" x2="${w - padX}" y2="${padTop + chartH}" stroke="var(--color-border-strong)" />
        ${bars}
        <text x="${padX}" y="${h - 4}" font-size="9" fill="var(--color-text-soft)">${escapeHtml(firstLabel)}</text>
        <text x="${w - padX}" y="${h - 4}" text-anchor="end" font-size="9" fill="var(--color-text-soft)">${escapeHtml(lastLabel)}</text>
      </svg>
    </div>
  `;
}

function buildMarksChartSvg(items) {
  const w = 340;
  const h = 115;
  const pad = 18;
  const pts = items.map((it, i) => {
    const pct = it.fullMarks > 0 ? Math.min(100, Math.max(0, (it.score / it.fullMarks) * 100)) : 0;
    const x = items.length === 1 ? w / 2 : pad + (i / (items.length - 1)) * (w - pad * 2);
    const y = h - pad - (pct / 100) * (h - pad * 2);
    return { x, y, pct, label: it.testName };
  });
  const line = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  return `
    <svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="Marks percentage chart">
      <line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="var(--color-border-strong)" />
      <line x1="${pad}" y1="${pad}" x2="${w - pad}" y2="${pad}" stroke="var(--color-border)" stroke-dasharray="3 3" />
      ${pts.length > 1 ? `<polyline fill="none" stroke="var(--color-primary)" stroke-width="2.5" points="${line}" />` : ""}
      ${pts.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="var(--color-primary)"><title>${escapeHtml(p.label)}: ${p.pct.toFixed(1)}%</title></circle>`).join("")}
    </svg>
  `;
}

function buildFireSvg(isLit) {
  return `
    <svg class="fire-icon ${isLit ? "fire-icon--lit" : "fire-icon--off"}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12.5 2c.6 3.2-.6 5.2-2.2 6.8C9.2 9.9 8 11.4 8 13.5a4 4 0 0 0 8 0c0-1.4-.5-2.7-1.4-3.7 2.2 1.2 3.9 3.6 3.9 6.2A6.5 6.5 0 0 1 12 22a6.5 6.5 0 0 1-6.5-6.5c0-3.2 2-5.7 4-7.6C11 6.4 12.2 4.7 12.5 2z" />
    </svg>
  `;
}

function buildMiniHeatmapHtml(studyRows, timeframe, todayIso) {
  const map = new Map((studyRows || []).map((r) => [r.id, getDayActiveMinutes(r)]));
  const totalDays = timeframe === "day" ? 1 : timeframe === "week" ? 7 : timeframe === "year" ? 182 : 30;
  const cols = timeframe === "day" ? 1 : timeframe === "week" ? 7 : timeframe === "year" ? 26 : 10;
  const start = new Date(`${todayIso}T00:00:00Z`);
  let cells = "";
  for (let i = totalDays - 1; i >= 0; i -= 1) {
    const dt = new Date(start);
    dt.setUTCDate(dt.getUTCDate() - i);
    const iso = dt.toISOString().slice(0, 10);
    const mins = map.get(iso) || 0;
    const lvl = getHeatmapLevel(mins);
    const sizeStyle = timeframe === "day" ? "width: 44px; height: 44px;" : "";
    cells += `<span class="mini-heat-cell" title="${iso}: ${formatActiveDuration(mins)}" style="background: var(--heat-${lvl}); ${sizeStyle}"></span>`;
  }
  return `<div class="mini-heat-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">${cells}</div>`;
}

let activeTimeframe = "month";

export async function renderDashboardView(container, { settings: passedSettings, navigate }) {
  const storage = getStorage();
  const [
    freshSettings,
    subjects,
    attendance,
    assignments,
    syllabusRows,
    exams,
    focusSessions,
    studyRows,
    marks,
    todoItems,
  ] = await Promise.all([
    getSettings(storage),
    listSubjectsForStudy(true, storage),
    getAttendanceSummary(storage),
    storage.getAll("assignments"),
    storage.getAll("syllabus"),
    storage.getAll("exams"),
    storage.getAll("focusSessions"),
    storage.getAll("studyMinutesByDay"),
    storage.getAll("marks"),
    storage.getAll("todoItems"),
  ]);

  const settings = freshSettings || passedSettings;
  const feat = { ...DEFAULT_ENABLED_FEATURES, ...(settings.enabledFeatures || {}) };
  const { treeMap } = ensureSubjectTreeAssignments(subjects, settings.subjectTreeMap);

  const todayIso = getTodayIso();
  const pendingAssignments = assignments
    .filter((a) => !a.done)
    .sort((a, b) => String(a.deadline || "9999").localeCompare(String(b.deadline || "9999")));
  const doneAssignmentsCount = assignments.filter((a) => a.done).length;
  const assignPct = assignments.length ? (doneAssignmentsCount / assignments.length) * 100 : 0;

  const totalTopics = syllabusRows.reduce((acc, u) => acc + (u.topics?.length || 0), 0);
  const doneTopics = syllabusRows.reduce((acc, u) => acc + (u.topics?.filter((t) => t.done).length || 0), 0);
  const syllabusPct = totalTopics ? (doneTopics / totalTopics) * 100 : 0;

  const dueTopics = [];
  if (feat.syllabus) {
    for (const u of syllabusRows) {
      for (const t of u.topics || []) {
        if (t.done && t.nextRevisionDate && t.nextRevisionDate <= todayIso) {
          dueTopics.push(t);
        }
      }
    }
  }
  const focusReminders = buildFocusRevisionReminders(focusSessions, subjects, todayIso);

  const nextExam = exams
    .filter((e) => e.date || e.windowStart)
    .sort((a, b) => String(a.date || a.windowStart).localeCompare(String(b.date || b.windowStart)))[0];
  const examTarget = nextExam ? nextExam.date || nextExam.windowStart : null;
  const examBreakdown = examTarget ? formatCountdownBreakdown(daysBetweenIso(todayIso, examTarget)) : null;

  const streak = computeStudyStreak(studyRows, todayIso);
  const quizScore = getLastQuizScore();
  const filteredMarks = filterMarksByTimeframe(marks, activeTimeframe, todayIso);

  // Shared Overall Study forest data (identical to Focus Timer Overall Study tab)
  const overallForestSessions = getForestSessionsForView(focusSessions, {
    view: OVERALL_VIEW_ID,
    treeMap,
    showExtraInOverall: Boolean(settings.showExtraInOverall),
  });

  container.innerHTML = "";

  // Time frame selector bar (Day / Week / Month / Year)
  const tfBar = document.createElement("div");
  tfBar.className = "row-actions";
  tfBar.style.justifyContent = "space-between";
  tfBar.style.marginBottom = "1rem";
  tfBar.innerHTML = `
    <span class="card__meta">Time frame for charts & heatmap</span>
    <div class="timeframe-bar" role="group" aria-label="Chart time frame">
      ${["day", "week", "month", "year"]
        .map(
          (tf) =>
            `<button type="button" class="timeframe-btn" data-tf="${tf}" aria-pressed="${activeTimeframe === tf}">${tf.charAt(0).toUpperCase() + tf.slice(1)}</button>`
        )
        .join("")}
    </div>
  `;
  tfBar.querySelectorAll("[data-tf]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTimeframe = btn.dataset.tf;
      renderDashboardView(container, { settings, navigate });
    });
  });
  container.appendChild(tfBar);

  const grid = document.createElement("div");
  grid.className = "dashboard-grid";

  // 1. Study Forest (wide) — NO bracket text in title, exact same forest as Focus Timer Overall Study
  const forestCard = document.createElement("section");
  forestCard.className = "card widget widget--wide";
  forestCard.innerHTML = `
    <div class="widget__head">
      <h2 class="widget__title">Study Forest</h2>
      <button type="button" class="btn btn--sm" data-go="focus">Open timer</button>
    </div>
    ${buildForestSvg(overallForestSessions)}
    ${
      overallForestSessions.length
        ? `<p class="card__meta">Matches your Overall Study forest in Focus Timer.</p>`
        : `<div class="row-actions" style="justify-content: center; margin-top: 0.5rem;"><button type="button" class="btn btn--primary btn--sm" data-go="focus">Start Focus Timer</button></div>`
    }
  `;
  grid.appendChild(forestCard);

  // 2. Attendance Ring (hidden if attendance feature is off)
  if (feat.attendance) {
    const attCard = document.createElement("section");
    attCard.className = "card widget";
    attCard.innerHTML = `
      <div class="widget__head">
        <h2 class="widget__title">Attendance</h2>
        <button type="button" class="btn btn--sm" data-go="attendance">Mark</button>
      </div>
      ${
        attendance.overall.total === 0
          ? `<div class="widget-empty"><span>No attendance logged yet. Target is 80%.</span><button type="button" class="btn btn--primary btn--sm" data-go="attendance">Mark attendance</button></div>`
          : `<div class="ring-wrap">${buildAttendanceRingSvg(attendance.overall.percentage)}<div><strong>${attendance.overall.behind ? `Attend ${attendance.overall.needToAttend} more` : `Can miss ${attendance.overall.canMiss}`}</strong><div class="field__hint">${attendance.overall.present}/${attendance.overall.total} counted</div></div></div>`
      }
    `;
    grid.appendChild(attCard);
  }

  // 2b. To-Do Widget (hidden if todos feature is off)
  if (feat.todos) {
    const yesterdayIso = getYesterdayIso(todayIso);
    const todayTodoStats = computeDayCompletion(todoItems, todayIso, { useOriginalDate: false });
    const yesterdayTodoStats = computeDayCompletion(todoItems, yesterdayIso, { useOriginalDate: true });
    const todoSeries = computeRecentCompletionSeries(todoItems, todayIso, 14);
    const missedYesterday = getMissedTasksForDate(todoItems, yesterdayIso);

    const todoCard = document.createElement("section");
    todoCard.className = "card widget";
    todoCard.innerHTML = `
      <div class="widget__head">
        <h2 class="widget__title">To-Do</h2>
        <button type="button" class="btn btn--sm" data-go="todos">Open</button>
      </div>
      ${
        todayTodoStats.total === 0 && yesterdayTodoStats.total === 0 && !todoItems.length
          ? `<div class="widget-empty"><span>No tasks yet. Add a daily task or import a roadmap JSON.</span><button type="button" class="btn btn--primary btn--sm" data-go="todos">Open To-Do</button></div>`
          : `
            <div class="ring-wrap">
              ${buildTodoRingSvg(todayTodoStats.pct)}
              <div>
                <strong>${todayTodoStats.total ? `${todayTodoStats.done}/${todayTodoStats.total} done today` : "Nothing planned today"}</strong>
                <div class="field__hint">${
                  yesterdayTodoStats.total > 0
                    ? `Yesterday you completed ${yesterdayTodoStats.pct}%`
                    : "No tasks planned yesterday"
                }</div>
              </div>
            </div>
            ${buildTodoBarChartSvg(todoSeries)}
            ${
              missedYesterday.length > 0
                ? `<div class="row-actions" style="justify-content: space-between;">
                    <span class="field__hint"><strong>${missedYesterday.length} task${missedYesterday.length === 1 ? "" : "s"} missed yesterday</strong></span>
                    <button type="button" class="btn btn--sm" id="dash-open-missed-todos">Review missed</button>
                  </div>`
                : ""
            }
          `
      }
    `;
    const openMissedBtn = todoCard.querySelector("#dash-open-missed-todos");
    if (openMissedBtn) {
      openMissedBtn.addEventListener("click", () => {
        requestOpenMissedSection();
        navigate("todos");
      });
    }
    grid.appendChild(todoCard);
  }

  // 3. Study Streak with Fire Icon + embedded heatmap (NEVER hidden regardless of Settings)
  const streakCard = document.createElement("section");
  streakCard.className = "card widget widget--wide";
  streakCard.innerHTML = `
    <div class="widget__head">
      <div class="fire-badge">
        ${buildFireSvg(streak > 0)}
        <span>${streak} day streak</span>
      </div>
      ${feat.heatmap ? `<button type="button" class="btn btn--sm" data-go="heatmap">Full heatmap</button>` : ""}
    </div>
    ${buildMiniHeatmapHtml(studyRows, activeTimeframe, todayIso)}
    <p class="card__meta">${
      streak > 0
        ? "Colored by total time the app is open each day. Keep your streak alive!"
        : "Flame is grey until you spend time in the app today. Missing a day resets it to 0."
    }</p>
  `;
  grid.appendChild(streakCard);

  // 4. Exam Countdown (hidden if exams feature is off)
  if (feat.exams) {
    const examCard = document.createElement("section");
    examCard.className = "card widget";
    examCard.innerHTML = `
      <div class="widget__head">
        <h2 class="widget__title">Exam countdown</h2>
        <button type="button" class="btn btn--sm" data-go="exams">Manage</button>
      </div>
      ${
        !nextExam || !examBreakdown
          ? `<div class="widget-empty"><span>No exam date set yet. Add an exact date or estimated window.</span><button type="button" class="btn btn--primary btn--sm" data-go="exams">Add exam</button></div>`
          : `<p class="card__value" style="font-size: 1.5rem;">${escapeHtml(examBreakdown.label)}</p><p class="card__meta"><strong>${escapeHtml(nextExam.title)}</strong> · ${formatAdDate(examTarget)}${settings.showNepaliDate ? ` (${formatBsDate(examTarget)})` : ""}</p>`
      }
    `;
    grid.appendChild(examCard);
  }

  // 5. Progress Bars (hidden ONLY when BOTH assignments and syllabus are off)
  if (feat.assignments || feat.syllabus) {
    const progCard = document.createElement("section");
    progCard.className = "card widget";
    progCard.innerHTML = `
      <h2 class="widget__title">Progress</h2>
      ${
        feat.assignments
          ? `<div>
              <div class="row-actions" style="justify-content: space-between; font-size: 0.85rem;">
                <span>Assignments</span><strong>${assignments.length ? `${doneAssignmentsCount}/${assignments.length}` : "None yet"}</strong>
              </div>
              <div class="progress-bar" style="margin-top: 4px;"><div class="progress-bar__fill" style="width: ${assignPct}%;"></div></div>
            </div>`
          : ""
      }
      ${
        feat.syllabus
          ? `<div>
              <div class="row-actions" style="justify-content: space-between; font-size: 0.85rem;">
                <span>Syllabus</span><strong>${totalTopics ? `${doneTopics}/${totalTopics} (${formatPercent(syllabusPct)})` : "None yet"}</strong>
              </div>
              <div class="progress-bar" style="margin-top: 4px;"><div class="progress-bar__fill" style="width: ${syllabusPct}%;"></div></div>
            </div>`
          : ""
      }
      ${
        (!feat.assignments || !assignments.length) && (!feat.syllabus || !totalTopics)
          ? `<div class="row-actions">${feat.assignments ? `<button type="button" class="btn btn--sm" data-go="assignments">Add assignment</button>` : ""}${feat.syllabus ? `<button type="button" class="btn btn--sm" data-go="syllabus">Add syllabus</button>` : ""}</div>`
          : ""
      }
    `;
    grid.appendChild(progCard);
  }

  // 6. Nearest assignments (hidden if assignments feature is off)
  if (feat.assignments) {
    const nearCard = document.createElement("section");
    nearCard.className = "card widget";
    nearCard.innerHTML = `
      <div class="widget__head">
        <h2 class="widget__title">Nearest assignments</h2>
        <button type="button" class="btn btn--sm" data-go="assignments">View all</button>
      </div>
      ${
        !pendingAssignments.length
          ? `<div class="widget-empty"><span>No pending deadlines right now.</span><button type="button" class="btn btn--primary btn--sm" data-go="assignments">Add assignment</button></div>`
          : `<ul class="list-clean">${pendingAssignments
              .slice(0, 3)
              .map((a) => `<li class="list-clean__item" style="padding: 0.5rem 0.75rem;"><span>${escapeHtml(a.title)}</span><span class="field__hint">${formatAdDate(a.deadline)}</span></li>`)
              .join("")}</ul>`
      }
    `;
    grid.appendChild(nearCard);
  }

  // 7. Topics to revise (ALWAYS visible — linked to Focus Timer + Syllabus when enabled)
  const revCard = document.createElement("section");
  revCard.className = "card widget";
  const hasRevisionItems = dueTopics.length > 0 || focusReminders.length > 0;
  revCard.innerHTML = `
    <div class="widget__head">
      <h2 class="widget__title">Topics to revise</h2>
      <button type="button" class="btn btn--sm" data-go="${feat.syllabus ? "syllabus" : "focus"}">Open</button>
    </div>
    ${
      !hasRevisionItems
        ? `<div class="widget-empty"><span>Nothing due for revision today.</span><button type="button" class="btn btn--sm" data-go="focus">Start Focus Timer</button></div>`
        : `<ul class="list-clean">
            ${focusReminders
              .slice(0, 3)
              .map((r) => `<li class="list-clean__item" style="padding: 0.5rem 0.75rem;"><span>${escapeHtml(r.text)}</span><span class="badge badge--warning">Revise</span></li>`)
              .join("")}
            ${dueTopics
              .slice(0, 3)
              .map((t) => `<li class="list-clean__item" style="padding: 0.5rem 0.75rem;"><span>${escapeHtml(t.name)}</span><span class="badge badge--warning">Revise</span></li>`)
              .join("")}
          </ul>`
    }
  `;
  grid.appendChild(revCard);

  // 8. Quiz score widget (hidden if flashcards feature is off)
  if (feat.flashcards) {
    const quizCard = document.createElement("section");
    quizCard.className = "card widget";
    quizCard.innerHTML = `
      <div class="widget__head">
        <h2 class="widget__title">Quiz score</h2>
        <button type="button" class="btn btn--sm" data-go="flashcards">Quiz</button>
      </div>
      ${
        quizScore === null
          ? `<div class="widget-empty"><span>No quiz score recorded yet.</span><button type="button" class="btn btn--primary btn--sm" data-go="flashcards">Start flashcard quiz</button></div>`
          : `<p class="card__value">${quizScore}%</p><div class="progress-bar"><div class="progress-bar__fill" style="width: ${quizScore}%;"></div></div><p class="card__meta">Most recent mixed quiz</p>`
      }
    `;
    grid.appendChild(quizCard);
  }

  // 9. Marks chart (hidden if marks feature is off)
  if (feat.marks) {
    const marksCard = document.createElement("section");
    marksCard.className = "card widget widget--wide";
    marksCard.innerHTML = `
      <div class="widget__head">
        <h2 class="widget__title">Marks chart (${activeTimeframe})</h2>
        <button type="button" class="btn btn--sm" data-go="marks">Add marks</button>
      </div>
      ${
        !filteredMarks.length
          ? `<div class="widget-empty"><span>No marks recorded in this ${activeTimeframe}.</span><button type="button" class="btn btn--primary btn--sm" data-go="marks">Add test marks</button></div>`
          : `${buildMarksChartSvg(filteredMarks)}<p class="card__meta">${filteredMarks.length} test(s) shown for this ${activeTimeframe}.</p>`
      }
    `;
    grid.appendChild(marksCard);
  }

  grid.querySelectorAll("[data-go]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.go));
  });

  container.appendChild(grid);
}
