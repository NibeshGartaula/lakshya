/**
 * Back Exams feature (Section 7.14).
 * Optional and off by default. Never appears in timetable or attendance.
 */

import { getStorage, saveSettings } from "../core/storage.js";
import {
  addBackSubject,
  deleteBackSubject,
  listBackSubjects,
  markBackSubjectCleared,
} from "../core/subjects.js";
import { createDatePairElement, getTodayIso } from "../core/dates.js";
import { daysBetweenIso, escapeHtml } from "../core/ui.js";

export async function renderBackExamsView(container, { settings, onSettingsChange }) {
  const storage = getStorage();
  const [backSubjects, syllabus] = await Promise.all([
    listBackSubjects({ includeCleared: true }, storage),
    storage.getAll("syllabus"),
  ]);

  const active = backSubjects.filter((b) => !b.cleared);
  const cleared = backSubjects.filter((b) => b.cleared);
  const todayIso = getTodayIso();

  container.innerHTML = `
    <div class="card" style="margin-bottom: 1rem;">
      <div class="switch-row">
        <label for="back-toggle">
          <strong>Turn on if you have back exams</strong><br />
          <span class="field__hint">Back subjects stay in their own list, marked [Back], and never appear in timetable or attendance.</span>
        </label>
        <input type="checkbox" id="back-toggle" ${settings.backExamsEnabled ? "checked" : ""} />
      </div>
    </div>

    ${
      !settings.backExamsEnabled
        ? `<div class="empty-state">Back Exams is currently off. Turn the switch on above if you have earlier-semester subjects to clear.</div>`
        : `
      <div class="split-grid">
        <section class="card">
          <h2>Add a back subject</h2>
          <form id="back-form">
            <div class="field">
              <label class="field__label" for="bk-name">Subject name</label>
              <input class="input" id="bk-name" name="name" type="text" required placeholder="e.g. C Programming" />
            </div>
            <div class="row-actions">
              <div class="field" style="flex: 1 1 120px;">
                <label class="field__label" for="bk-code">Subject code</label>
                <input class="input" id="bk-code" name="code" type="text" placeholder="e.g. IT 232" />
              </div>
              <div class="field" style="flex: 1 1 120px;">
                <label class="field__label" for="bk-sem">Semester</label>
                <input class="input" id="bk-sem" name="semester" type="text" placeholder="e.g. 1st" />
              </div>
            </div>
            <div class="field">
              <label class="field__label" for="bk-date">Exact exam date (optional)</label>
              <input class="input" id="bk-date" name="examDate" type="date" />
            </div>
            <div class="field">
              <label class="field__label" for="bk-win">Estimated window start (optional)</label>
              <input class="input" id="bk-win" name="examWindowStart" type="date" />
            </div>
            <button type="submit" class="btn btn--primary">Add back subject</button>
          </form>
        </section>

        <section class="card">
          <h2>Active back exams (${active.length})</h2>
          <div id="bk-active-list"></div>
          ${cleared.length ? `<h3 style="margin-top: 1.25rem;">Cleared (${cleared.length})</h3><div id="bk-cleared-list"></div>` : ""}
        </section>
      </div>
    `
    }
  `;

  container.querySelector("#back-toggle").addEventListener("change", async (e) => {
    const next = await saveSettings({ backExamsEnabled: e.target.checked });
    Object.assign(settings, next);
    if (onSettingsChange) onSettingsChange(next);
    renderBackExamsView(container, { settings, onSettingsChange });
  });

  if (!settings.backExamsEnabled) return;

  const activeWrap = container.querySelector("#bk-active-list");
  if (!active.length) {
    activeWrap.innerHTML = `<div class="empty-state">No active back exams.</div>`;
  } else {
    const ul = document.createElement("ul");
    ul.className = "list-clean";
    for (const b of active) {
      const unfinished = syllabus
        .filter((u) => u.subjectId === b.id)
        .reduce((acc, u) => acc + (u.topics?.filter((t) => !t.done).length || 0), 0);
      const target = b.examDate || b.examWindowStart;
      const daysLeft = target ? daysBetweenIso(todayIso, target) : null;

      const li = document.createElement("li");
      li.className = "list-clean__item";
      li.style.flexDirection = "column";
      li.style.alignItems = "stretch";
      li.innerHTML = `
        <div class="row-actions" style="justify-content: space-between;">
          <div>
            <strong>${escapeHtml(b.name)}</strong>
            <span class="badge badge--warning">Back</span>
            ${b.semester ? `<span class="badge">${escapeHtml(b.semester)} sem</span>` : ""}
          </div>
          <div class="row-actions">
            <button type="button" class="btn btn--primary btn--sm" data-clear="${escapeHtml(b.id)}">Mark Cleared</button>
            <button type="button" class="btn btn--danger btn--sm" data-del="${escapeHtml(b.id)}">Delete</button>
          </div>
        </div>
        <div class="field__hint" style="margin-top: 0.35rem;">
          ${daysLeft !== null ? `Exam in ${daysLeft} day(s). ` : ""}Your back exam in this subject can come any time, keep revising. ${unfinished} topic(s) unfinished.
        </div>
      `;
      if (target) {
        li.appendChild(createDatePairElement(target, settings.showNepaliDate));
      }
      li.querySelector("[data-clear]").addEventListener("click", async () => {
        await markBackSubjectCleared(b.id, true, storage);
        renderBackExamsView(container, { settings, onSettingsChange });
      });
      li.querySelector("[data-del]").addEventListener("click", async () => {
        if (confirm(`Delete "${b.name}"?`)) {
          await deleteBackSubject(b.id, storage);
          renderBackExamsView(container, { settings, onSettingsChange });
        }
      });
      ul.appendChild(li);
    }
    activeWrap.appendChild(ul);
  }

  const clearedWrap = container.querySelector("#bk-cleared-list");
  if (clearedWrap) {
    clearedWrap.innerHTML = `
      <ul class="list-clean">
        ${cleared
          .map(
            (b) => `
          <li class="list-clean__item">
            <div><strong>${escapeHtml(b.name)}</strong> <span class="badge">Cleared</span></div>
            <button type="button" class="btn btn--danger btn--sm" data-del-c="${escapeHtml(b.id)}">Delete</button>
          </li>
        `
          )
          .join("")}
      </ul>
    `;
    clearedWrap.querySelectorAll("[data-del-c]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await deleteBackSubject(btn.dataset.delC, storage);
        renderBackExamsView(container, { settings, onSettingsChange });
      });
    });
  }

  container.querySelector("#back-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    await addBackSubject(
      {
        name: f.name.value,
        code: f.code.value,
        semester: f.semester.value,
        examDate: f.examDate.value,
        examWindowStart: f.examWindowStart.value,
      },
      storage
    );
    renderBackExamsView(container, { settings, onSettingsChange });
  });
}
