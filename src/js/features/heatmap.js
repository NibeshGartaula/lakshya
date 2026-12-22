/**
 * Study heatmap (Section 7.3).
 * GitHub-style calendar grid separate from the forest.
 * Shows legend and exact minutes when a day is tapped.
 */

import { getStorage } from "../core/storage.js";
import { createDatePairElement, getTodayIso } from "../core/dates.js";

/**
 * Pure intensity level helper matching Section 7.3 thresholds:
 * - 0 min -> level 0 (white)
 * - ~5 min (1..19) -> level 1 (light green)
 * - 20-30 min (20..49) -> level 2 (darker green)
 * - ~1 hour (50..119) -> level 3 (darker again)
 * - 2-3+ hours (120+) -> level 4 (darkest green)
 */
export function getHeatmapLevel(minutes) {
  const m = Number(minutes) || 0;
  if (m <= 0) return 0;
  if (m < 20) return 1;
  if (m < 50) return 2;
  if (m < 120) return 3;
  return 4;
}

export async function renderHeatmapView(container, { settings }) {
  const storage = getStorage();
  const rows = await storage.getAll("studyMinutesByDay");
  const dayMap = new Map(rows.map((r) => [r.id, r.minutes || 0]));

  const todayIso = getTodayIso();
  const today = new Date(`${todayIso}T00:00:00Z`);
  const days = [];
  for (let i = 119; i >= 0; i -= 1) {
    const dt = new Date(today);
    dt.setUTCDate(dt.getUTCDate() - i);
    const iso = dt.toISOString().slice(0, 10);
    days.push({ iso, minutes: dayMap.get(iso) || 0 });
  }

  container.innerHTML = `
    <section class="card">
      <h2>Study heatmap (last 120 days)</h2>
      <p class="card__meta">Tap any square to see the date and exact minutes studied.</p>

      <div id="heat-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(22px, 1fr)); gap: 5px; margin: 1rem 0;"></div>

      <div class="row-actions" style="justify-content: space-between; align-items: center;">
        <div class="row-actions" style="gap: 6px; font-size: 0.75rem; color: var(--color-text-muted);">
          <span>Less</span>
          ${[0, 1, 2, 3, 4]
            .map(
              (lvl) =>
                `<span aria-hidden="true" style="width: 14px; height: 14px; border-radius: 3px; border: 1px solid var(--color-border); background: var(--heat-${lvl}); display: inline-block;"></span>`
            )
            .join("")}
          <span>More (2h+)</span>
        </div>
        <div id="heat-selected" class="notice" style="padding: 0.4rem 0.75rem;">Tap a day</div>
      </div>
    </section>
  `;

  const grid = container.querySelector("#heat-grid");
  const selected = container.querySelector("#heat-selected");

  for (const d of days) {
    const lvl = getHeatmapLevel(d.minutes);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.title = `${d.iso}: ${d.minutes} min`;
    btn.setAttribute("aria-label", `${d.iso}, ${d.minutes} minutes studied`);
    btn.style.cssText = `
      aspect-ratio: 1;
      min-width: 22px;
      min-height: 22px;
      border-radius: 4px;
      border: 1px solid var(--color-border);
      background: var(--heat-${lvl});
      cursor: pointer;
      padding: 0;
    `;
    btn.addEventListener("click", () => {
      selected.innerHTML = "";
      selected.appendChild(createDatePairElement(d.iso, settings.showNepaliDate));
      const mins = document.createElement("span");
      mins.style.marginLeft = "0.5rem";
      mins.innerHTML = `<strong>${d.minutes} min</strong>`;
      selected.appendChild(mins);
    });
    grid.appendChild(btn);
  }
}
