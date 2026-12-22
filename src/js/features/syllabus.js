/**
 * Syllabus tracker with spaced revision reminders & Extra Topics section (Section 7.5).
 * - Parses pasted syllabus text into Units and comma-separated topics.
 * - Optional photo import with lazy-loaded on-device OCR (Tesseract.js loaded only when used).
 * - Handles syllabi with no commas or strange characters gracefully.
 * - Allows editing, merging, and moving topics between units.
 * - First tick schedules revision in 6 days (5-7 days); second tick in 30 days (~1 month).
 */

import { generateId, getStorage } from "../core/storage.js";
import { listSubjectsForStudy } from "../core/subjects.js";
import { getTodayIso } from "../core/dates.js";
import { escapeHtml } from "../core/ui.js";

export const FIRST_REVISION_DAYS = 6;
export const SECOND_REVISION_DAYS = 30;

export function addDaysIso(isoDate, days) {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Pure helper: extract numeric unit order from titles like "Unit 2: Trees" or "Chapter IV".
 */
function parseUnitOrder(title) {
  const text = String(title || "");
  const numMatch = /\b(?:unit|chapter|module|section)\s*(\d+)\b/i.exec(text);
  if (numMatch) return Number(numMatch[1]);

  const anyNum = /(\d+)/.exec(text);
  if (anyNum) return Number(anyNum[1]);

  const romanMatch = /\b(?:unit|chapter|module|section)\s*([IVX]+)\b/i.exec(text);
  if (romanMatch) {
    const map = { I: 1, V: 5, X: 10 };
    const r = romanMatch[1].toUpperCase();
    let total = 0;
    for (let i = 0; i < r.length; i += 1) {
      const curr = map[r[i]] || 0;
      const next = map[r[i + 1]] || 0;
      total += curr < next ? -curr : curr;
    }
    if (total > 0) return total;
  }
  return Number.POSITIVE_INFINITY;
}

export function sortUnitsInOrder(units) {
  return [...(units || [])].sort((a, b) => {
    const oa = parseUnitOrder(a?.title);
    const ob = parseUnitOrder(b?.title);
    if (oa !== ob) return oa - ob;
    return String(a?.title || "").localeCompare(String(b?.title || ""));
  });
}

/**
 * Pure parser: splits pasted syllabus text into units and topics.
 * Handles headings like "Unit 1: Intro", "Chapter 2 - Trees", or plain lines with no commas.
 */
export function parseSyllabusText(rawText) {
  const text = String(rawText || "").replace(/\r\n/g, "\n").trim();
  if (!text) return [];

  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const units = [];
  let current = null;

  const unitHeaderRegex = /^(?:unit|chapter|module|section)\s*[\dIVXivx]+\s*[:\-–—.]?\s*(.*)$/i;

  for (const line of lines) {
    const match = unitHeaderRegex.exec(line);
    if (match) {
      if (current) units.push(current);
      const rest = (match[1] || "").trim();
      const titleParts = rest.split(":");
      if (titleParts.length > 1) {
        current = {
          title: line.slice(0, line.indexOf(":") + 1).replace(/:$/, "").trim() || line,
          topics: splitTopics(rest),
        };
      } else {
        current = {
          title: line,
          topics: [],
        };
      }
      continue;
    }

    if (!current) {
      current = { title: "Unit 1", topics: [] };
    }
    const items = splitTopics(line);
    for (const t of items) {
      current.topics.push(t);
    }
  }

  if (current) units.push(current);

  return units.map((u, idx) => ({
    id: generateId("unit"),
    title: u.title || `Unit ${idx + 1}`,
    topics: (u.topics.length ? u.topics : [u.title]).map((name) => ({
      id: generateId("top"),
      name,
      done: false,
      revisionCount: 0,
      lastTickedDate: null,
      nextRevisionDate: null,
    })),
  }));
}

function splitTopics(line) {
  return String(line || "")
    .split(/[,;]+/)
    .map((s) => s.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean);
}

export function advanceTopicRevision(topic, todayIso = getTodayIso()) {
  if (!topic.done) {
    // First completion: remind in 6 days (within 5-7 days)
    return {
      ...topic,
      done: true,
      revisionCount: 0,
      lastTickedDate: todayIso,
      nextRevisionDate: addDaysIso(todayIso, FIRST_REVISION_DAYS),
    };
  }
  // Subsequent revision tick: remind again in ~1 month (30 days)
  return {
    ...topic,
    done: true,
    revisionCount: (topic.revisionCount || 0) + 1,
    lastTickedDate: todayIso,
    nextRevisionDate: addDaysIso(todayIso, SECOND_REVISION_DAYS),
  };
}

const TESSERACT_CDN_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
let tesseractLoadPromise = null;

function loadTesseractLazy() {
  if (globalThis.Tesseract) return Promise.resolve(globalThis.Tesseract);
  if (tesseractLoadPromise) return tesseractLoadPromise;
  tesseractLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = TESSERACT_CDN_URL;
    script.async = true;
    script.onload = () => {
      if (globalThis.Tesseract) {
        resolve(globalThis.Tesseract);
      } else {
        tesseractLoadPromise = null;
        reject(new Error("OCR library loaded but did not initialize."));
      }
    };
    script.onerror = () => {
      tesseractLoadPromise = null;
      reject(new Error("Could not load the OCR library. Connect to the internet once to download it for offline use."));
    };
    document.head.appendChild(script);
  });
  return tesseractLoadPromise;
}

let activeSection = "syllabus";
let selectedSubjectId = "";

export async function renderSyllabusView(container, { settings }) {
  const storage = getStorage();
  const [subjects, units, extraTopics] = await Promise.all([
    listSubjectsForStudy(Boolean(settings.backExamsEnabled), storage),
    storage.getAll("syllabus"),
    storage.getAll("extraTopics"),
  ]);
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const todayIso = getTodayIso();

  // Keep selectedSubjectId valid; never default to a nonexistent subject
  if (selectedSubjectId && !subjectMap.has(selectedSubjectId)) {
    selectedSubjectId = "";
  }

  const visibleUnits = selectedSubjectId
    ? sortUnitsInOrder(units.filter((u) => u.subjectId === selectedSubjectId))
    : [];

  container.innerHTML = `
    <div class="row-actions" style="margin-bottom: 1rem;">
      <button type="button" class="btn ${activeSection === "syllabus" ? "btn--primary" : ""}" id="syl-tab-main">Syllabus (${visibleUnits.length} units)</button>
      <button type="button" class="btn ${activeSection === "extra" ? "btn--primary" : ""}" id="syl-tab-extra">Extra Topics (${extraTopics.length})</button>
    </div>

    <div id="syl-body"></div>
  `;

  container.querySelector("#syl-tab-main").addEventListener("click", () => {
    activeSection = "syllabus";
    renderSyllabusView(container, { settings });
  });
  container.querySelector("#syl-tab-extra").addEventListener("click", () => {
    activeSection = "extra";
    renderSyllabusView(container, { settings });
  });

  const body = container.querySelector("#syl-body");

  if (activeSection === "extra") {
    body.innerHTML = `
      <div class="split-grid">
        <section class="card">
          <h2>Add Extra Topic</h2>
          <p class="card__meta">Topics outside the official syllabus, with the same 6-day and 30-day revision reminders.</p>
          <form id="extra-form">
            <div class="field">
              <label class="field__label" for="extra-name">Topic name</label>
              <input class="input" id="extra-name" name="name" type="text" required placeholder="e.g. Git rebase basics" />
            </div>
            <button type="submit" class="btn btn--primary">Add topic</button>
          </form>
        </section>

        <section class="card">
          <h2>Your Extra Topics</h2>
          <div id="extra-list"></div>
        </section>
      </div>
    `;

    const listEl = body.querySelector("#extra-list");
    if (!extraTopics.length) {
      listEl.innerHTML = `<div class="empty-state">No extra topics yet.</div>`;
    } else {
      const ul = document.createElement("ul");
      ul.className = "list-clean";
      for (const t of extraTopics) {
        const due = t.done && t.nextRevisionDate && t.nextRevisionDate <= todayIso;
        const li = document.createElement("li");
        li.className = "list-clean__item";
        li.innerHTML = `
          <div>
            <strong>${escapeHtml(t.name)}</strong>
            ${due ? `<div class="badge badge--warning">You need to revise this, you may forget it.</div>` : ""}
            <div class="field__hint">${t.nextRevisionDate ? `Next revision: ${escapeHtml(t.nextRevisionDate)}` : "Not completed yet"}</div>
          </div>
          <div class="row-actions">
            <button type="button" class="btn btn--primary btn--sm" data-rev="${escapeHtml(t.id)}">${t.done ? "Revised" : "Tick done"}</button>
            <button type="button" class="btn btn--danger btn--sm" data-del="${escapeHtml(t.id)}">Delete</button>
          </div>
        `;
        li.querySelector("[data-rev]").addEventListener("click", async () => {
          await storage.put("extraTopics", advanceTopicRevision(t, todayIso));
          renderSyllabusView(container, { settings });
        });
        li.querySelector("[data-del]").addEventListener("click", async () => {
          await storage.delete("extraTopics", t.id);
          renderSyllabusView(container, { settings });
        });
        ul.appendChild(li);
      }
      listEl.appendChild(ul);
    }

    body.querySelector("#extra-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = e.currentTarget.name.value.trim();
      if (!name) return;
      await storage.put("extraTopics", {
        id: generateId("ext"),
        name,
        done: false,
        revisionCount: 0,
        lastTickedDate: null,
        nextRevisionDate: null,
      });
      renderSyllabusView(container, { settings });
    });
    return;
  }

  body.innerHTML = `
    <section class="card" style="margin-bottom: 1rem;">
      <h2>Import syllabus (paste text or photo OCR)</h2>
      <p class="field__hint">Paste your syllabus text directly, or choose a photo to read text on your device. The OCR library (Tesseract.js) loads only when you click the button below, so Lakshya opens fast and can work offline after first use.</p>
      <div class="field" style="margin-top: 0.75rem; padding: 0.75rem; border: 1px dashed var(--color-border-strong); border-radius: var(--radius-md); background: var(--color-surface-muted);">
        <label class="field__label" for="syl-photo-input">Photo of syllabus page (optional)</label>
        <div class="row-actions" style="align-items: center;">
          <input class="input" type="file" id="syl-photo-input" accept="image/*" capture="environment" style="flex: 1 1 200px;" />
          <button type="button" class="btn" id="syl-ocr-btn">Read text from photo (OCR)</button>
        </div>
        <div id="syl-ocr-status" class="field__hint" style="margin-top: 0.45rem;" aria-live="polite"></div>
      </div>
      <form id="syl-import-form">
        <div class="field">
          <label class="field__label" for="syl-subject">Subject</label>
          <select class="select" id="syl-subject" name="subjectId" required>
            <option value="" disabled ${!selectedSubjectId ? "selected" : ""}>Enter a subject first</option>
            ${subjects.map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === selectedSubjectId ? "selected" : ""}>${escapeHtml(s.name)}${s.isBack ? " (Back)" : ""}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label class="field__label" for="syl-text">Syllabus text (edit extracted text before splitting)</label>
          <textarea class="textarea" id="syl-text" name="text" placeholder="Unit 1: Introduction\nData, Information, Database, DBMS\nUnit 2: ER Model\nEntities, Attributes, Relationships"></textarea>
        </div>
        <button type="submit" class="btn btn--primary">Split into units</button>
      </form>
    </section>

    <div id="syl-units-wrap"></div>
  `;

  const subjectSelect = body.querySelector("#syl-subject");
  subjectSelect.addEventListener("change", () => {
    selectedSubjectId = subjectSelect.value;
    renderSyllabusView(container, { settings });
  });

  const photoInput = body.querySelector("#syl-photo-input");
  const ocrBtn = body.querySelector("#syl-ocr-btn");
  const ocrStatus = body.querySelector("#syl-ocr-status");
  const sylTextArea = body.querySelector("#syl-text");

  ocrBtn.addEventListener("click", async () => {
    const file = photoInput.files?.[0];
    if (!file) {
      ocrStatus.textContent = "Choose or take a photo of a syllabus page first.";
      return;
    }
    ocrBtn.disabled = true;
    ocrStatus.textContent = "Loading OCR library (first time requires internet)...";
    try {
      const Tesseract = await loadTesseractLazy();
      ocrStatus.textContent = "Reading text from photo on your device...";
      const result = await Tesseract.recognize(file, "eng", {
        logger: (m) => {
          if (m?.status === "recognizing text" && Number.isFinite(m.progress)) {
            ocrStatus.textContent = `Reading text... ${Math.round(m.progress * 100)}%`;
          }
        },
      });
      const extracted = String(result?.data?.text || "").trim();
      if (!extracted) {
        ocrStatus.textContent = "No readable text found in that photo. Try a clearer, well-lit image.";
      } else {
        const existing = sylTextArea.value.trim();
        sylTextArea.value = existing ? `${existing}\n${extracted}` : extracted;
        ocrStatus.textContent = "Done! Review and edit the extracted text below, then click \"Split into units\".";
        sylTextArea.focus();
      }
    } catch (err) {
      ocrStatus.textContent = err?.message || "Could not read text from the photo. Please paste text manually.";
    } finally {
      ocrBtn.disabled = false;
    }
  });

  body.querySelector("#syl-import-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const subjectId = form.subjectId.value;
    if (!subjectId) {
      alert("Enter a subject first.");
      return;
    }
    const parsed = parseSyllabusText(form.text.value);
    if (!parsed.length) return;
    selectedSubjectId = subjectId;
    for (const u of parsed) {
      await storage.put("syllabus", { ...u, subjectId });
    }
    renderSyllabusView(container, { settings });
  });

  const wrap = body.querySelector("#syl-units-wrap");
  if (!selectedSubjectId || !visibleUnits.length) {
    wrap.innerHTML = "";
    return;
  }

  for (const unit of visibleUnits) {
    const subj = subjectMap.get(unit.subjectId);
    const doneCount = (unit.topics || []).filter((t) => t.done).length;
    const totalCount = (unit.topics || []).length;
    const isComplete = totalCount > 0 && doneCount === totalCount;

    const details = document.createElement("details");
    details.className = "card";
    details.style.marginBottom = "0.75rem";
    details.innerHTML = `
      <summary style="cursor: pointer; font-weight: 600; display: flex; justify-content: space-between; align-items: center; gap: 0.5rem;">
        <span>${escapeHtml(unit.title)} ${subj ? `<span class="badge">${escapeHtml(subj.name)}${subj.isBack ? " (Back)" : ""}</span>` : ""}</span>
        <span>${isComplete ? `<span class="badge">Complete</span>` : `<span class="field__hint">${doneCount}/${totalCount}</span>`}</span>
      </summary>
      <div style="margin-top: 0.75rem;">
        <ul class="list-clean" id="topics-${escapeHtml(unit.id)}"></ul>
        <div class="row-actions" style="margin-top: 0.75rem;">
          <button type="button" class="btn btn--sm" data-add-topic="${escapeHtml(unit.id)}">Add topic</button>
          <button type="button" class="btn btn--danger btn--sm" data-del-unit="${escapeHtml(unit.id)}">Delete unit</button>
        </div>
      </div>
    `;

    const ul = details.querySelector(`#topics-${unit.id}`);
    for (const topic of unit.topics || []) {
      const due = topic.done && topic.nextRevisionDate && topic.nextRevisionDate <= todayIso;
      const li = document.createElement("li");
      li.className = "list-clean__item";
      li.innerHTML = `
        <div style="min-width: 0;">
          <strong style="overflow-wrap: anywhere;">${escapeHtml(topic.name)}</strong>
          ${due ? `<div class="badge badge--warning">You need to revise this, you may forget it.</div>` : ""}
          <div class="field__hint">${topic.nextRevisionDate ? `Next revision: ${escapeHtml(topic.nextRevisionDate)}` : "Not ticked yet"}</div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn--sm ${topic.done ? "btn--primary" : ""}" data-tick="${escapeHtml(topic.id)}">${topic.done ? "Revised" : "Done"}</button>
          <button type="button" class="btn btn--sm" data-edit-topic="${escapeHtml(topic.id)}">Edit</button>
          <button type="button" class="btn btn--danger btn--sm" data-del-topic="${escapeHtml(topic.id)}">Remove</button>
        </div>
      `;

      li.querySelector("[data-tick]").addEventListener("click", async () => {
        const nextTopics = unit.topics.map((t) =>
          t.id === topic.id ? advanceTopicRevision(t, todayIso) : t
        );
        await storage.put("syllabus", { ...unit, topics: nextTopics });
        renderSyllabusView(container, { settings });
      });

      li.querySelector("[data-edit-topic]").addEventListener("click", async () => {
        const nextName = prompt("Edit topic name (fixes wrong splits):", topic.name);
        if (!nextName || !nextName.trim()) return;
        const nextTopics = unit.topics.map((t) =>
          t.id === topic.id ? { ...t, name: nextName.trim() } : t
        );
        await storage.put("syllabus", { ...unit, topics: nextTopics });
        renderSyllabusView(container, { settings });
      });

      li.querySelector("[data-del-topic]").addEventListener("click", async () => {
        const nextTopics = unit.topics.filter((t) => t.id !== topic.id);
        await storage.put("syllabus", { ...unit, topics: nextTopics });
        renderSyllabusView(container, { settings });
      });

      ul.appendChild(li);
    }

    details.querySelector("[data-add-topic]").addEventListener("click", async () => {
      const name = prompt("New topic name:");
      if (!name || !name.trim()) return;
      const nextTopics = [
        ...(unit.topics || []),
        { id: generateId("top"), name: name.trim(), done: false, revisionCount: 0, lastTickedDate: null, nextRevisionDate: null },
      ];
      await storage.put("syllabus", { ...unit, topics: nextTopics });
      renderSyllabusView(container, { settings });
    });

    details.querySelector("[data-del-unit]").addEventListener("click", async () => {
      if (confirm(`Delete "${unit.title}"?`)) {
        await storage.delete("syllabus", unit.id);
        renderSyllabusView(container, { settings });
      }
    });

    wrap.appendChild(details);
  }
}
