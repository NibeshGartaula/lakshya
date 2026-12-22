/**
 * Marks tracker (Section 7.13).
 * Enter marks per subject with full marks and date.
 * Draws a plain SVG graph per subject over time (no heavy chart library).
 */

import { generateId, getStorage } from "../core/storage.js";
import { listSubjectsForStudy } from "../core/subjects.js";
import { createDatePairElement, getTodayIso } from "../core/dates.js";
import { escapeHtml, formatPercent } from "../core/ui.js";

function buildLineGraphSvg(items) {
  if (!items.length) return "";
  const w = 320;
  const h = 110;
  const pad = 16;
  const sorted = [...items].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const points = sorted.map((it, i) => {
    const pct = it.fullMarks > 0 ? Math.min(100, Math.max(0, (it.score / it.fullMarks) * 100)) : 0;
    const x = sorted.length === 1 ? w / 2 : pad + (i / (sorted.length - 1)) * (w - pad * 2);
    const y = h - pad - (pct / 100) * (h - pad * 2);
    return { x, y, pct, label: it.testName };
  });
  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const dots = points
    .map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="var(--color-primary)"><title>${escapeHtml(p.label)}: ${p.pct.toFixed(1)}%</title></circle>`)
    .join("");
  return `
    <svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="Marks percentage graph over time">
      <line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="var(--color-border-strong)" stroke-width="1" />
      <line x1="${pad}" y1="${pad}" x2="${w - pad}" y2="${pad}" stroke="var(--color-border)" stroke-dasharray="3 3" stroke-width="1" />
      ${sorted.length > 1 ? `<polyline fill="none" stroke="var(--color-primary)" stroke-width="2.5" points="${polyline}" />` : ""}
      ${dots}
    </svg>
  `;
}

export async function renderMarksView(container, { settings }) {
  const storage = getStorage();
  const [subjects, marks] = await Promise.all([
    listSubjectsForStudy(Boolean(settings.backExamsEnabled), storage),
    storage.getAll("marks"),
  ]);
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  const totalScore = marks.reduce((a, m) => a + (Number(m.score) || 0), 0);
  const totalFull = marks.reduce((a, m) => a + (Number(m.fullMarks) || 0), 0);
  const overallPct = totalFull > 0 ? (totalScore / totalFull) * 100 : null;

  container.innerHTML = `
    <div class="card" style="margin-bottom: 1rem;">
      <p class="card__title">Overall marks percentage</p>
      <p class="card__value">${overallPct === null ? "—" : formatPercent(overallPct)}</p>
      <p class="card__meta">${totalScore} / ${totalFull} total marks across ${marks.length} test(s)</p>
    </div>

    <div class="split-grid">
      <section class="card">
        <h2>Add test / exam marks</h2>
        <form id="marks-form">
          <div class="field">
            <label class="field__label" for="mk-subject">Subject</label>
            <select class="select" id="mk-subject" name="subjectId" required>
              <option value="">General</option>
              ${subjects.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}${s.isBack ? " [Back]" : ""}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label class="field__label" for="mk-test">Test / exam name</label>
            <input class="input" id="mk-test" name="testName" type="text" required placeholder="e.g. Pre-board" />
          </div>
          <div class="row-actions">
            <div class="field" style="flex: 1 1 100px;">
              <label class="field__label" for="mk-score">Marks obtained</label>
              <input class="input" id="mk-score" name="score" type="number" step="0.5" min="0" required />
            </div>
            <div class="field" style="flex: 1 1 100px;">
              <label class="field__label" for="mk-full">Full marks</label>
              <input class="input" id="mk-full" name="fullMarks" type="number" step="0.5" min="1" value="100" required />
            </div>
          </div>
          <div class="field">
            <label class="field__label" for="mk-date">Date</label>
            <input class="input" id="mk-date" name="date" type="date" required value="${getTodayIso()}" />
          </div>
          <button type="submit" class="btn btn--primary">Save marks</button>
        </form>
      </section>

      <section class="card">
        <h2>Progress by subject</h2>
        <div id="marks-graphs"></div>
      </section>
    </div>
  `;

  const graphsWrap = container.querySelector("#marks-graphs");
  if (!marks.length) {
    graphsWrap.innerHTML = `<div class="empty-state">Add your first test result to see a progress graph.</div>`;
  } else {
    const groups = new Map();
    for (const m of marks) {
      const key = m.subjectId || "general";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(m);
    }

    for (const [key, list] of groups.entries()) {
      const subj = subjectMap.get(key);
      const sec = document.createElement("div");
      sec.style.marginBottom = "1rem";
      sec.innerHTML = `
        <h3>${escapeHtml(subj ? subj.name : "General")}</h3>
        ${buildLineGraphSvg(list)}
        <ul class="list-clean" style="margin-top: 0.5rem;"></ul>
      `;
      const ul = sec.querySelector("ul");
      for (const m of list.sort((a, b) => String(b.date).localeCompare(String(a.date)))) {
        const li = document.createElement("li");
        li.className = "list-clean__item";
        const pct = m.fullMarks > 0 ? formatPercent((m.score / m.fullMarks) * 100) : "—";
        const left = document.createElement("div");
        left.innerHTML = `<strong>${escapeHtml(m.testName)}</strong> — ${m.score}/${m.fullMarks} (${pct})`;
        left.appendChild(document.createElement("br"));
        left.appendChild(createDatePairElement(m.date, settings.showNepaliDate));
        const del = document.createElement("button");
        del.type = "button";
        del.className = "btn btn--danger btn--sm";
        del.textContent = "Delete";
        del.addEventListener("click", async () => {
          await storage.delete("marks", m.id);
          renderMarksView(container, { settings });
        });
        li.appendChild(left);
        li.appendChild(del);
        ul.appendChild(li);
      }
      graphsWrap.appendChild(sec);
    }
  }

  container.querySelector("#marks-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    await storage.put("marks", {
      id: generateId("mrk"),
      subjectId: f.subjectId.value,
      testName: f.testName.value.trim(),
      score: Number(f.score.value),
      fullMarks: Number(f.fullMarks.value),
      date: f.date.value,
    });
    renderMarksView(container, { settings });
  });
}
