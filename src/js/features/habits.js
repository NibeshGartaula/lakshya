/**
 * Simple daily habit tracker (Section 7.11).
 */

import { generateId, getStorage } from "../core/storage.js";
import { getTodayIso } from "../core/dates.js";
import { escapeHtml } from "../core/ui.js";

function computeHabitStreak(datesDone, todayIso = getTodayIso()) {
  const set = new Set(datesDone || []);
  let streak = 0;
  const cursor = new Date(`${todayIso}T00:00:00Z`);
  while (set.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

export async function renderHabitsView(container) {
  const storage = getStorage();
  const habits = await storage.getAll("habits");
  const todayIso = getTodayIso();

  container.innerHTML = `
    <div class="split-grid">
      <section class="card">
        <h2>Add a daily habit</h2>
        <p class="card__meta">Simple daily ticks such as sleeping on time, studying, or revising.</p>
        <form id="hab-form">
          <div class="field">
            <label class="field__label" for="hab-name">Habit name</label>
            <input class="input" id="hab-name" name="name" type="text" required placeholder="e.g. Sleep before 11 pm" />
          </div>
          <button type="submit" class="btn btn--primary">Add habit</button>
        </form>
      </section>

      <section class="card">
        <h2>Today (${escapeHtml(todayIso)})</h2>
        <div id="hab-list"></div>
      </section>
    </div>
  `;

  const listWrap = container.querySelector("#hab-list");
  if (!habits.length) {
    listWrap.innerHTML = `<div class="empty-state">No habits yet. Add one on the left to build your streak.</div>`;
  } else {
    const ul = document.createElement("ul");
    ul.className = "list-clean";
    for (const h of habits) {
      const doneToday = (h.datesDone || []).includes(todayIso);
      const streak = computeHabitStreak(h.datesDone, todayIso);
      const li = document.createElement("li");
      li.className = "list-clean__item";
      li.innerHTML = `
        <div>
          <strong>${escapeHtml(h.name)}</strong>
          <div class="field__hint">Streak: ${streak} day(s)</div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn--sm ${doneToday ? "btn--primary" : ""}" data-toggle="${escapeHtml(h.id)}">${doneToday ? "Done today ✓" : "Tick today"}</button>
          <button type="button" class="btn btn--danger btn--sm" data-del="${escapeHtml(h.id)}">Delete</button>
        </div>
      `;
      li.querySelector("[data-toggle]").addEventListener("click", async () => {
        const set = new Set(h.datesDone || []);
        if (doneToday) set.delete(todayIso);
        else set.add(todayIso);
        await storage.put("habits", { ...h, datesDone: [...set] });
        renderHabitsView(container);
      });
      li.querySelector("[data-del]").addEventListener("click", async () => {
        await storage.delete("habits", h.id);
        renderHabitsView(container);
      });
      ul.appendChild(li);
    }
    listWrap.appendChild(ul);
  }

  container.querySelector("#hab-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = e.currentTarget.name.value.trim();
    if (!name) return;
    await storage.put("habits", {
      id: generateId("hab"),
      name,
      datesDone: [],
    });
    renderHabitsView(container);
  });
}
