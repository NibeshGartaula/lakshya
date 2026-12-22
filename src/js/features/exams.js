/**
 * Exam countdown with exact date or estimated window (Section 7.9).
 * Plans for the earliest part of a window and warns how much syllabus is unfinished.
 */

import { generateId, getStorage } from "../core/storage.js";
import { createDatePairElement, getTodayIso } from "../core/dates.js";
import { daysBetweenIso, escapeHtml } from "../core/ui.js";

export async function renderExamsView(container, { settings }) {
  const storage = getStorage();
  const [exams, syllabus] = await Promise.all([
    storage.getAll("exams"),
    storage.getAll("syllabus"),
  ]);

  const unfinishedTopics = syllabus.reduce(
    (acc, u) => acc + (u.topics?.filter((t) => !t.done).length || 0),
    0
  );
  const todayIso = getTodayIso();

  container.innerHTML = `
    <div class="split-grid">
      <section class="card">
        <h2>Add exam date or window</h2>
        <p class="card__meta">If the exact routine is not published yet, enter an estimated window (for example Jan–Mar). Lakshya plans for the earliest day.</p>
        <form id="ex-form">
          <div class="field">
            <label class="field__label" for="ex-title">Exam name</label>
            <input class="input" id="ex-title" name="title" type="text" required placeholder="e.g. 5th Semester Finals" />
          </div>
          <div class="field">
            <label class="field__label" for="ex-exact">Exact date (if known)</label>
            <input class="input" id="ex-exact" name="date" type="date" />
          </div>
          <div class="row-actions">
            <div class="field" style="flex: 1 1 130px;">
              <label class="field__label" for="ex-win-start">Window start</label>
              <input class="input" id="ex-win-start" name="windowStart" type="date" />
            </div>
            <div class="field" style="flex: 1 1 130px;">
              <label class="field__label" for="ex-win-end">Window end</label>
              <input class="input" id="ex-win-end" name="windowEnd" type="date" />
            </div>
          </div>
          <button type="submit" class="btn btn--primary">Save exam</button>
        </form>
      </section>

      <section class="card">
        <h2>Upcoming exams (${exams.length})</h2>
        <div id="ex-list"></div>
      </section>
    </div>
  `;

  const listWrap = container.querySelector("#ex-list");
  if (!exams.length) {
    listWrap.innerHTML = `<div class="empty-state">No exams added yet.</div>`;
  } else {
    const ul = document.createElement("ul");
    ul.className = "list-clean";
    for (const ex of exams.sort((a, b) => String(a.date || a.windowStart).localeCompare(String(b.date || b.windowStart)))) {
      const target = ex.date || ex.windowStart;
      const daysLeft = target ? daysBetweenIso(todayIso, target) : null;
      const isWindow = !ex.date && ex.windowStart;

      const li = document.createElement("li");
      li.className = "list-clean__item";
      li.style.flexDirection = "column";
      li.style.alignItems = "stretch";

      const top = document.createElement("div");
      top.className = "row-actions";
      top.style.justifyContent = "space-between";
      top.innerHTML = `
        <div>
          <strong>${escapeHtml(ex.title)}</strong>
          ${isWindow ? `<span class="badge badge--warning">Estimated window</span>` : `<span class="badge">Exact date</span>`}
        </div>
        <button type="button" class="btn btn--danger btn--sm" data-del="${escapeHtml(ex.id)}">Delete</button>
      `;

      const meta = document.createElement("div");
      meta.style.marginTop = "0.4rem";
      if (target) meta.appendChild(createDatePairElement(target, settings.showNepaliDate));

      const note = document.createElement("div");
      note.className = "field__hint";
      note.style.marginTop = "0.35rem";
      note.textContent = isWindow
        ? `Exam can come any day from window start (${daysLeft ?? "?"} days away). ${unfinishedTopics} syllabus topic(s) unfinished.`
        : `${daysLeft !== null ? (daysLeft >= 0 ? `${daysLeft} day(s) left` : `${Math.abs(daysLeft)} day(s) ago`) : ""} · ${unfinishedTopics} syllabus topic(s) unfinished.`;

      li.appendChild(top);
      li.appendChild(meta);
      li.appendChild(note);
      top.querySelector("[data-del]").addEventListener("click", async () => {
        await storage.delete("exams", ex.id);
        renderExamsView(container, { settings });
      });
      ul.appendChild(li);
    }
    listWrap.appendChild(ul);
  }

  container.querySelector("#ex-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    if (!f.date.value && !f.windowStart.value) {
      alert("Please enter either an exact date or an estimated window start date.");
      return;
    }
    await storage.put("exams", {
      id: generateId("ex"),
      title: f.title.value.trim(),
      date: f.date.value,
      windowStart: f.windowStart.value,
      windowEnd: f.windowEnd.value,
    });
    renderExamsView(container, { settings });
  });
}
