/**
 * Flashcards feature (Section 8).
 * - Separate decks per subject (normal + active back subjects).
 * - Sticky-note colours: yellow, red, blue, green.
 * - Mixed quiz with simple spaced repetition ("Know it" / "Don't know it").
 * - Keyboard typing box and optional browser voice quiz.
 * - Make Flashcards screen with copy/download prompt, syllabus topic dropdown, and forgiving parser preview.
 */

import { generateId, getStorage } from "../core/storage.js";
import { listSubjectsForStudy } from "../core/subjects.js";
import {
  buildFlashcardsPrompt,
  matchSpokenAnswer,
  parseFlashcardsOutput,
} from "../parsers/flashcards-parser.js";
import { escapeHtml } from "../core/ui.js";

const STICKY_COLORS = ["yellow", "red", "blue", "green"];

function getSpeechRecognition() {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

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

let activeTab = "decks";
let lastQuizScore = null;

export function getLastQuizScore() {
  return lastQuizScore;
}

export async function renderFlashcardsView(container, { settings }) {
  const storage = getStorage();
  const [subjects, decks, syllabusRows] = await Promise.all([
    listSubjectsForStudy(Boolean(settings.backExamsEnabled), storage),
    storage.getAll("flashcardDecks"),
    storage.getAll("syllabus"),
  ]);
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  container.innerHTML = `
    <div class="row-actions" style="margin-bottom: 1rem;">
      <button type="button" class="btn ${activeTab === "decks" ? "btn--primary" : ""}" id="fc-tab-decks">Decks (${decks.length})</button>
      <button type="button" class="btn ${activeTab === "quiz" ? "btn--primary" : ""}" id="fc-tab-quiz">Mixed Quiz</button>
      <button type="button" class="btn ${activeTab === "make" ? "btn--primary" : ""}" id="fc-tab-make">Make Flashcards</button>
    </div>
    <div id="fc-body"></div>
  `;

  container.querySelector("#fc-tab-decks").addEventListener("click", () => {
    activeTab = "decks";
    renderFlashcardsView(container, { settings });
  });
  container.querySelector("#fc-tab-quiz").addEventListener("click", () => {
    activeTab = "quiz";
    renderFlashcardsView(container, { settings });
  });
  container.querySelector("#fc-tab-make").addEventListener("click", () => {
    activeTab = "make";
    renderFlashcardsView(container, { settings });
  });

  const body = container.querySelector("#fc-body");

  if (activeTab === "make") {
    renderMakeFlashcards(body, { subjects, syllabusRows, storage, settings, container });
    return;
  }

  if (activeTab === "quiz") {
    renderMixedQuiz(body, { decks, storage });
    return;
  }

  // Decks view
  if (!decks.length) {
    body.innerHTML = `<div class="empty-state">No flashcard decks yet. Tap <strong>Make Flashcards</strong> to create your first deck.</div>`;
    return;
  }

  body.innerHTML = `<div class="dashboard-grid" id="fc-deck-grid"></div>`;
  const grid = body.querySelector("#fc-deck-grid");

  for (const deck of decks) {
    const subj = subjectMap.get(deck.subjectId);
    const card = document.createElement("section");
    card.className = "card";
    card.innerHTML = `
      <p class="card__title">${escapeHtml(subj ? subj.name : deck.subjectName || "General")}</p>
      <p class="card__value">${deck.cards.length} cards</p>
      <p class="card__meta">${escapeHtml(deck.topic || "Study deck")}</p>
      <div class="row-actions" style="margin-top: 0.75rem;">
        <button type="button" class="btn btn--primary btn--sm" data-open="${escapeHtml(deck.id)}">View cards</button>
        <button type="button" class="btn btn--danger btn--sm" data-del="${escapeHtml(deck.id)}">Delete</button>
      </div>
    `;
    card.querySelector("[data-open]").addEventListener("click", () => {
      body.innerHTML = `
        <button type="button" class="btn btn--sm" id="fc-back-decks" style="margin-bottom: 1rem;">Back to decks</button>
        <div class="dashboard-grid">
          ${deck.cards
            .map((c, idx) => {
              const color = STICKY_COLORS[idx % STICKY_COLORS.length];
              return `
                <article class="card" style="background: var(--note-${color}); border-color: var(--note-${color}-border); color: var(--note-ink);">
                  <p style="font-weight: 700; color: var(--note-ink);">Q: ${escapeHtml(c.question)}</p>
                  <p style="margin-bottom: 0; color: var(--note-ink);">A: ${escapeHtml(c.answer)}</p>
                </article>
              `;
            })
            .join("")}
        </div>
      `;
      body.querySelector("#fc-back-decks").addEventListener("click", () => renderFlashcardsView(container, { settings }));
    });
    card.querySelector("[data-del]").addEventListener("click", async () => {
      if (confirm("Delete this flashcard deck?")) {
        await storage.delete("flashcardDecks", deck.id);
        renderFlashcardsView(container, { settings });
      }
    });
    grid.appendChild(card);
  }
}

function getTopicsForSubject(syllabusRows, subjectId) {
  if (!subjectId) return [];
  const topics = [];
  const seen = new Set();
  for (const unit of syllabusRows || []) {
    if (unit.subjectId !== subjectId) continue;
    for (const t of unit.topics || []) {
      const name = String(t?.name || "").trim();
      if (name && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        topics.push(name);
      }
    }
  }
  return topics;
}

function renderMakeFlashcards(body, { subjects, syllabusRows, storage, settings, container }) {
  body.innerHTML = `
    <div class="split-grid">
      <section class="card">
        <h2>1. Build your AI prompt</h2>
        <div class="field">
          <label class="field__label" for="mk-subj">Subject</label>
          <select class="select" id="mk-subj">
            <option value="" disabled selected>Select your subject first</option>
            ${subjects.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}${s.isBack ? " (Back)" : ""}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label class="field__label" for="mk-subj-name">Subject name</label>
          <input class="input" id="mk-subj-name" type="text" placeholder="e.g. Database Management System" />
        </div>
        <div class="field">
          <label class="field__label" for="mk-code">Subject code</label>
          <input class="input" id="mk-code" type="text" placeholder="e.g. IT 238" />
        </div>
        <div class="field">
          <label class="field__label" for="mk-topic">Topic</label>
          <div id="mk-topic-slot">
            <input class="input" id="mk-topic" type="text" placeholder="e.g. Normalization" />
          </div>
        </div>
        <div class="field">
          <label class="field__label" for="mk-prompt">Copy-paste prompt</label>
          <textarea class="textarea" id="mk-prompt" readonly style="min-height: 150px; font-family: var(--font-mono); font-size: 0.78rem;"></textarea>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn--primary btn--sm" id="mk-copy">Copy prompt</button>
          <button type="button" class="btn btn--sm" id="mk-download">Download .txt</button>
        </div>
      </section>

      <section class="card">
        <h2>2. Paste AI answer back</h2>
        <div class="field">
          <label class="field__label" for="mk-raw">AI response</label>
          <textarea class="textarea" id="mk-raw" style="min-height: 160px;" placeholder="Paste the AI output containing ===START=== and ===END=== here..."></textarea>
        </div>
        <button type="button" class="btn btn--primary" id="mk-parse">Preview cards</button>
        <div id="mk-preview" style="margin-top: 1rem;"></div>
      </section>
    </div>
  `;

  const subjSel = body.querySelector("#mk-subj");
  const nameIn = body.querySelector("#mk-subj-name");
  const codeIn = body.querySelector("#mk-code");
  const topicSlot = body.querySelector("#mk-topic-slot");
  const promptBox = body.querySelector("#mk-prompt");
  let currentTopicValue = "";

  const syncPrompt = () => {
    promptBox.value = buildFlashcardsPrompt({
      subject: nameIn.value,
      code: codeIn.value,
      topic: currentTopicValue,
    });
  };

  const renderTopicInput = (subjectId) => {
    const topics = getTopicsForSubject(syllabusRows, subjectId);
    if (topics.length) {
      currentTopicValue = topics[0];
      topicSlot.innerHTML = `
        <select class="select" id="mk-topic">
          ${topics.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("")}
        </select>
      `;
      const sel = topicSlot.querySelector("#mk-topic");
      sel.addEventListener("change", () => {
        currentTopicValue = sel.value;
        syncPrompt();
      });
    } else {
      currentTopicValue = "";
      topicSlot.innerHTML = `<input class="input" id="mk-topic" type="text" placeholder="e.g. Normalization" />`;
      const inp = topicSlot.querySelector("#mk-topic");
      inp.addEventListener("input", () => {
        currentTopicValue = inp.value;
        syncPrompt();
      });
    }
    syncPrompt();
  };

  renderTopicInput("");

  subjSel.addEventListener("change", () => {
    const picked = subjects.find((s) => s.id === subjSel.value);
    if (picked) {
      nameIn.value = picked.name;
      codeIn.value = picked.code || "";
    }
    renderTopicInput(subjSel.value);
  });
  nameIn.addEventListener("input", syncPrompt);
  codeIn.addEventListener("input", syncPrompt);

  body.querySelector("#mk-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(promptBox.value);
      alert("Prompt copied!");
    } catch {
      promptBox.select();
      alert("Please press Ctrl+C / Copy to copy the selected prompt.");
    }
  });
  body.querySelector("#mk-download").addEventListener("click", () => {
    downloadTextFile("lakshya-flashcards-prompt.txt", promptBox.value);
  });

  body.querySelector("#mk-parse").addEventListener("click", () => {
    const raw = body.querySelector("#mk-raw").value;
    const { cards, failedLines } = parseFlashcardsOutput(raw);
    const previewEl = body.querySelector("#mk-preview");

    if (!cards.length) {
      previewEl.innerHTML = `<div class="notice notice--danger">No flashcards could be read. Make sure the answer includes <code>Q:</code> and <code>A:</code> lines.</div>`;
      return;
    }

    const drawPreview = () => {
      previewEl.innerHTML = `
        <div class="notice notice--success" style="margin-bottom: 0.75rem;">
          Read <strong>${cards.length}</strong> card(s).${failedLines.length ? ` ${failedLines.length} line(s) could not be read.` : ""}
        </div>
        <div class="row-actions" style="margin-bottom: 0.75rem;">
          <button type="button" class="btn btn--primary" id="mk-save-deck">Save deck (${cards.length} cards)</button>
        </div>
        <ul class="list-clean">
          ${cards
            .map(
              (c, i) => `
            <li class="list-clean__item">
              <div style="min-width: 0;">
                <strong>Q: ${escapeHtml(c.question)}</strong>
                <div class="field__hint">A: ${escapeHtml(c.answer)}</div>
              </div>
              <button type="button" class="btn btn--danger btn--sm" data-rm="${i}">Remove</button>
            </li>
          `
            )
            .join("")}
        </ul>
      `;

      previewEl.querySelectorAll("[data-rm]").forEach((btn) => {
        btn.addEventListener("click", () => {
          cards.splice(Number(btn.dataset.rm), 1);
          drawPreview();
        });
      });

      previewEl.querySelector("#mk-save-deck").addEventListener("click", async () => {
        await storage.put("flashcardDecks", {
          id: generateId("deck"),
          subjectId: subjSel.value,
          subjectName: nameIn.value.trim() || "General",
          topic: currentTopicValue.trim() || "Imported deck",
          cards: cards.map((c) => ({
            id: generateId("card"),
            question: c.question,
            answer: c.answer,
            box: 0,
            dueAt: 0,
          })),
          createdAt: new Date().toISOString(),
        });
        activeTab = "decks";
        renderFlashcardsView(container, { settings });
      });
    };

    drawPreview();
  });
}

function renderQuizFeedback(containerEl, prefixLabel, userText, check) {
  const bg = check.matched ? "#e8f6ee" : "#fff4e5";
  const border = check.matched ? "#2f6f4e" : "#b86b00";
  containerEl.innerHTML = `
    <div style="padding: 0.75rem 0.9rem; border-radius: var(--radius-md); background: ${bg}; border: 1.5px solid ${border}; color: #1f2a22; font-weight: 500; line-height: 1.45;">
      <strong>${escapeHtml(prefixLabel)}:</strong> "${escapeHtml(userText)}" — ${check.matched ? "Close match!" : "Review the answer above."} (${Math.round(check.score * 100)}% word match)
    </div>
  `;
}

function renderMixedQuiz(body, { decks }) {
  const queue = [];
  for (const d of decks) {
    for (const c of d.cards) {
      queue.push({ ...c, deckId: d.id, color: STICKY_COLORS[queue.length % STICKY_COLORS.length] });
    }
  }

  if (!queue.length) {
    body.innerHTML = `<div class="empty-state">Add at least one flashcard deck to play the mixed quiz.</div>`;
    return;
  }

  const SpeechRec = getSpeechRecognition();
  let known = 0;
  let totalAnswered = 0;
  let revealed = false;

  const drawCard = () => {
    const current = queue[0];
    if (!current) {
      lastQuizScore = totalAnswered ? Math.round((known / totalAnswered) * 100) : 0;
      body.innerHTML = `
        <div class="card" style="text-align: center;">
          <h2>Quiz complete!</h2>
          <p class="card__value">${lastQuizScore}%</p>
          <p class="card__meta">${known} known out of ${totalAnswered} answers</p>
          <button type="button" class="btn btn--primary" id="qz-restart">Play again</button>
        </div>
      `;
      body.querySelector("#qz-restart").addEventListener("click", () => renderMixedQuiz(body, { decks }));
      return;
    }

    body.innerHTML = `
      <div class="card" style="background: var(--note-${current.color}); border-color: var(--note-${current.color}-border); color: var(--note-ink); max-width: 640px; margin: 0 auto;">
        <p class="card__title" style="color: var(--note-ink);">Remaining: ${queue.length} · Known: ${known}</p>
        <h2 style="color: var(--note-ink); margin: 0.75rem 0;">${escapeHtml(current.question)}</h2>
        ${revealed ? `<div class="notice" style="margin: 1rem 0; background: #ffffff; border: 1.5px solid #2f6f4e; color: #1f2a22;"><strong>Answer:</strong> ${escapeHtml(current.answer)}</div>` : ""}

        <div class="field" style="margin-top: 0.75rem;">
          <label class="field__label" for="qz-typed" style="color: var(--note-ink);">Type your answer</label>
          <div class="row-actions" style="align-items: center;">
            <input class="input" id="qz-typed" type="text" placeholder="Type your answer here..." style="flex: 1 1 200px; background: #ffffff; color: #1f2a22; border-color: rgba(31,42,34,0.35);" />
            <button type="button" class="btn btn--primary" id="qz-check-typed">Check answer</button>
          </div>
        </div>

        <div class="row-actions" style="margin-top: 0.75rem;">
          ${!revealed ? `<button type="button" class="btn btn--primary" id="qz-reveal">Show answer</button>` : ""}
          ${
            SpeechRec
              ? `<button type="button" class="btn" id="qz-voice">Speak answer</button>`
              : `<span class="field__hint" style="color: #1f2a22; opacity: 0.9;">Voice mode is unavailable in this browser (no Speech Recognition API).</span>`
          }
          ${
            revealed
              ? `
            <button type="button" class="btn btn--primary" id="qz-know">Know it</button>
            <button type="button" class="btn btn--danger" id="qz-dont">Don't know it</button>
          `
              : ""
          }
        </div>
        <div id="qz-voice-result" style="margin-top: 0.75rem;"></div>
      </div>
    `;

    const typedIn = body.querySelector("#qz-typed");
    const checkTypedBtn = body.querySelector("#qz-check-typed");
    const checkTypedAnswer = () => {
      const typed = typedIn.value.trim();
      if (!typed) return;
      const check = matchSpokenAnswer(typed, current.answer);
      revealed = true;
      drawCard();
      renderQuizFeedback(body.querySelector("#qz-voice-result"), "You typed", typed, check);
    };
    checkTypedBtn.addEventListener("click", checkTypedAnswer);
    typedIn.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        checkTypedAnswer();
      }
    });

    const revealBtn = body.querySelector("#qz-reveal");
    if (revealBtn) {
      revealBtn.addEventListener("click", () => {
        revealed = true;
        drawCard();
      });
    }

    const voiceBtn = body.querySelector("#qz-voice");
    if (voiceBtn && SpeechRec) {
      voiceBtn.addEventListener("click", () => {
        const rec = new SpeechRec();
        rec.lang = "en-US";
        voiceBtn.textContent = "Listening...";
        rec.onresult = (e) => {
          const spoken = e.results?.[0]?.[0]?.transcript || "";
          const check = matchSpokenAnswer(spoken, current.answer);
          revealed = true;
          drawCard();
          renderQuizFeedback(body.querySelector("#qz-voice-result"), "You said", spoken, check);
        };
        rec.onerror = () => {
          voiceBtn.textContent = "Speak answer";
        };
        rec.start();
      });
    }

    const knowBtn = body.querySelector("#qz-know");
    if (knowBtn) {
      knowBtn.addEventListener("click", () => {
        known += 1;
        totalAnswered += 1;
        queue.shift(); // mastered for this round
        revealed = false;
        drawCard();
      });
    }

    const dontBtn = body.querySelector("#qz-dont");
    if (dontBtn) {
      dontBtn.addEventListener("click", () => {
        totalAnswered += 1;
        const missed = queue.shift();
        queue.splice(Math.min(2, queue.length), 0, missed); // bring back soon
        revealed = false;
        drawCard();
      });
    }
  };

  drawCard();
}
