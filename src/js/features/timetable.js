/**
 * Weekly class timetable.
 * Uses only normal subjects (never back subjects).
 * Shows today's periods and links directly to attendance.
 */

import { generateId, getStorage } from "../core/storage.js";
import { listSubjects } from "../core/subjects.js";
import { escapeHtml } from "../core/ui.js";

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export async function listTimetableEntries(storage = getStorage()) {
  const rows = await storage.getAll("timetable");
  return rows.sort(
    (a, b) => a.dayOfWeek - b.dayOfWeek || String(a.startTime).localeCompare(String(b.startTime))
  );
}

export async function addTimetableEntry(
  { dayOfWeek, subjectId, startTime, endTime = "", room = "" },
  storage = getStorage()
) {
  const day = Number(dayOfWeek);
  if (!Number.isInteger(day) || day < 0 || day > 6) {
    throw new Error("Please pick a valid day of the week.");
  }
  if (!subjectId) {
    throw new Error("Please pick a subject.");
  }
  if (!startTime) {
    throw new Error("Please enter a start time.");
  }
  const record = {
    id: generateId("tt"),
    dayOfWeek: day,
    subjectId,
    startTime: String(startTime).trim(),
    endTime: String(endTime || "").trim(),
    room: String(room || "").trim(),
  };
  await storage.put("timetable", record);
  return record;
}

export async function deleteTimetableEntry(id, storage = getStorage()) {
  await storage.delete("timetable", id);
}

export async function getTodayPeriods(date = new Date(), storage = getStorage()) {
  const day = date.getDay();
  const [entries, subjects] = await Promise.all([
    listTimetableEntries(storage),
    listSubjects(storage),
  ]);
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  return entries
    .filter((e) => e.dayOfWeek === day && subjectMap.has(e.subjectId))
    .map((e) => ({ ...e, subject: subjectMap.get(e.subjectId) }));
}

export async function renderTimetableView(container, { navigate } = {}) {
  const [subjects, entries, todayPeriods] = await Promise.all([
    listSubjects(),
    listTimetableEntries(),
    getTodayPeriods(),
  ]);
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const todayDay = new Date().getDay();

  container.innerHTML = `
    <div class="card" style="margin-bottom: 1rem;">
      <div class="row-actions" style="justify-content: space-between;">
        <div>
          <h2>Today's periods (${WEEKDAYS[todayDay]})</h2>
          <p class="card__meta">Tick today's classes directly in Attendance.</p>
        </div>
        <button type="button" class="btn btn--primary btn--sm" id="tt-go-attendance">Mark attendance</button>
      </div>
      <div id="tt-today-list" style="margin-top: 0.75rem;"></div>
    </div>

    <div class="split-grid">
      <section class="card">
        <h2>Add a class period</h2>
        ${
          subjects.length === 0
            ? `<div class="notice notice--warning">Add at least one subject in <strong>Subjects</strong> first.</div>`
            : `
          <form id="tt-form">
            <div class="field">
              <label class="field__label" for="tt-day">Day</label>
              <select class="select" id="tt-day" name="dayOfWeek">
                ${WEEKDAYS.map((name, i) => `<option value="${i}" ${i === todayDay ? "selected" : ""}>${name}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label class="field__label" for="tt-subject">Subject</label>
              <select class="select" id="tt-subject" name="subjectId" required>
                ${subjects.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}${s.code ? ` (${escapeHtml(s.code)})` : ""}</option>`).join("")}
              </select>
            </div>
            <div class="row-actions">
              <div class="field" style="flex: 1 1 120px;">
                <label class="field__label" for="tt-start">Start time</label>
                <input class="input" id="tt-start" name="startTime" type="time" required value="06:30" />
              </div>
              <div class="field" style="flex: 1 1 120px;">
                <label class="field__label" for="tt-end">End time</label>
                <input class="input" id="tt-end" name="endTime" type="time" value="07:30" />
              </div>
            </div>
            <div class="field">
              <label class="field__label" for="tt-room">Room (optional)</label>
              <input class="input" id="tt-room" name="room" type="text" maxlength="40" placeholder="e.g. Room 204" />
            </div>
            <button type="submit" class="btn btn--primary">Add period</button>
          </form>
        `
        }
      </section>

      <section class="card">
        <h2>Weekly routine</h2>
        <div id="tt-week-wrap"></div>
      </section>
    </div>
  `;

  container.querySelector("#tt-go-attendance").addEventListener("click", () => {
    if (navigate) navigate("attendance");
  });

  const todayWrap = container.querySelector("#tt-today-list");
  if (!todayPeriods.length) {
    todayWrap.innerHTML = `<div class="empty-state">No classes scheduled for ${WEEKDAYS[todayDay]}.</div>`;
  } else {
    todayWrap.innerHTML = `
      <ul class="list-clean">
        ${todayPeriods
          .map(
            (p) => `
          <li class="list-clean__item">
            <div>
              <strong>${escapeHtml(p.subject.name)}</strong>
              ${p.subject.code ? `<span class="badge">${escapeHtml(p.subject.code)}</span>` : ""}
              <div class="field__hint">${escapeHtml(p.startTime)}${p.endTime ? `–${escapeHtml(p.endTime)}` : ""}${p.room ? ` · ${escapeHtml(p.room)}` : ""}</div>
            </div>
          </li>
        `
          )
          .join("")}
      </ul>
    `;
  }

  const weekWrap = container.querySelector("#tt-week-wrap");
  if (!entries.length) {
    weekWrap.innerHTML = `<div class="empty-state">Your weekly timetable is empty.</div>`;
  } else {
    const groups = WEEKDAYS.map((name, idx) => ({
      name,
      idx,
      items: entries.filter((e) => e.dayOfWeek === idx),
    })).filter((g) => g.items.length > 0);

    weekWrap.innerHTML = groups
      .map(
        (g) => `
        <div style="margin-bottom: 1rem;">
          <h3>${g.name}</h3>
          <ul class="list-clean">
            ${g.items
              .map((e) => {
                const subj = subjectMap.get(e.subjectId);
                return `
                  <li class="list-clean__item">
                    <div>
                      <strong>${escapeHtml(subj ? subj.name : "Removed subject")}</strong>
                      <div class="field__hint">${escapeHtml(e.startTime)}${e.endTime ? `–${escapeHtml(e.endTime)}` : ""}${e.room ? ` · ${escapeHtml(e.room)}` : ""}</div>
                    </div>
                    <button type="button" class="btn btn--danger btn--sm" data-del="${escapeHtml(e.id)}">Remove</button>
                  </li>
                `;
              })
              .join("")}
          </ul>
        </div>
      `
      )
      .join("");

    weekWrap.querySelectorAll("[data-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await deleteTimetableEntry(btn.dataset.del);
        await renderTimetableView(container, { navigate });
      });
    });
  }

  const form = container.querySelector("#tt-form");
  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await addTimetableEntry({
          dayOfWeek: form.dayOfWeek.value,
          subjectId: form.subjectId.value,
          startTime: form.startTime.value,
          endTime: form.endTime.value,
          room: form.room.value,
        });
        await renderTimetableView(container, { navigate });
      } catch (err) {
        alert(err.message);
      }
    });
  }
}
