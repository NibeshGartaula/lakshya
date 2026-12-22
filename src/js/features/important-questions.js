/**
 * Exam Important Questions bank (Section 9).
 * Separate from flashcards. Supports multi-part paste joining and plain text file import.
 */

import { generateId, getStorage } from "../core/storage.js";
import { listSubjectsForStudy } from "../core/subjects.js";
import {
  buildImportantQuestionsPrompt,
  IMPORTANT_QUESTIONS_DISCLAIMER,
  joinPartsInOrder,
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

export async function renderImportantQuestionsView(container, { settings }) {
  const storage = getStorage();
  const [subjects, banks] = await Promise.all([
    listSubjectsForStudy(Boolean(settings.backExamsEnabled), storage),
    storage.getAll("importantQuestions"),
  ]);

  container.innerHTML = `
    <div class="notice notice--warning" style="margin-bottom: 1rem;">
      <strong>Honest note:</strong> ${escapeHtml(IMPORTANT_QUESTIONS_DISCLAIMER)}
    </div>

    <div class="row-actions" style="margin-bottom: 1rem;">
      <button type="button" class="btn ${activeTab === "bank" ? "btn--primary" : ""}" id="iq-tab-bank">Question Bank (${banks.length})</button>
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
            <select class="select" id="iq-subj">
              <option value="">Custom</option>
              ${subjects.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}${s.isBack ? " [Back]" : ""}</option>`).join("")}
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
          <div class="field">
            <label class="field__label" for="iq-prompt">Prompt</label>
            <textarea class="textarea" id="iq-prompt" readonly style="min-height: 150px; font-family: var(--font-mono); font-size: 0.78rem;"></textarea>
          </div>
          <div class="row-actions">
            <button type="button" class="btn btn--primary btn--sm" id="iq-copy">Copy prompt</button>
            <button type="button" class="btn btn--sm" id="iq-dl">Download .txt</button>
          </div>
        </section>

        <section class="card">
          <h2>2. Paste answer (1 or more parts)</h2>
          <p class="field__hint">Supports pasted text and plain <code>.txt</code> files offline. PDF/Word parsing requires extra offline libraries and is not bundled yet.</p>
          <div class="field">
            <label class="field__label" for="iq-file">Load .txt file (optional)</label>
            <input class="input" id="iq-file" type="file" accept=".txt,text/plain" />
          </div>
          <div class="field">
            <label class="field__label" for="iq-part1">Part 1</label>
            <textarea class="textarea" id="iq-part1" placeholder="Paste ===START=== ... ===ENDQ=== here"></textarea>
          </div>
          <div class="field">
            <label class="field__label" for="iq-part2">Part 2 (optional, if AI answer was split)</label>
            <textarea class="textarea" id="iq-part2" placeholder="Paste continuation part here..."></textarea>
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
    const promptBox = body.querySelector("#iq-prompt");
    const sync = () => {
      promptBox.value = buildImportantQuestionsPrompt({
        subject: nameIn.value,
        code: codeIn.value,
        level: levelIn.value,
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
    body.querySelector("#iq-file").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      body.querySelector("#iq-part1").value = await file.text();
    });
    body.querySelector("#iq-save").addEventListener("click", async () => {
      const combined = joinPartsInOrder([
        body.querySelector("#iq-part1").value,
        body.querySelector("#iq-part2").value,
      ]);
      const parsed = parseImportantQuestionsOutput(combined);
      const count = parsed.groups.reduce((acc, g) => acc + g.questions.length, 0);
      if (!count) {
        body.querySelector("#iq-msg").innerHTML = `<div class="notice notice--danger">No questions found. Check that markers like <code>===Q===</code> and <code>===ANSWER===</code> are included.</div>`;
        return;
      }
      await storage.put("importantQuestions", {
        id: generateId("iq"),
        subjectId: subjSel.value,
        subjectName: nameIn.value.trim() || "General",
        researchNotes: parsed.researchNotes,
        groups: parsed.groups,
        createdAt: new Date().toISOString(),
      });
      activeTab = "bank";
      renderImportantQuestionsView(container, { settings });
    });
    return;
  }

  if (!banks.length) {
    body.innerHTML = `<div class="empty-state">No question banks saved yet. Tap <strong>Add / AI Prompt</strong> to import one.</div>`;
    return;
  }

  for (const bank of banks) {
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
      ${bank.researchNotes ? `<div class="notice" style="margin-bottom: 0.75rem;"><strong>Research notes:</strong><br />${escapeHtml(bank.researchNotes)}</div>` : ""}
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
