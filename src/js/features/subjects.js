/**
 * Subjects feature view.
 * Students enter subject names once (with optional subject code).
 * Every feature reads from this single list.
 */

import { escapeHtml } from "../core/ui.js";
import {
  addSubject,
  updateSubject,
  deleteSubject,
  listSubjects,
} from "../core/subjects.js";

export async function renderSubjectsView(container) {
  const subjects = await listSubjects();

  container.innerHTML = `
    <div class="split-grid">
      <section class="card" aria-labelledby="add-subject-heading">
        <h2 id="add-subject-heading">Add a subject</h2>
        <p class="card__meta">Enter each subject once. Timetable, attendance, assignments, syllabus, marks, flashcards, and past papers all read from this list.</p>
        <form id="subject-form">
          <div class="field">
            <label class="field__label" for="subj-name">Subject name</label>
            <input class="input" id="subj-name" name="name" type="text" required maxlength="120" placeholder="e.g. Database Management System" />
          </div>
          <div class="field">
            <label class="field__label" for="subj-code">Subject code (optional)</label>
            <input class="input" id="subj-code" name="code" type="text" maxlength="40" placeholder="e.g. IT 238" />
          </div>
          <button type="submit" class="btn btn--primary">Save subject</button>
          <p class="field__hint" id="subject-error" style="color: var(--color-danger); margin-top: 0.5rem;" role="alert"></p>
        </form>
      </section>

      <section class="card" aria-labelledby="subject-list-heading">
        <h2 id="subject-list-heading">Your subjects (${subjects.length})</h2>
        <div id="subject-list-wrap"></div>
      </section>
    </div>
  `;

  const wrap = container.querySelector("#subject-list-wrap");
  if (!subjects.length) {
    wrap.innerHTML = `<div class="empty-state">No subjects yet. Add your first subject to get started.</div>`;
  } else {
    const ul = document.createElement("ul");
    ul.className = "list-clean";

    for (const s of subjects) {
      const li = document.createElement("li");
      li.className = "list-clean__item";
      li.innerHTML = `
        <div style="min-width: 0;">
          <strong style="overflow-wrap: anywhere;">${escapeHtml(s.name)}</strong>
          ${s.code ? ` <span class="badge">${escapeHtml(s.code)}</span>` : ""}
        </div>
        <div class="row-actions" style="flex-shrink: 0;">
          <button type="button" class="btn btn--sm" data-edit="${escapeHtml(s.id)}">Edit</button>
          <button type="button" class="btn btn--danger btn--sm" data-delete="${escapeHtml(s.id)}">Delete</button>
        </div>
      `;

      li.querySelector("[data-edit]").addEventListener("click", async () => {
        const nextName = prompt("Edit subject name:", s.name);
        if (nextName === null) return;
        const nextCode = prompt("Edit subject code (optional):", s.code || "");
        if (nextCode === null) return;
        try {
          await updateSubject(s.id, { name: nextName, code: nextCode });
          await renderSubjectsView(container);
        } catch (err) {
          alert(err.message);
        }
      });

      li.querySelector("[data-delete]").addEventListener("click", async () => {
        if (confirm(`Delete "${s.name}"?`)) {
          await deleteSubject(s.id);
          await renderSubjectsView(container);
        }
      });

      ul.appendChild(li);
    }
    wrap.appendChild(ul);
  }

  container.querySelector("#subject-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const errorEl = container.querySelector("#subject-error");
    errorEl.textContent = "";
    try {
      await addSubject({ name: form.name.value, code: form.code.value });
      await renderSubjectsView(container);
    } catch (err) {
      errorEl.textContent = err.message;
    }
  });
}
