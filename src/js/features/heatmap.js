/**
 * Study heatmap (last 120 days).
 * Color is based on total active app-open time per day (shared with Home streak card).
 */

import { getStorage } from "../core/storage.js";
import { createDatePairElement, getTodayIso } from "../core/dates.js";
import { getDayActiveMinutes } from "../core/app-time-tracker.js";

/**
 * Pure intensity level helper matching exact thresholds:
 * - 0 min -> level 0 (white / empty)
 * - 1..29 min -> level 1 (lightest green — single shade for anything under 30 min)
 * - 30..59 min -> level 2 (light green)
 * - 60..119 min -> level 3 (medium green)
 * - 120..179 min -> level 4 (dark green)
 * - 180+ min -> level 5 (darkest green)
 */
export function getHeatmapLevel(minutes) {
  const m = Number(minutes) || 0;
  if (m <= 0) return 0;
  if (m < 30) return 1;
  if (m < 60) return 2;
  if (m < 120) return 3;
  if (m < 180) return 4;
  return 5;
}

export function formatActiveDuration(minutes) {
  const m = Math.max(0, Math.floor(Number(minutes) || 0));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
}

export async function renderHeatmapView(container, { settings }) {
  const storage = getStorage();
  const rows = await storage.getAll("studyMinutesByDay");
  const dayMap = new Map(rows.map((r) => [r.id, getDayActiveMinutes(r)]));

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
      <p class="card__meta">Colored by total time the app was actively open and visible each day. Tap any square to see exact time.</p>

      <div id="heat-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(22px, 1fr)); gap: 5px; margin: 1rem 0;"></div>

      <div class="row-actions" style="justify-content: space-between; align-items: center;">
        <div class="row-actions" style="gap: 6px; font-size: 0.75rem; color: var(--color-text-muted);">
          <span>Less</span>
          ${[0, 1, 2, 3, 4, 5]
            .map(
              (lvl) =>
                `<span aria-hidden="true" style="width: 14px; height: 14px; border-radius: 3px; border: 1px solid var(--color-border); background: var(--heat-${lvl}); display: inline-block;"></span>`
            )
            .join("")}
          <span>More (3h+)</span>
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
    btn.title = `${d.iso}: ${formatActiveDuration(d.minutes)}`;
    btn.setAttribute("aria-label", `${d.iso}, ${formatActiveDuration(d.minutes)} active`);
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
      mins.innerHTML = `<strong>${formatActiveDuration(d.minutes)}</strong>`;
      selected.appendChild(mins);
    });
    grid.appendChild(btn);
  }
}
