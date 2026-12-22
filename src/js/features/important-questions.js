/**
 * Exam Important Questions bank (Section 9).
 * Separate from flashcards. Single-part import (file upload or paste) covering Groups A–D.
 * Research notes are stored in the backend only and never shown in the UI.
 */

import { generateId, getStorage } from "../core/storage.js";
import { listSubjectsForStudy } from "../core/subjects.js";
import {
  buildImportantQuestionsPrompt,
  IMPORTANT_QUESTIONS_DISCLAIMER,
  parseImportantQuestionsOutput,
} from "../parsers/important-questions-parser.js";
import { escapeHtml } from "../core/ui.js";

function downloadTextFile(filename, text) {
  const blob = new Blob([text], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

let activeTab = "bank";
let selectedBankKey = "";

export async function renderImportantQuestionsView(container, { settings }) {
  const storage = getStorage();
  const [subjects, banks] = await Promise.all([
    listSubjectsForStudy(Boolean(settings.backExamsEnabled), storage),
    storage.getAll("importantQuestions"),
  ]);

  // Unique subjects that have been added through Add / AI Prompt
  const bankSubjects = [];
  const seenKeys = new Set();
  for (const b of banks) {
    const key = b.subjectId || `name:${String(b.subjectName || "").trim().toLowerCase()}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      bankSubjects.push({ key, label: b.subjectName || "Subject" });
    }
  }

  if (selectedBankKey && !seenKeys.has(selectedBankKey)) {
    selectedBankKey = "";
  }
  if (!selectedBankKey && bankSubjects.length) {
    selectedBankKey = bankSubjects[0].key;
  }

  const visibleBanks = selectedBankKey
    ? banks.filter((b) => {
        const key = b.subjectId || `name:${String(b.subjectName || "").trim().toLowerCase()}`;
        return key === selectedBankKey;
      })
    : [];

  const visibleQuestionCount = visibleBanks.reduce(
    (sum, b) => sum + (b.groups || []).reduce((acc, g) => acc + (g.questions?.length || 0), 0),
    0
  );

  container.innerHTML = `
    <div class="notice notice--warning" style="margin-bottom: 1rem;">
      <strong>Honest note:</strong> ${escapeHtml(IMPORTANT_QUESTIONS_DISCLAIMER)}
    </div>

    <div class="row-actions" style="margin-bottom: 1rem;">
      <button type="button" class="btn ${activeTab === "bank" ? "btn--primary" : ""}" id="iq-tab-bank">Question Bank (${visibleQuestionCount})</button>
      <button type="button" class="btn ${activeTab === "build" ? "btn--primary" : ""}" id="iq-tab-build">Add / AI Prompt</button>
    </div>

    <div id="iq-body"></div>
  `;

  container.querySelector("#iq-tab-bank").addEventListener("click", () => {
    activeTab = "bank";
    renderImportantQuestionsView(container, { settings });
  });
  container.querySelector("#iq-tab-build").addEventListener("click", () => {
    activeTab = "build";
    renderImportantQuestionsView(container, { settings });
  });

  const body = container.querySelector("#iq-body");

  if (activeTab === "build") {
    body.innerHTML = `
      <div class="split-grid">
        <section class="card">
          <h2>1. Build Important Questions Prompt</h2>
          <div class="field">
            <label class="field__label" for="iq-subj">Subject</label>
            <select class="select" id="iq-subj" required>
              <option value="" disabled selected>Please select subject first</option>
              ${subjects.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}${s.isBack ? " (Back)" : ""}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label class="field__label" for="iq-name">Subject name</label>
            <input class="input" id="iq-name" type="text" placeholder="e.g. Database Management System" />
          </div>
          <div class="field">
            <label class="field__label" for="iq-code">Subject code</label>
            <input class="input" id="iq-code" type="text" placeholder="e.g. IT 238" />
          </div>
          <div class="field">
            <label class="field__label" for="iq-level">Level / program (optional)</label>
            <input class="input" id="iq-level" type="text" placeholder="e.g. BIM Tribhuvan University" />
          </div>
          <div class="row-actions">
            <div class="field" style="flex: 1 1 90px;">
              <label class="field__label" for="iq-count-a">Group A</label>
              <input class="input" id="iq-count-a" type="number" min="0" max="100" value="20" />
            </div>
            <div class="field" style="flex: 1 1 90px;">
              <label class="field__label" for="iq-count-b">Group B</label>
              <input class="input" id="iq-count-b" type="number" min="0" max="100" value="10" />
            </div>
            <div class="field" style="flex: 1 1 90px;">
              <label class="field__label" for="iq-count-c">Group C</label>
              <input class="input" id="iq-count-c" type="number" min="0" max="100" value="8" />
            </div>
            <div class="field" style="flex: 1 1 90px;">
              <label class="field__label" for="iq-count-d">Group D</label>
              <input class="input" id="iq-count-d" type="number" min="0" max="100" value="6" />
            </div>
          </div>
          <div class="field">
            <label class="field__label" for="iq-prompt">Prompt</label>
            <textarea class="textarea" id="iq-prompt" readonly style="min-height: 170px; font-family: var(--font-mono); font-size: 0.78rem;"></textarea>
          </div>
          <div class="row-actions">
            <button type="button" class="btn btn--primary btn--sm" id="iq-copy">Copy prompt</button>
            <button type="button" class="btn btn--sm" id="iq-dl">Download .txt</button>
          </div>
        </section>

        <section class="card">
          <h2>2. Upload or paste AI answer</h2>
          <p class="field__hint">The prompt asks the AI for all four groups (A, B, C, and D) in one part, or as a downloadable <code>.txt</code> file if too long.</p>
          <div class="field">
            <label class="field__label" for="iq-file">Upload .txt file</label>
            <input class="input" id="iq-file" type="file" accept=".txt,text/plain" />
          </div>
          <div class="field">
            <label class="field__label" for="iq-paste">Paste here</label>
            <textarea class="textarea" id="iq-paste" style="min-height: 220px;" placeholder="Paste the full ===START=== ... ===END=== answer here"></textarea>
          </div>
          <button type="button" class="btn btn--primary" id="iq-save">Parse & save</button>
          <div id="iq-msg" style="margin-top: 0.75rem;"></div>
        </section>
      </div>
    `;

    const subjSel = body.querySelector("#iq-subj");
    const nameIn = body.querySelector("#iq-name");
    const codeIn = body.querySelector("#iq-code");
    const levelIn = body.querySelector("#iq-level");
    const countAIn = body.querySelector("#iq-count-a");
    const countBIn = body.querySelector("#iq-count-b");
    const countCIn = body.querySelector("#iq-count-c");
    const countDIn = body.querySelector("#iq-count-d");
    const promptBox = body.querySelector("#iq-prompt");
    const fileIn = body.querySelector("#iq-file");
    const pasteBox = body.querySelector("#iq-paste");

    const sync = () => {
      promptBox.value = buildImportantQuestionsPrompt({
        subject: nameIn.value,
        code: codeIn.value,
        level: levelIn.value,
        groupACount: countAIn.value,
        groupBCount: countBIn.value,
        groupCCount: countCIn.value,
        groupDCount: countDIn.value,
      });
    };
    sync();

    subjSel.addEventListener("change", () => {
      const picked = subjects.find((s) => s.id === subjSel.value);
      if (picked) {
        nameIn.value = picked.name;
        codeIn.value = picked.code || "";
      }
      sync();
    });
    nameIn.addEventListener("input", sync);
    codeIn.addEventListener("input", sync);
    levelIn.addEventListener("input", sync);
    countAIn.addEventListener("input", sync);
    countBIn.addEventListener("input", sync);
    countCIn.addEventListener("input", sync);
    countDIn.addEventListener("input", sync);

    body.querySelector("#iq-copy").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(promptBox.value);
        alert("Prompt copied!");
      } catch {
        promptBox.select();
      }
    });
    body.querySelector("#iq-dl").addEventListener("click", () => {
      downloadTextFile("lakshya-important-questions-prompt.txt", promptBox.value);
    });
    fileIn.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      pasteBox.value = await file.text();
    });
    body.querySelector("#iq-save").addEventListener("click", async () => {
      const msg = body.querySelector("#iq-msg");
      if (!subjSel.value) {
        msg.innerHTML = `<div class="notice notice--danger">Please select subject first.</div>`;
        return;
      }
      let rawText = pasteBox.value;
      if (!rawText.trim() && fileIn.files?.[0]) {
        rawText = await fileIn.files[0].text();
      }
      const parsed = parseImportantQuestionsOutput(rawText);
      const count = parsed.groups.reduce((acc, g) => acc + g.questions.length, 0);
      if (!count) {
        msg.innerHTML = `<div class="notice notice--danger">No questions found. Check that markers like <code>===Q===</code> and <code>===ANSWER===</code> are included.</div>`;
        return;
      }
      const savedSubjectName = nameIn.value.trim() || subjects.find((s) => s.id === subjSel.value)?.name || "Subject";
      await storage.put("importantQuestions", {
        id: generateId("iq"),
        subjectId: subjSel.value,
        subjectName: savedSubjectName,
        researchNotes: parsed.researchNotes, // Kept in backend only; never displayed
        groups: parsed.groups,
        createdAt: new Date().toISOString(),
      });
      selectedBankKey = subjSel.value;
      activeTab = "bank";
      renderImportantQuestionsView(container, { settings });
    });
    return;
  }

  if (!banks.length) {
    body.innerHTML = `<div class="empty-state">No question banks saved yet. Tap <strong>Add / AI Prompt</strong> to import one.</div>`;
    return;
  }

  const filterCard = document.createElement("section");
  filterCard.className = "card";
  filterCard.style.marginBottom = "1rem";
  filterCard.innerHTML = `
    <div class="field" style="margin-bottom: 0;">
      <label class="field__label" for="iq-bank-filter">Subject</label>
      <select class="select" id="iq-bank-filter">
        ${bankSubjects
          .map(
            (s) =>
              `<option value="${escapeHtml(s.key)}" ${s.key === selectedBankKey ? "selected" : ""}>${escapeHtml(s.label)}</option>`
          )
          .join("")}
      </select>
    </div>
  `;
  filterCard.querySelector("#iq-bank-filter").addEventListener("change", (e) => {
    selectedBankKey = e.target.value;
    renderImportantQuestionsView(container, { settings });
  });
  body.appendChild(filterCard);

  for (const bank of visibleBanks) {
    const card = document.createElement("section");
    card.className = "card";
    card.style.marginBottom = "1rem";
    const totalQ = bank.groups.reduce((acc, g) => acc + g.questions.length, 0);
    card.innerHTML = `
      <div class="row-actions" style="justify-content: space-between; margin-bottom: 0.75rem;">
        <div>
          <h2>${escapeHtml(bank.subjectName)}</h2>
          <p class="card__meta">${totalQ} questions across ${bank.groups.length} group(s)</p>
        </div>
        <button type="button" class="btn btn--danger btn--sm" data-del-bank="${escapeHtml(bank.id)}">Delete</button>
      </div>
      ${bank.groups
        .map(
          (g, gi) => `
        <div style="margin-bottom: 1rem;">
          <h3>${escapeHtml(g.title)}</h3>
          <ul class="list-clean">
            ${g.questions
              .map(
                (q, qi) => `
              <li class="list-clean__item" style="flex-direction: column; align-items: stretch;">
                <div class="row-actions" style="justify-content: space-between;">
                  <strong>${escapeHtml(q.question)} <span class="badge">${escapeHtml(q.marks)} mark(s)</span></strong>
                  <div class="row-actions">
                    ${["important", "revised", "hard"]
                      .map((tag) => {
                        const active = (q.tags || []).includes(tag);
                        return `<button type="button" class="btn btn--sm ${active ? "btn--primary" : ""}" data-tag="${gi}:${qi}:${tag}">${tag}</button>`;
                      })
                      .join("")}
                  </div>
                </div>
                <details style="margin-top: 0.5rem;">
                  <summary style="cursor: pointer; font-weight: 600; color: var(--color-primary);">Show answer</summary>
                  <pre style="white-space: pre-wrap; font-family: inherit; margin: 0.5rem 0 0;">${escapeHtml(q.answer)}</pre>
                </details>
              </li>
            `
              )
              .join("")}
          </ul>
        </div>
      `
        )
        .join("")}
    `;

    card.querySelector("[data-del-bank]").addEventListener("click", async () => {
      if (confirm("Delete this question bank?")) {
        await storage.delete("importantQuestions", bank.id);
        renderImportantQuestionsView(container, { settings });
      }
    });

    card.querySelectorAll("[data-tag]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const [gi, qi, tag] = btn.dataset.tag.split(":");
        const q = bank.groups[Number(gi)].questions[Number(qi)];
        const tags = new Set(q.tags || []);
        if (tags.has(tag)) tags.delete(tag);
        else tags.add(tag);
        q.tags = [...tags];
        await storage.put("importantQuestions", bank);
        renderImportantQuestionsView(container, { settings });
      });
    });

    body.appendChild(card);
  }
}
