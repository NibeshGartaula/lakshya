/**
 * GPA Calculator:
 * - Loads centralized grading scales from data/grading-scales.json.
 * - Lets students enter multiple subjects with credit hours.
 * - Per subject: choose between Marks (0-100) OR Direct Grade / GPA.
 * - Computes final credit-weighted GPA.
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

export function lookupGradeByLabel(scale, label) {
  const clean = String(label || "").trim().toUpperCase();
  if (!clean || !scale?.bands) return null;
  return scale.bands.find((b) => String(b.grade).toUpperCase() === clean) || null;
}

/**
 * Find the matching letter grade band for a numeric GPA on the selected scale.
 * Prefers explicit gpaMin/gpaMax ranges (e.g. TU FoM), otherwise picks the
 * highest band whose gpa <= input GPA (with a small floating-point tolerance).
 */
export function lookupGradeByGpa(scale, gpaValue) {
  const num = Number(gpaValue);
  const maxGpa = Number(scale?.maxGpa) || 4.0;
  if (!Number.isFinite(num) || num < 0 || num > maxGpa || !scale?.bands?.length) return null;

  const eps = 1e-9;
  const bands = [...scale.bands].sort((a, b) => Number(b.gpa) - Number(a.gpa));

  // 1. Check explicit ranges if the scale defines gpaMin / gpaMax
  for (const band of bands) {
    if (band.gpaMin !== undefined && band.gpaMax !== undefined && band.gpaMin !== null && band.gpaMax !== null) {
      if (num >= Number(band.gpaMin) - eps && num <= Number(band.gpaMax) + eps) {
        return band;
      }
    }
  }

  // 2. Fallback: exact match or highest band whose base GPA is <= input
  for (const band of bands) {
    if (num >= Number(band.gpa) - eps) {
      return band;
    }
  }

  return bands[bands.length - 1] || null;
}

/**
 * Pure credit-weighted GPA calculator.
 * Each row: { name, mode: "marks" | "grade" | "gpa", value, credits }
 */
export function calculateWeightedGpa(rows, scale) {
  let weightedSum = 0;
  let totalCredits = 0;
  const results = [];

  for (const r of rows || []) {
    const credits = Number(r.credits);
    if (!Number.isFinite(credits) || credits <= 0) continue;

    let gpa = null;
    let grade = "";

    if (r.mode === "marks") {
      const band = lookupGradeByMarks(scale, r.value);
      if (!band) continue;
      gpa = Number(band.gpa);
      grade = band.grade;
    } else if (r.mode === "grade") {
      const band = lookupGradeByLabel(scale, r.value);
      if (!band) continue;
      gpa = Number(band.gpa);
      grade = band.grade;
    } else if (r.mode === "gpa") {
      const g = Number(r.value);
      const maxGpa = Number(scale?.maxGpa) || 4.0;
      if (!Number.isFinite(g) || g < 0 || g > maxGpa) continue;
      gpa = g;
      const band = lookupGradeByGpa(scale, g);
      grade = band ? band.grade : "";
    }

    if (gpa === null) continue;
    weightedSum += gpa * credits;
    totalCredits += credits;
    results.push({ name: r.name || "Subject", credits, gpa, grade });
  }

  const finalGpa = totalCredits > 0 ? Math.round((weightedSum / totalCredits) * 100) / 100 : null;
  const finalGrade = finalGpa !== null ? lookupGradeByGpa(scale, finalGpa)?.grade || "" : "";
  return { finalGpa, finalGrade, totalCredits, results };
}

let gpaRows = [
  { name: "Subject 1", mode: "marks", value: "", credits: 3 },
  { name: "Subject 2", mode: "grade", value: "", credits: 3 },
];

export async function renderGpaView(container) {
  const data = await loadGradingScales();
  const scales = data.scales || [];
  let selectedScaleId = scales[0]?.id || "";

  const draw = () => {
    const scale = scales.find((s) => s.id === selectedScaleId) || scales[0];
    const grades = (scale?.bands || []).map((b) => b.grade);

    container.innerHTML = `
      <div class="split-grid">
        <section class="card" style="grid-column: 1 / -1;">
          <h2>GPA calculator (marks, grade, or direct GPA)</h2>
          <div class="field" style="max-width: 420px;">
            <label class="field__label" for="gpa-scale">Education system</label>
            <select class="select" id="gpa-scale">
              ${scales.map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === scale.id ? "selected" : ""}>${escapeHtml(s.name)}</option>`).join("")}
            </select>
          </div>
          ${
            scale.verified
              ? `<span class="badge">Verified against official source</span>`
              : `<div class="notice notice--warning" style="margin-bottom: 1rem;"><strong>Unverified:</strong> ${escapeHtml(scale.sourceNote || "Check against the official source before relying on this scale.")}</div>`
          }

          <div id="gpa-rows-wrap"></div>

          <div class="row-actions" style="margin-top: 0.75rem;">
            <button type="button" class="btn" id="gpa-add-row">+ Add subject</button>
            <button type="button" class="btn btn--primary" id="gpa-calc">Calculate final GPA</button>
          </div>
          <div id="gpa-result" style="margin-top: 1rem;"></div>
        </section>

        <section class="card" style="grid-column: 1 / -1;">
          <h2>Scale reference (${escapeHtml(scale.name)})</h2>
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
          <p class="field__hint" style="margin-top: 0.75rem;">Planned additions: ${(data.plannedPlaceholders || []).map((p) => escapeHtml(p.name)).join(", ")}.</p>
        </section>
      </div>
    `;

    const rowsWrap = container.querySelector("#gpa-rows-wrap");
    gpaRows.forEach((row, idx) => {
      const div = document.createElement("div");
      div.className = "gpa-row";
      const valField =
        row.mode === "grade"
          ? `<select class="select" data-val="${idx}" aria-label="Grade">
              <option value="">Select grade</option>
              ${grades.map((g) => `<option value="${escapeHtml(g)}" ${row.value === g ? "selected" : ""}>${escapeHtml(g)}</option>`).join("")}
            </select>`
          : `<input class="input" type="number" step="0.01" min="0" max="${row.mode === "marks" ? 100 : scale.maxGpa}" data-val="${idx}" value="${escapeHtml(row.value)}" placeholder="${row.mode === "marks" ? "e.g. 84" : `0–${scale.maxGpa}`}" aria-label="Value" />`;

      div.innerHTML = `
        <div class="field" style="margin-bottom: 0;">
          <label class="field__label">Subject</label>
          <input class="input" type="text" data-name="${idx}" value="${escapeHtml(row.name)}" placeholder="Subject name" />
        </div>
        <div class="field" style="margin-bottom: 0;">
          <label class="field__label">Input mode</label>
          <select class="select" data-mode="${idx}">
            <option value="marks" ${row.mode === "marks" ? "selected" : ""}>Marks (0–100)</option>
            <option value="grade" ${row.mode === "grade" ? "selected" : ""}>Letter grade</option>
            <option value="gpa" ${row.mode === "gpa" ? "selected" : ""}>Direct GPA</option>
          </select>
        </div>
        <div class="field" style="margin-bottom: 0;">
          <label class="field__label">${row.mode === "marks" ? "Marks" : row.mode === "grade" ? "Grade" : "GPA"}</label>
          ${valField}
        </div>
        <div class="field" style="margin-bottom: 0;">
          <label class="field__label">Credits</label>
          <input class="input" type="number" step="0.5" min="0.5" max="20" data-cred="${idx}" value="${escapeHtml(row.credits)}" />
        </div>
        <button type="button" class="btn btn--danger btn--sm" data-rm="${idx}" ${gpaRows.length <= 1 ? "disabled" : ""}>Remove</button>
      `;

      div.querySelector("[data-name]").addEventListener("input", (e) => {
        gpaRows[idx].name = e.target.value;
      });
      div.querySelector("[data-mode]").addEventListener("change", (e) => {
        gpaRows[idx].mode = e.target.value;
        gpaRows[idx].value = "";
        draw();
      });
      div.querySelector("[data-val]").addEventListener("input", (e) => {
        gpaRows[idx].value = e.target.value;
      });
      div.querySelector("[data-val]").addEventListener("change", (e) => {
        gpaRows[idx].value = e.target.value;
      });
      div.querySelector("[data-cred]").addEventListener("input", (e) => {
        gpaRows[idx].credits = e.target.value;
      });
      div.querySelector("[data-rm]").addEventListener("click", () => {
        gpaRows.splice(idx, 1);
        draw();
      });
      rowsWrap.appendChild(div);
    });

    container.querySelector("#gpa-scale").addEventListener("change", (e) => {
      selectedScaleId = e.target.value;
      draw();
    });

    container.querySelector("#gpa-add-row").addEventListener("click", () => {
      gpaRows.push({ name: `Subject ${gpaRows.length + 1}`, mode: "marks", value: "", credits: 3 });
      draw();
    });

    container.querySelector("#gpa-calc").addEventListener("click", () => {
      const res = calculateWeightedGpa(gpaRows, scale);
      const out = container.querySelector("#gpa-result");
      if (res.finalGpa === null) {
        out.innerHTML = `<div class="notice notice--danger">Enter valid marks, grade, or GPA with credit hours for at least one subject.</div>`;
        return;
      }
      const cbseNote =
        scale.id === "india-cbse-10"
          ? ` · Estimated percentage: <strong>${Math.round(res.finalGpa * 9.5 * 100) / 100}%</strong> (CGPA × 9.5)`
          : "";
      const finalGradeLabel = res.finalGrade ? ` · Grade: <strong>${escapeHtml(res.finalGrade)}</strong>` : "";
      const rowsHtml = res.results
        .map(
          (r) =>
            `<li class="list-clean__item" style="padding: 0.4rem 0.65rem;"><span>${escapeHtml(r.name)} (${r.credits} cr)</span><strong>${r.gpa.toFixed(2)}${r.grade ? ` (${escapeHtml(r.grade)})` : ""}</strong></li>`
        )
        .join("");
      out.innerHTML = `
        <div class="notice notice--success">
          Final GPA: <strong>${res.finalGpa.toFixed(2)} / ${scale.maxGpa.toFixed(2)}</strong>${finalGradeLabel}
          (${res.totalCredits} credit hours across ${res.results.length} subject(s))${cbseNote}
        </div>
        <ul class="list-clean" style="margin-top: 0.65rem;">${rowsHtml}</ul>
      `;
    });
  };

  draw();
}
