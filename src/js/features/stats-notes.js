/**
 * Statistics & Quick Notes (Section 7.12).
 * Study hours per week by subject (plain SVG bars) and days-in-a-row streak.
 */

import { generateId, getStorage } from "../core/storage.js";
import { listSubjectsForStudy } from "../core/subjects.js";
import { getTodayIso } from "../core/dates.js";
import { escapeHtml } from "../core/ui.js";

export async function renderStatsNotesView(container, { settings }) {
  const storage = getStorage();
  const [subjects, studyRows, notes] = await Promise.all([
    listSubjectsForStudy(Boolean(settings.backExamsEnabled), storage),
    storage.getAll("studyMinutesByDay"),
    storage.getAll("notes"),
  ]);
  const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));

  const todayIso = getTodayIso();
  const cutoff = new Date(`${todayIso}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() - 6);
  const cutoffIso = cutoff.toISOString().slice(0, 10);

  const bySubjectMinutes = new Map();
  let weekTotalMin = 0;
  const activeDays = new Set();

  for (const r of studyRows) {
    if ((r.minutes || 0) > 0) activeDays.add(r.id);
    if (r.id >= cutoffIso && r.id <= todayIso) {
      weekTotalMin += r.minutes || 0;
      for (const [sid, mins] of Object.entries(r.bySubject || {})) {
        const label = subjectMap.get(sid) || "General";
        bySubjectMinutes.set(label, (bySubjectMinutes.get(label) || 0) + mins);
      }
    }
  }

  let streak = 0;
  const cursor = new Date(`${todayIso}T00:00:00Z`);
  while (activeDays.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  const barRows = [...bySubjectMinutes.entries()].sort((a, b) => b[1] - a[1]);
  const maxMin = Math.max(60, ...barRows.map(([, m]) => m));

  container.innerHTML = `
    <div class="split-grid">
      <section class="card">
        <h2>Study statistics (last 7 days)</h2>
        <p class="card__value">${(weekTotalMin / 60).toFixed(1)} hrs</p>
        <p class="card__meta">Current streak: <strong>${streak} day(s) in a row</strong></p>

        <div style="margin-top: 1rem;">
          ${
            !barRows.length
              ? `<div class="empty-state">Complete a focus session to see hours per subject.</div>`
              : barRows
                  .map(
                    ([label, mins]) => `
                <div style="margin-bottom: 0.65rem;">
                  <div class="row-actions" style="justify-content: space-between; font-size: 0.85rem;">
                    <span>${escapeHtml(label)}</span>
                    <strong>${(mins / 60).toFixed(1)} h (${mins} m)</strong>
                  </div>
                  <div style="height: 10px; background: var(--color-surface-muted); border-radius: 99px; overflow: hidden; margin-top: 3px;">
                    <div style="height: 100%; width: ${Math.min(100, (mins / maxMin) * 100)}%; background: var(--color-primary);"></div>
                  </div>
                </div>
              `
                  )
                  .join("")
          }
        </div>
      </section>

      <section class="card">
        <h2>Quick offline notes</h2>
        <form id="note-form">
          <div class="field">
            <label class="field__label" for="note-title">Title</label>
            <input class="input" id="note-title" name="title" type="text" required placeholder="e.g. Important formulas" />
          </div>
          <div class="field">
            <label class="field__label" for="note-body">Note</label>
            <textarea class="textarea" id="note-body" name="body" required placeholder="Write quick notes here..."></textarea>
          </div>
          <button type="submit" class="btn btn--primary">Save note</button>
        </form>

        <div id="notes-list" style="margin-top: 1rem;"></div>
      </section>
    </div>
  `;

  const notesWrap = container.querySelector("#notes-list");
  if (!notes.length) {
    notesWrap.innerHTML = `<div class="field__hint">No notes saved yet.</div>`;
  } else {
    const ul = document.createElement("ul");
    ul.className = "list-clean";
    for (const n of notes.sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")))) {
      const li = document.createElement("li");
      li.className = "list-clean__item";
      li.style.flexDirection = "column";
      li.style.alignItems = "stretch";
      li.innerHTML = `
        <div class="row-actions" style="justify-content: space-between;">
          <strong>${escapeHtml(n.title)}</strong>
          <button type="button" class="btn btn--danger btn--sm" data-del="${escapeHtml(n.id)}">Delete</button>
        </div>
        <p style="white-space: pre-wrap; margin: 0.4rem 0 0; font-size: 0.9rem;">${escapeHtml(n.body)}</p>
      `;
      li.querySelector("[data-del]").addEventListener("click", async () => {
        await storage.delete("notes", n.id);
        renderStatsNotesView(container, { settings });
      });
      ul.appendChild(li);
    }
    notesWrap.appendChild(ul);
  }

  container.querySelector("#note-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    await storage.put("notes", {
      id: generateId("note"),
      title: f.title.value.trim(),
      body: f.body.value.trim(),
      updatedAt: new Date().toISOString(),
    });
    renderStatsNotesView(container, { settings });
  });
}
