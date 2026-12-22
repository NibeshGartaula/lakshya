/**
 * Assignments tracker & Completed Assignments history (Section 7.7).
 * Reminds every 2 days inside the study window and tracks totals per subject.
 */

import { generateId, getStorage } from "../core/storage.js";
import { listSubjects } from "../core/subjects.js";
import { createDatePairElement, getTodayIso } from "../core/dates.js";
import { escapeHtml } from "../core/ui.js";

export async function listAssignments(storage = getStorage()) {
  const rows = await storage.getAll("assignments");
  return rows.sort((a, b) => String(a.deadline || "9999").localeCompare(String(b.deadline || "9999")));
}

export async function addAssignment({ subjectId, title, deadline }, storage = getStorage()) {
  const cleanTitle = String(title || "").trim();
  if (!cleanTitle) throw new Error("Please enter an assignment title.");
  if (!deadline) throw new Error("Please pick a deadline date.");

  const record = {
    id: generateId("asg"),
    subjectId: subjectId || "",
    title: cleanTitle,
    deadline: String(deadline).trim(),
    done: false,
    completedAt: null,
    createdAt: new Date().toISOString(),
  };
  await storage.put("assignments", record);
  return record;
}

export async function toggleAssignmentDone(id, done, storage = getStorage()) {
  const existing = await storage.get("assignments", id);
  if (!existing) throw new Error("Assignment not found.");
  const updated = {
    ...existing,
    done: Boolean(done),
    completedAt: done ? getTodayIso() : null,
  };
  await storage.put("assignments", updated);
  return updated;
}

export async function deleteAssignment(id, storage = getStorage()) {
  await storage.delete("assignments", id);
}

/**
 * Pure summary for Completed Assignments: total count + count per subject.
 */
export function summarizeCompletedAssignments(assignments, subjects = []) {
  const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));
  const completed = assignments.filter((a) => a.done);
  const perSubject = new Map();

  for (const a of completed) {
    const label = subjectMap.get(a.subjectId) || "General";
    perSubject.set(label, (perSubject.get(label) || 0) + 1);
  }

  return {
    total: completed.length,
    countsBySubject: [...perSubject.entries()].map(([subjectName, count]) => ({
      subjectName,
      count,
    })),
    items: completed.sort((a, b) => String(b.completedAt || "").localeCompare(String(a.completedAt || ""))),
  };
}

let activeTab = "pending";

export async function renderAssignmentsView(container, { settings }) {
  const [subjects, assignments] = await Promise.all([listSubjects(), listAssignments()]);
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const pending = assignments.filter((a) => !a.done);
  const completedSummary = summarizeCompletedAssignments(assignments, subjects);
  const todayIso = getTodayIso();

  container.innerHTML = `
    <div class="row-actions" style="margin-bottom: 1rem;">
      <button type="button" class="btn ${activeTab === "pending" ? "btn--primary" : ""}" id="tab-pending">Pending (${pending.length})</button>
      <button type="button" class="btn ${activeTab === "completed" ? "btn--primary" : ""}" id="tab-completed">Completed (${completedSummary.total})</button>
    </div>

    <div id="asg-content"></div>
  `;

  container.querySelector("#tab-pending").addEventListener("click", () => {
    activeTab = "pending";
    renderAssignmentsView(container, { settings });
  });
  container.querySelector("#tab-completed").addEventListener("click", () => {
    activeTab = "completed";
    renderAssignmentsView(container, { settings });
  });

  const content = container.querySelector("#asg-content");

  if (activeTab === "completed") {
    content.innerHTML = `
      <div class="card" style="margin-bottom: 1rem;">
        <p class="card__title">Completed assignments</p>
        <p class="card__value">${completedSummary.total}</p>
        <div class="row-actions" style="margin-top: 0.5rem;">
          ${
            completedSummary.countsBySubject.length
              ? completedSummary.countsBySubject
                  .map((c) => `<span class="badge">${escapeHtml(c.subjectName)}: ${c.count}</span>`)
                  .join("")
              : `<span class="card__meta">No completed assignments yet.</span>`
          }
        </div>
      </div>

      <section class="card">
        <div id="asg-completed-list"></div>
      </section>
    `;

    const listEl = content.querySelector("#asg-completed-list");
    if (!completedSummary.items.length) {
      listEl.innerHTML = `<div class="empty-state">Tick an assignment as done and it will appear here with its completion date.</div>`;
    } else {
      const ul = document.createElement("ul");
      ul.className = "list-clean";
      for (const a of completedSummary.items) {
        const subj = subjectMap.get(a.subjectId);
        const li = document.createElement("li");
        li.className = "list-clean__item";
        const left = document.createElement("div");
        left.innerHTML = `
          <strong>${escapeHtml(a.title)}</strong>
          <div class="field__hint">${escapeHtml(subj ? subj.name : "General")}</div>
        `;
        const right = document.createElement("div");
        right.className = "row-actions";
        right.appendChild(createDatePairElement(a.completedAt || a.deadline, settings.showNepaliDate));

        const undoBtn = document.createElement("button");
        undoBtn.type = "button";
        undoBtn.className = "btn btn--sm";
        undoBtn.textContent = "Undo";
        undoBtn.addEventListener("click", async () => {
          await toggleAssignmentDone(a.id, false);
          await renderAssignmentsView(container, { settings });
        });
        right.appendChild(undoBtn);

        li.appendChild(left);
        li.appendChild(right);
        ul.appendChild(li);
      }
      listEl.appendChild(ul);
    }
    return;
  }

  content.innerHTML = `
    <div class="split-grid">
      <section class="card">
        <h2>Add an assignment</h2>
        <p class="card__meta">Lakshya checks every two days inside your study window to ask if it's finished.</p>
        <form id="asg-form">
          <div class="field">
            <label class="field__label" for="asg-subject">Subject</label>
            <select class="select" id="asg-subject" name="subjectId">
              <option value="">General</option>
              ${subjects.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label class="field__label" for="asg-title">Topic / assignment name</label>
            <input class="input" id="asg-title" name="title" type="text" required maxlength="160" placeholder="e.g. ER Diagram lab report" />
          </div>
          <div class="field">
            <label class="field__label" for="asg-deadline">Deadline</label>
            <input class="input" id="asg-deadline" name="deadline" type="date" required value="${todayIso}" />
          </div>
          <button type="submit" class="btn btn--primary">Save assignment</button>
        </form>
      </section>

      <section class="card">
        <h2>Pending (${pending.length})</h2>
        <div id="asg-pending-list"></div>
      </section>
    </div>
  `;

  const listEl = content.querySelector("#asg-pending-list");
  if (!pending.length) {
    listEl.innerHTML = `<div class="empty-state">All clear! No pending assignments.</div>`;
  } else {
    const ul = document.createElement("ul");
    ul.className = "list-clean";
    for (const a of pending) {
      const subj = subjectMap.get(a.subjectId);
      const overdue = a.deadline < todayIso;
      const li = document.createElement("li");
      li.className = "list-clean__item";

      const left = document.createElement("div");
      left.style.minWidth = "0";
      left.innerHTML = `
        <strong style="overflow-wrap: anywhere;">${escapeHtml(a.title)}</strong>
        ${overdue ? ` <span class="badge badge--danger">Overdue</span>` : ""}
        <div class="field__hint">${escapeHtml(subj ? subj.name : "General")}</div>
      `;
      left.appendChild(createDatePairElement(a.deadline, settings.showNepaliDate));

      const right = document.createElement("div");
      right.className = "row-actions";

      const doneBtn = document.createElement("button");
      doneBtn.type = "button";
      doneBtn.className = "btn btn--primary btn--sm";
      doneBtn.textContent = "Done";
      doneBtn.addEventListener("click", async () => {
        await toggleAssignmentDone(a.id, true);
        await renderAssignmentsView(container, { settings });
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn--danger btn--sm";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", async () => {
        await deleteAssignment(a.id);
        await renderAssignmentsView(container, { settings });
      });

      right.appendChild(doneBtn);
      right.appendChild(delBtn);
      li.appendChild(left);
      li.appendChild(right);
      ul.appendChild(li);
    }
    listEl.appendChild(ul);
  }

  content.querySelector("#asg-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    try {
      await addAssignment({
        subjectId: form.subjectId.value,
        title: form.title.value,
        deadline: form.deadline.value,
      });
      await renderAssignmentsView(container, { settings });
    } catch (err) {
      alert(err.message);
    }
  });
}
