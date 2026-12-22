/**
 * GPA Calculator (Section 7.4).
 * Reads scales from centralized data/grading-scales.json.
 * Clearly marks unverified scales so students check official sources.
 */

import { escapeHtml } from "../core/ui.js";

let cachedScales = null;

export async function loadGradingScales() {
  if (cachedScales) return cachedScales;
  const res = await fetch("./data/grading-scales.json");
  const json = await res.json();
  cachedScales = json;
  return json;
}

/**
 * Pure lookup: convert numeric marks (0..100) using a grading scale object.
 */
export function lookupGradeByMarks(scale, marks) {
  const num = Number(marks);
  if (!Number.isFinite(num) || num < 0 || num > 100 || !scale?.bands) return null;
  for (const band of scale.bands) {
    if (band.minMarks === null || band.maxMarks === null) continue;
    if (num >= band.minMarks && num <= band.maxMarks) {
      return band;
    }
  }
  return null;
}

export async function renderGpaView(container) {
  const data = await loadGradingScales();
  const scales = data.scales || [];

  container.innerHTML = `
    <div class="split-grid">
      <section class="card">
        <h2>GPA & grade calculator</h2>
        <div class="field">
          <label class="field__label" for="gpa-scale">Education system</label>
          <select class="select" id="gpa-scale">
            ${scales.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join("")}
          </select>
        </div>
        <div id="gpa-badge-slot" style="margin-bottom: 0.75rem;"></div>
        <div class="field">
          <label class="field__label" for="gpa-input">Enter marks (0–100) or CGPA (for CBSE %)</label>
          <input class="input" id="gpa-input" type="number" step="0.01" min="0" max="100" placeholder="e.g. 82" />
        </div>
        <button type="button" class="btn btn--primary" id="gpa-calc">Calculate</button>
        <div id="gpa-result" style="margin-top: 1rem;"></div>
      </section>

      <section class="card">
        <h2>Scale reference</h2>
        <div id="gpa-table-slot"></div>
      </section>
    </div>
  `;

  const sel = container.querySelector("#gpa-scale");
  const badgeSlot = container.querySelector("#gpa-badge-slot");
  const tableSlot = container.querySelector("#gpa-table-slot");
  const resultSlot = container.querySelector("#gpa-result");
  const inputEl = container.querySelector("#gpa-input");

  const getScale = () => scales.find((s) => s.id === sel.value) || scales[0];

  const drawScaleInfo = () => {
    const scale = getScale();
    badgeSlot.innerHTML = scale.verified
      ? `<span class="badge">Verified against official source</span>`
      : `<div class="notice notice--warning"><strong>Unverified:</strong> ${escapeHtml(scale.sourceNote || "Check against the official board or university website before relying on this scale.")}</div>`;

    tableSlot.innerHTML = `
      <ul class="list-clean">
        ${scale.bands
          .map(
            (b) => `
          <li class="list-clean__item">
            <strong>${escapeHtml(b.grade)}</strong>
            <span>GPA: ${b.gpa}${b.minMarks !== null ? ` · Marks: ${b.minMarks}–${b.maxMarks}` : " (marks set by university)"}</span>
          </li>
        `
          )
          .join("")}
      </ul>
      ${
        scale.id === "india-cbse-10"
          ? `<p class="field__hint" style="margin-top: 0.75rem;">CBSE percentage formula: <code>CGPA × 9.5</code></p>`
          : ""
      }
      <p class="field__hint" style="margin-top: 0.75rem;">Planned additions: ${(data.plannedPlaceholders || []).map((p) => escapeHtml(p.name)).join(", ")}.</p>
    `;
  };

  drawScaleInfo();
  sel.addEventListener("change", () => {
    resultSlot.innerHTML = "";
    drawScaleInfo();
  });

  container.querySelector("#gpa-calc").addEventListener("click", () => {
    const scale = getScale();
    const val = Number(inputEl.value);
    if (!Number.isFinite(val)) {
      resultSlot.innerHTML = `<div class="notice notice--danger">Please enter a valid number.</div>`;
      return;
    }

    if (scale.id === "india-cbse-10" && val <= 10) {
      const pct = Math.round(val * 9.5 * 100) / 100;
      resultSlot.innerHTML = `<div class="notice notice--success">Estimated CBSE percentage: <strong>${pct}%</strong> (CGPA ${val} × 9.5)</div>`;
      return;
    }

    if (scale.type === "grade-point-scale") {
      resultSlot.innerHTML = `<div class="notice">For UGC 10-point scale, marks ranges differ by university. Refer to the letter grades on the right.</div>`;
      return;
    }

    const match = lookupGradeByMarks(scale, val);
    if (!match) {
      resultSlot.innerHTML = `<div class="notice notice--danger">Marks must be between 0 and 100.</div>`;
      return;
    }
    resultSlot.innerHTML = `<div class="notice notice--success">Grade: <strong>${escapeHtml(match.grade)}</strong> · GPA: <strong>${match.gpa}</strong></div>`;
  });
}
