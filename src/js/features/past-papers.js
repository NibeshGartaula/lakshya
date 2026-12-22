/**
 * Offline Past Question Papers viewer (Section 7.15).
 * Students add their own images or PDFs stored locally in IndexedDB.
 * No copyrighted papers are bundled in the repository.
 */

import { generateId, getStorage } from "../core/storage.js";
import { listSubjectsForStudy } from "../core/subjects.js";
import { escapeHtml } from "../core/ui.js";

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

const openPaperIds = new Set();

export async function renderPastPapersView(container, { settings }) {
  const storage = getStorage();
  const [subjects, papers] = await Promise.all([
    listSubjectsForStudy(Boolean(settings.backExamsEnabled), storage),
    storage.getAll("pastPapers"),
  ]);
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const paperMap = new Map(papers.map((p) => [p.id, p]));

  // Clean up any stale open IDs
  for (const id of [...openPaperIds]) {
    if (!paperMap.has(id)) openPaperIds.delete(id);
  }

  container.innerHTML = `
    <div class="split-grid">
      <section class="card">
        <h2>Add a past question paper</h2>
        <p class="card__meta">Files are saved locally on your device for offline viewing. Add your own images or PDFs—Lakshya does not bundle copyrighted papers.</p>
        <form id="pp-form">
          <div class="field">
            <label class="field__label" for="pp-subject">Subject</label>
            <select class="select" id="pp-subject" name="subjectId" required>
              <option value="" disabled selected>Enter subject first</option>
              ${subjects.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}${s.isBack ? " (Back)" : ""}</option>`).join("")}
            </select>
          </div>
          <div class="row-actions">
            <div class="field" style="flex: 1 1 100px;">
              <label class="field__label" for="pp-year">Year</label>
              <input class="input" id="pp-year" name="year" type="text" required placeholder="e.g. 2082" />
            </div>
            <div class="field" style="flex: 1 1 140px;">
              <label class="field__label" for="pp-exam">Exam</label>
              <input class="input" id="pp-exam" name="exam" type="text" required placeholder="e.g. Final" />
            </div>
          </div>
          <div class="field">
            <label class="field__label" for="pp-file">Image or PDF file</label>
            <input class="input" id="pp-file" name="file" type="file" accept="image/*,application/pdf" required />
          </div>
          <button type="submit" class="btn btn--primary">Save offline</button>
        </form>
      </section>

      <section class="card">
        <h2>Saved papers (${papers.length})</h2>
        <div id="pp-list"></div>
      </section>
    </div>
    <div id="pp-viewer" style="margin-top: 1rem;"></div>
  `;

  const listWrap = container.querySelector("#pp-list");
  const viewer = container.querySelector("#pp-viewer");

  const renderOpenPapers = () => {
    viewer.innerHTML = "";
    for (const id of openPaperIds) {
      const p = paperMap.get(id);
      if (!p) continue;
      const card = document.createElement("div");
      card.className = "card";
      card.style.marginBottom = "1rem";
      const content = String(p.mimeType).startsWith("image/")
        ? `<img src="${p.dataUrl}" alt="${escapeHtml(p.fileName)}" style="max-width: 100%; border-radius: var(--radius-md);" />`
        : `<iframe src="${p.dataUrl}" title="${escapeHtml(p.fileName)}" style="width: 100%; height: 70vh; border: 1px solid var(--color-border); border-radius: var(--radius-md);"></iframe>`;
      card.innerHTML = `
        <div class="row-actions" style="justify-content: space-between; margin-bottom: 0.75rem;">
          <h3 style="margin: 0;">${escapeHtml(p.year)} — ${escapeHtml(p.exam)}</h3>
          <button type="button" class="btn btn--sm" data-close="${escapeHtml(p.id)}">Close</button>
        </div>
        ${content}
      `;
      card.querySelector("[data-close]").addEventListener("click", () => {
        openPaperIds.delete(p.id);
        renderOpenPapers();
      });
      viewer.appendChild(card);
    }
  };

  renderOpenPapers();

  if (!papers.length) {
    listWrap.innerHTML = `<div class="empty-state">No past papers saved yet.</div>`;
  } else {
    const groups = new Map();
    for (const p of papers) {
      const key = p.subjectId || "__unassigned__";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    }

    for (const [key, list] of groups.entries()) {
      const subj = subjectMap.get(key);
      const sec = document.createElement("div");
      sec.style.marginBottom = "1rem";
      sec.innerHTML = `<h3>${escapeHtml(subj ? `${subj.name}${subj.isBack ? " (Back)" : ""}` : "Enter subject first")}</h3><ul class="list-clean"></ul>`;
      const ul = sec.querySelector("ul");
      for (const p of list.sort((a, b) => String(b.year).localeCompare(String(a.year)))) {
        const li = document.createElement("li");
        li.className = "list-clean__item";
        li.innerHTML = `
          <div>
            <strong>${escapeHtml(p.year)} — ${escapeHtml(p.exam)}</strong>
            <div class="field__hint">${escapeHtml(p.fileName)}</div>
          </div>
          <div class="row-actions">
            <button type="button" class="btn btn--primary btn--sm" data-open="${escapeHtml(p.id)}">Open</button>
            <button type="button" class="btn btn--danger btn--sm" data-del="${escapeHtml(p.id)}">Delete</button>
          </div>
        `;
        li.querySelector("[data-open]").addEventListener("click", () => {
          openPaperIds.add(p.id);
          renderOpenPapers();
          viewer.scrollIntoView({ behavior: "smooth" });
        });
        li.querySelector("[data-del]").addEventListener("click", async () => {
          if (confirm("Remove this saved paper?")) {
            openPaperIds.delete(p.id);
            await storage.delete("pastPapers", p.id);
            renderPastPapersView(container, { settings });
          }
        });
        ul.appendChild(li);
      }
      listWrap.appendChild(sec);
    }
  }

  container.querySelector("#pp-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const subjectId = f.subjectId.value;
    if (!subjectId) {
      alert("Enter subject first.");
      return;
    }
    const file = f.file.files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    await storage.put("pastPapers", {
      id: generateId("pp"),
      subjectId,
      year: f.year.value.trim(),
      exam: f.exam.value.trim(),
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      dataUrl,
      createdAt: new Date().toISOString(),
    });
    renderPastPapersView(container, { settings });
  });
}
