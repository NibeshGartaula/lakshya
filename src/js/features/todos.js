/**
 * To-Do & Roadmap Planner:
 * - Supports multiple merged sources (roadmap, calendar, custom) in todoSources & todoItems
 * - Three-dot menu with Import JSON, Export JSON, and exact AI prompt box + Copy button
 * - Never overwrites existing plans on import; asks before replacing a duplicate (same name + startDate)
 * - Missed tasks section for yesterday's undone tasks with move-to-today and dismiss-for-today
 * - Daily completion history uses originalDate for past days so moving tasks never rewrites history
 */

import { generateId, getStorage } from "../core/storage.js";
import { createDatePairElement, formatAdDate, getTodayIso } from "../core/dates.js";
import { escapeHtml } from "../core/ui.js";

export const TODO_APP_ID = "lakshya-todo";
export const TODO_SCHEMA_VERSION = 1;
export const CUSTOM_SOURCE_ID = "custom";
const MISSED_DISMISSED_KEY = "lakshya-todo-missed-dismissed";
const VALID_KINDS = new Set(["roadmap", "calendar", "custom"]);

export const TODO_PROMPT_MESSAGE =
  "Got a roadmap from your AI? You can turn it into a plan here. Copy the prompt below, paste it into your AI together with your roadmap, then import the JSON file it gives you.";

export const TODO_AI_PROMPT =
  'I will give you a learning roadmap. Turn it into a JSON file for the Lakshya app. Output only valid JSON, with no explanation. Use this shape: an object with app set to "lakshya-todo", schemaVersion 1, a source object with name, kind ("roadmap") and startDate (YYYY-MM-DD), and an items array. Each item has date (YYYY-MM-DD), title (short, one action), note (one short line) and minutes (30 to 40). Cover exactly 3 months, starting on the start date I give you, with at least one item on every single day, including weekends and holidays. If the roadmap is longer than 3 months, make one file per 3 months and tell me when to ask for the next one. Keep each day to 30 to 40 minutes of work. My start date is: [WRITE START DATE HERE]. My roadmap is below.';

let selectedDateIso = null;
let openMissedOnNextRender = false;
let editingTodoId = null;

export function requestOpenMissedSection() {
  openMissedOnNextRender = true;
}

export function isValidIsoDate(str) {
  if (typeof str !== "string") return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === mo && dt.getUTCDate() === d;
}

export function addDaysIso(isoDate, deltaDays) {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function getYesterdayIso(todayIso = getTodayIso()) {
  return addDaysIso(todayIso, -1);
}

function isMissedPromptDismissedToday(todayIso = getTodayIso()) {
  try {
    return localStorage.getItem(MISSED_DISMISSED_KEY) === todayIso;
  } catch {
    return false;
  }
}

function dismissMissedPromptToday(todayIso = getTodayIso()) {
  try {
    localStorage.setItem(MISSED_DISMISSED_KEY, todayIso);
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Validate a parsed To-Do JSON payload before touching storage.
 * Supports:
 *  - Single-source roadmap import: { app: "lakshya-todo", schemaVersion: 1, source: {...}, items: [...] }
 *  - Multi-source export format:   { app: "lakshya-todo", schemaVersion: 1, sources: [...], items: [...] }
 */
export function validateTodoImportPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, error: "This file is not a valid Lakshya To-Do JSON object." };
  }
  if (payload.app !== TODO_APP_ID) {
    return { valid: false, error: 'Invalid file: "app" must be "lakshya-todo".' };
  }
  if (payload.schemaVersion !== TODO_SCHEMA_VERSION) {
    return { valid: false, error: `Unsupported schemaVersion. Expected ${TODO_SCHEMA_VERSION}.` };
  }
  if (!Array.isArray(payload.items)) {
    return { valid: false, error: 'Invalid file: "items" must be an array.' };
  }

  const isMulti = Array.isArray(payload.sources);
  if (isMulti) {
    for (let i = 0; i < payload.sources.length; i += 1) {
      const src = payload.sources[i];
      if (!src || typeof src !== "object" || Array.isArray(src)) {
        return { valid: false, error: `Source at index ${i} is invalid.` };
      }
      if (!String(src.name || "").trim()) {
        return { valid: false, error: `Source at index ${i} is missing a name.` };
      }
      if (!VALID_KINDS.has(src.kind)) {
        return { valid: false, error: `Source "${src.name}" has an invalid kind.` };
      }
      if (!isValidIsoDate(src.startDate)) {
        return { valid: false, error: `Source "${src.name}" has an invalid startDate (expected YYYY-MM-DD).` };
      }
    }
  } else {
    const src = payload.source;
    if (!src || typeof src !== "object" || Array.isArray(src)) {
      return { valid: false, error: 'Invalid file: missing "source" object.' };
    }
    if (!String(src.name || "").trim()) {
      return { valid: false, error: 'Invalid file: "source.name" is required.' };
    }
    if (!VALID_KINDS.has(src.kind)) {
      return { valid: false, error: 'Invalid file: "source.kind" must be "roadmap", "calendar", or "custom".' };
    }
    if (!isValidIsoDate(src.startDate)) {
      return { valid: false, error: 'Invalid file: "source.startDate" must be YYYY-MM-DD.' };
    }
  }

  for (let i = 0; i < payload.items.length; i += 1) {
    const item = payload.items[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { valid: false, error: `Item at index ${i} is invalid.` };
    }
    if (!isValidIsoDate(item.date)) {
      return { valid: false, error: `Item #${i + 1} has an invalid date (expected YYYY-MM-DD).` };
    }
    if (item.originalDate !== undefined && !isValidIsoDate(item.originalDate)) {
      return { valid: false, error: `Item #${i + 1} has an invalid originalDate (expected YYYY-MM-DD).` };
    }
    if (!String(item.title || "").trim()) {
      return { valid: false, error: `Item #${i + 1} is missing a title.` };
    }
    if (item.note !== undefined && typeof item.note !== "string") {
      return { valid: false, error: `Item #${i + 1} has an invalid note (expected string).` };
    }
    const mins = Number(item.minutes);
    if (!Number.isFinite(mins) || mins < 0) {
      return { valid: false, error: `Item #${i + 1} has invalid minutes.` };
    }
    if (item.done !== undefined && typeof item.done !== "boolean") {
      return { valid: false, error: `Item #${i + 1} has invalid done state (expected boolean).` };
    }
  }

  return { valid: true, mode: isMulti ? "multi" : "single" };
}

export function findMatchingSource(existingSources, candidateSource) {
  const targetName = String(candidateSource?.name || "").trim().toLowerCase();
  const targetStart = String(candidateSource?.startDate || "").trim();
  return (existingSources || []).find(
    (s) =>
      String(s.name || "").trim().toLowerCase() === targetName &&
      String(s.startDate || "").trim() === targetStart
  ) || null;
}

async function deleteSourceAndItems(sourceId, storage) {
  const allItems = await storage.getAll("todoItems");
  for (const item of allItems) {
    if (item.sourceId === sourceId) {
      await storage.delete("todoItems", item.id);
    }
  }
  await storage.delete("todoSources", sourceId);
}

/**
 * List all existing task tags (imported sources + Custom if any custom tasks exist)
 * with their current task counts.
 */
export function listExistingTodoTags(sources, allItems) {
  const counts = new Map();
  for (const item of allItems || []) {
    const key = item.sourceId || CUSTOM_SOURCE_ID;
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const tags = (sources || []).map((s) => ({
    id: s.id,
    name: s.name,
    count: counts.get(s.id) || 0,
    isCustom: false,
  }));

  const customCount = counts.get(CUSTOM_SOURCE_ID) || 0;
  if (customCount > 0) {
    tags.push({
      id: CUSTOM_SOURCE_ID,
      name: "Custom",
      count: customCount,
      isCustom: true,
    });
  }

  return tags;
}

/**
 * Delete all tasks belonging to the selected tag IDs (and their todoSources records,
 * excluding "custom"). Leaves all unchecked tags and their tasks untouched.
 */
export async function deleteTodoTags(sourceIds, storage = getStorage()) {
  const targetSet = new Set((sourceIds || []).filter(Boolean));
  if (targetSet.size === 0) return { deletedItems: 0, deletedSources: 0 };

  const allItems = await storage.getAll("todoItems");
  let deletedItems = 0;
  for (const item of allItems) {
    const key = item.sourceId || CUSTOM_SOURCE_ID;
    if (targetSet.has(key)) {
      await storage.delete("todoItems", item.id);
      deletedItems += 1;
    }
  }

  let deletedSources = 0;
  for (const sourceId of targetSet) {
    if (sourceId !== CUSTOM_SOURCE_ID) {
      await storage.delete("todoSources", sourceId);
      deletedSources += 1;
    }
  }

  return { deletedItems, deletedSources };
}

/**
 * Import a validated To-Do JSON payload (never replaces unrelated sources or custom tasks).
 * Always ignores any IDs present in the file and generates fresh app IDs.
 */
export async function importTodoPayload(
  payload,
  { storage = getStorage(), replaceExisting = false, now = new Date() } = {}
) {
  const check = validateTodoImportPayload(payload);
  if (!check.valid) {
    return { ok: false, error: check.error };
  }

  const existingSources = await storage.getAll("todoSources");
  const nowIso = now.toISOString();

  if (check.mode === "single") {
    const srcInput = payload.source;
    const match = findMatchingSource(existingSources, srcInput);
    if (match && !replaceExisting) {
      return {
        ok: false,
        duplicate: true,
        existingSource: match,
        message: `A plan named "${match.name}" starting ${match.startDate} already exists.`,
      };
    }

    if (match && replaceExisting) {
      await deleteSourceAndItems(match.id, storage);
    }

    const newSource = {
      id: generateId("src"),
      name: String(srcInput.name).trim(),
      kind: srcInput.kind,
      startDate: srcInput.startDate.trim(),
      importedAt: nowIso,
    };
    await storage.put("todoSources", newSource);

    let addedItems = 0;
    for (const raw of payload.items) {
      const date = raw.date.trim();
      const origDate = raw.originalDate ? raw.originalDate.trim() : date;
      const done = Boolean(raw.done);
      await storage.put("todoItems", {
        id: generateId("todo"),
        sourceId: newSource.id,
        date,
        originalDate: origDate,
        title: String(raw.title).trim(),
        note: typeof raw.note === "string" ? raw.note.trim() : "",
        minutes: Math.round(Number(raw.minutes) || 0),
        done,
        completedAt: done ? (typeof raw.completedAt === "string" ? raw.completedAt : nowIso) : null,
        movedFrom: typeof raw.movedFrom === "string" ? raw.movedFrom : null,
      });
      addedItems += 1;
    }

    return {
      ok: true,
      replaced: Boolean(match && replaceExisting),
      addedSources: 1,
      addedItems,
      source: newSource,
    };
  }

  // Multi-source export format: detect any duplicates first
  const duplicates = payload.sources
    .map((s) => findMatchingSource(existingSources, s))
    .filter(Boolean);

  if (duplicates.length > 0 && !replaceExisting) {
    return {
      ok: false,
      duplicate: true,
      existingSource: duplicates[0],
      duplicates,
      message: `${duplicates.length} plan(s) already exist with the same name and start date.`,
    };
  }

  // Map old file sourceId (or name+startDate) to newly created app sourceId
  const fileIdToNewId = new Map();
  let addedSources = 0;
  for (const srcInput of payload.sources) {
    const match = findMatchingSource(existingSources, srcInput);
    if (match && replaceExisting) {
      await deleteSourceAndItems(match.id, storage);
    }
    const newSource = {
      id: generateId("src"),
      name: String(srcInput.name).trim(),
      kind: srcInput.kind,
      startDate: srcInput.startDate.trim(),
      importedAt: nowIso,
    };
    await storage.put("todoSources", newSource);
    if (srcInput.id) fileIdToNewId.set(srcInput.id, newSource.id);
    fileIdToNewId.set(`${newSource.name.toLowerCase()}::${newSource.startDate}`, newSource.id);
    addedSources += 1;
  }

  let addedItems = 0;
  for (const raw of payload.items) {
    const date = raw.date.trim();
    const origDate = raw.originalDate ? raw.originalDate.trim() : date;
    const done = Boolean(raw.done);
    let mappedSourceId = CUSTOM_SOURCE_ID;
    if (raw.sourceId && raw.sourceId !== CUSTOM_SOURCE_ID) {
      if (fileIdToNewId.has(raw.sourceId)) {
        mappedSourceId = fileIdToNewId.get(raw.sourceId);
      } else if (raw.sourceName && raw.sourceStartDate) {
        const key = `${String(raw.sourceName).trim().toLowerCase()}::${String(raw.sourceStartDate).trim()}`;
        mappedSourceId = fileIdToNewId.get(key) || CUSTOM_SOURCE_ID;
      }
    }
    await storage.put("todoItems", {
      id: generateId("todo"),
      sourceId: mappedSourceId,
      date,
      originalDate: origDate,
      title: String(raw.title).trim(),
      note: typeof raw.note === "string" ? raw.note.trim() : "",
      minutes: Math.round(Number(raw.minutes) || 0),
      done,
      completedAt: done ? (typeof raw.completedAt === "string" ? raw.completedAt : nowIso) : null,
      movedFrom: typeof raw.movedFrom === "string" ? raw.movedFrom : null,
    });
    addedItems += 1;
  }

  return { ok: true, replaced: duplicates.length > 0 && replaceExisting, addedSources, addedItems };
}

export async function importTodosFromJson(rawJsonText, options = {}) {
  let parsed;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    return { ok: false, error: "Could not read this file. It is not valid JSON." };
  }
  return importTodoPayload(parsed, options);
}

export async function createTodoExportPayload(storage = getStorage(), now = new Date()) {
  const [sources, items] = await Promise.all([
    storage.getAll("todoSources"),
    storage.getAll("todoItems"),
  ]);
  const sourceById = new Map(sources.map((s) => [s.id, s]));
  return {
    app: TODO_APP_ID,
    schemaVersion: TODO_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    sources: sources.map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      startDate: s.startDate,
      importedAt: s.importedAt,
    })),
    items: items.map((it) => {
      const src = sourceById.get(it.sourceId);
      return {
        sourceId: it.sourceId,
        ...(src ? { sourceName: src.name, sourceStartDate: src.startDate } : {}),
        date: it.date,
        originalDate: it.originalDate || it.date,
        title: it.title,
        note: it.note || "",
        minutes: Number(it.minutes) || 0,
        done: Boolean(it.done),
        completedAt: it.completedAt || null,
        movedFrom: it.movedFrom || null,
      };
    }),
  };
}

export async function exportTodosToFile(storage = getStorage(), now = new Date()) {
  const payload = await createTodoExportPayload(storage, now);
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const dateStamp = getTodayIso(now);

  const link = document.createElement("a");
  link.href = url;
  link.download = `lakshya-todos-${dateStamp}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);

  return payload;
}

export async function addCustomTodo(
  { date, title, note = "", minutes = 30 },
  storage = getStorage()
) {
  const cleanTitle = String(title || "").trim();
  if (!cleanTitle) throw new Error("Please enter a task title.");
  const targetDate = isValidIsoDate(date) ? date.trim() : getTodayIso();
  const record = {
    id: generateId("todo"),
    sourceId: CUSTOM_SOURCE_ID,
    date: targetDate,
    originalDate: targetDate,
    title: cleanTitle,
    note: String(note || "").trim(),
    minutes: Math.max(0, Math.round(Number(minutes) || 0)),
    done: false,
    completedAt: null,
    movedFrom: null,
  };
  await storage.put("todoItems", record);
  return record;
}

export async function toggleTodoDone(id, done, storage = getStorage(), now = new Date()) {
  const existing = await storage.get("todoItems", id);
  if (!existing) throw new Error("Task not found.");
  const updated = {
    ...existing,
    done: Boolean(done),
    completedAt: done ? now.toISOString() : null,
  };
  await storage.put("todoItems", updated);
  return updated;
}

export async function updateTodoItem(id, patch, storage = getStorage()) {
  const existing = await storage.get("todoItems", id);
  if (!existing) throw new Error("Task not found.");
  const nextTitle = patch.title !== undefined ? String(patch.title).trim() : existing.title;
  if (!nextTitle) throw new Error("Task title cannot be empty.");
  const nextDate = patch.date !== undefined && isValidIsoDate(patch.date) ? patch.date : existing.date;
  const updated = {
    ...existing,
    title: nextTitle,
    note: patch.note !== undefined ? String(patch.note).trim() : existing.note,
    minutes: patch.minutes !== undefined ? Math.max(0, Math.round(Number(patch.minutes) || 0)) : existing.minutes,
    date: nextDate,
    originalDate: existing.originalDate || existing.date, // Never alter originalDate
  };
  await storage.put("todoItems", updated);
  return updated;
}

export async function deleteTodoItem(id, storage = getStorage()) {
  await storage.delete("todoItems", id);
}

/**
 * Return undone tasks planned for a specific past date (e.g. yesterday).
 */
export function getMissedTasksForDate(items, targetDateIso) {
  return (items || []).filter((it) => !it.done && it.date === targetDateIso);
}

/**
 * Move ONLY the specified undone tasks with date < todayIso to todayIso.
 * Sets movedFrom to the previous date and preserves originalDate untouched.
 */
export async function moveMissedTasksToToday(
  taskIds,
  todayIso = getTodayIso(),
  storage = getStorage()
) {
  const idSet = new Set(taskIds || []);
  const moved = [];
  for (const id of idSet) {
    const item = await storage.get("todoItems", id);
    if (!item || item.done || item.date >= todayIso) continue;
    const updated = {
      ...item,
      movedFrom: item.date,
      date: todayIso,
      originalDate: item.originalDate || item.date,
    };
    await storage.put("todoItems", updated);
    moved.push(updated);
  }
  return moved;
}

/**
 * Compute completion stats for a given date.
 * For past days (useOriginalDate: true), uses originalDate and excludes tasks moved
 * away (`movedFrom` set and `date !== dateIso`) from counting as done on that past day,
 * so moving and later completing a missed task never rewrites yesterday's history.
 */
export function computeDayCompletion(items, dateIso, { useOriginalDate = false } = {}) {
  const dayItems = (items || []).filter((it) =>
    useOriginalDate ? (it.originalDate || it.date) === dateIso : it.date === dateIso
  );
  const total = dayItems.length;
  const done = dayItems.filter((it) => {
    if (!it.done) return false;
    if (useOriginalDate && it.movedFrom && it.date !== dateIso) return false;
    return true;
  }).length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return { done, total, pct };
}

/**
 * Compute daily completion series for the last `days` days ending on todayIso.
 * Uses originalDate for past days, date for today.
 */
export function computeRecentCompletionSeries(items, todayIso = getTodayIso(), days = 14) {
  const series = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const dateIso = addDaysIso(todayIso, -i);
    const isPast = dateIso < todayIso;
    const stats = computeDayCompletion(items, dateIso, { useOriginalDate: isPast });
    series.push({ dateIso, ...stats });
  }
  return series;
}

export async function renderTodosView(container, ctx = {}) {
  const storage = getStorage();
  const todayIso = getTodayIso();
  const yesterdayIso = getYesterdayIso(todayIso);

  if (!selectedDateIso || !isValidIsoDate(selectedDateIso)) {
    selectedDateIso = todayIso;
  }

  const [sources, allItems] = await Promise.all([
    storage.getAll("todoSources"),
    storage.getAll("todoItems"),
  ]);
  const settings = ctx.settings || {};
  const sourceMap = new Map(sources.map((s) => [s.id, s]));

  const yesterdayMissed = getMissedTasksForDate(allItems, yesterdayIso);
  const forceOpenMissed = openMissedOnNextRender;
  openMissedOnNextRender = false;
  const showMissedSection =
    yesterdayMissed.length > 0 && (forceOpenMissed || !isMissedPromptDismissedToday(todayIso));

  const dayItems = allItems
    .filter((it) => it.date === selectedDateIso)
    .sort((a, b) => Number(a.done) - Number(b.done) || String(a.title).localeCompare(String(b.title)));
  const dayDone = dayItems.filter((it) => it.done).length;
  const dayMinutes = dayItems.reduce((acc, it) => acc + (Number(it.minutes) || 0), 0);

  const getSourceLabel = (sourceId) => {
    if (!sourceId || sourceId === CUSTOM_SOURCE_ID) return "Custom";
    return sourceMap.get(sourceId)?.name || "Imported plan";
  };

  const existingTags = listExistingTodoTags(sources, allItems);

  container.innerHTML = `
    <div class="card" style="margin-bottom: 1rem;">
      <div class="todo-header-bar" style="margin-bottom: 0;">
        <div class="todo-date-nav">
          <button type="button" class="btn btn--sm" id="todo-prev-day" aria-label="Previous day">←</button>
          <input type="date" class="input todo-date-input" id="todo-date-picker" value="${escapeHtml(selectedDateIso)}" aria-label="Selected date" />
          <button type="button" class="btn btn--sm" id="todo-next-day" aria-label="Next day">→</button>
          ${
            selectedDateIso !== todayIso
              ? `<button type="button" class="btn btn--sm btn--primary" id="todo-today-btn">Today</button>`
              : `<span class="badge">Today</span>`
          }
        </div>

        <div class="todo-menu-wrap">
          <button type="button" class="btn btn--sm todo-menu-trigger" id="todo-menu-btn" aria-haspopup="true" aria-expanded="false" aria-label="To-Do options">⋮</button>
          <div class="todo-menu-dropdown" id="todo-menu-dropdown" hidden>
            <div class="todo-menu-actions">
              <button type="button" class="btn btn--primary btn--sm" id="todo-import-btn">Import JSON</button>
              <input type="file" id="todo-import-input" accept="application/json,.json" class="sr-only" />
              <button type="button" class="btn btn--sm" id="todo-export-btn">Export JSON</button>
            </div>
            <div class="todo-menu-divider"></div>
            <div class="todo-prompt-box">
              <p class="todo-prompt-msg">${escapeHtml(TODO_PROMPT_MESSAGE)}</p>
              <textarea class="todo-prompt-textarea" id="todo-prompt-text" readonly aria-label="AI roadmap conversion prompt">${escapeHtml(TODO_AI_PROMPT)}</textarea>
              <div class="row-actions" style="justify-content: flex-end;">
                <button type="button" class="btn btn--sm" id="todo-copy-prompt-btn">Copy</button>
              </div>
            </div>
            <div class="todo-menu-divider"></div>
            <div class="todo-remove-box">
              <p class="todo-remove-title">Remove existing tasks</p>
              ${
                existingTags.length === 0
                  ? `<p class="todo-prompt-msg">No tasks to remove yet.</p>`
                  : `
                    <div class="todo-remove-list">
                      ${existingTags
                        .map(
                          (tag) => `
                        <label class="todo-remove-option">
                          <input type="checkbox" class="todo-remove-check" data-remove-tag="${escapeHtml(tag.id)}" />
                          <span class="todo-remove-label">
                            <span class="todo-source-label ${tag.isCustom ? "todo-source-label--custom" : ""}">${escapeHtml(tag.name)}</span>
                            <span class="field__hint">${tag.count} task${tag.count === 1 ? "" : "s"}</span>
                          </span>
                        </label>`
                        )
                        .join("")}
                    </div>
                    <div class="row-actions" style="justify-content: flex-end;">
                      <button type="button" class="btn btn--danger btn--sm" id="todo-remove-tags-btn" disabled>Remove selected</button>
                    </div>`
              }
            </div>
          </div>
        </div>
      </div>
      <div id="todo-feedback" style="margin-top: 0.75rem;"></div>
    </div>

    <section class="card" style="margin-bottom: 1rem;">
      <h2 class="widget__title" style="margin-bottom: 0.75rem;">Add custom task</h2>
      <form id="todo-add-form">
        <div class="row-actions" style="align-items: flex-end;">
          <div class="field" style="flex: 2 1 200px; margin-bottom: 0;">
            <label class="field__label" for="todo-new-title">Task</label>
            <input class="input" id="todo-new-title" name="title" type="text" placeholder="e.g. Go to friend's home for 1 hour" required />
          </div>
          <div class="field" style="flex: 1 1 140px; margin-bottom: 0;">
            <label class="field__label" for="todo-new-date">Date</label>
            <input class="input" id="todo-new-date" name="date" type="date" value="${escapeHtml(selectedDateIso)}" required />
          </div>
          <div class="field" style="flex: 0 1 95px; margin-bottom: 0;">
            <label class="field__label" for="todo-new-minutes">Minutes</label>
            <input class="input" id="todo-new-minutes" name="minutes" type="number" min="0" max="600" value="30" />
          </div>
        </div>
        <div class="row-actions" style="margin-top: 0.5rem; align-items: flex-end;">
          <div class="field" style="flex: 1 1 220px; margin-bottom: 0;">
            <label class="field__label" for="todo-new-note">Note (optional)</label>
            <input class="input" id="todo-new-note" name="note" type="text" placeholder="Short detail" />
          </div>
          <button type="submit" class="btn btn--primary">Add task</button>
        </div>
      </form>
    </section>

    ${
      showMissedSection
        ? `
      <section class="card todo-missed-card" id="todo-missed-section">
        <div class="widget__head" style="margin-bottom: 0.5rem;">
          <h2 class="widget__title">Missed yesterday (${yesterdayMissed.length})</h2>
        </div>
        <p class="card__meta" style="margin-bottom: 0.75rem;">Tick the tasks you want to bring into today. Unticked tasks stay on yesterday.</p>
        <ul class="todo-checklist" style="margin-bottom: 0.75rem;">
          ${yesterdayMissed
            .map(
              (item) => `
            <li class="todo-item">
              <div class="todo-item__main">
                <input type="checkbox" class="todo-item__check" data-missed-check="${escapeHtml(item.id)}" checked />
                <div class="todo-item__content">
                  <span class="todo-item__title">${escapeHtml(item.title)}</span>
                  ${item.note ? `<span class="todo-item__note">${escapeHtml(item.note)}</span>` : ""}
                  <div class="todo-item__meta">
                    <span class="todo-source-label ${item.sourceId === CUSTOM_SOURCE_ID ? "todo-source-label--custom" : ""}">${escapeHtml(getSourceLabel(item.sourceId))}</span>
                    <span class="field__hint">${Number(item.minutes) || 0} min</span>
                  </div>
                </div>
              </div>
            </li>`
            )
            .join("")}
        </ul>
        <div class="row-actions">
          <button type="button" class="btn btn--primary btn--sm" id="todo-move-missed-btn">Move ticked tasks to today</button>
          <button type="button" class="btn btn--sm" id="todo-dismiss-missed-btn">No thanks</button>
        </div>
      </section>`
        : ""
    }

    <section class="card">
      <div class="widget__head" style="margin-bottom: 0.75rem;">
        <div>
          <h2 class="widget__title" id="todo-day-heading"></h2>
          <p class="card__meta">${dayItems.length ? `${dayDone}/${dayItems.length} done · ${dayMinutes} min planned` : "No tasks planned for this day"}</p>
        </div>
      </div>
      ${
        !dayItems.length
          ? `<div class="empty-state">Nothing planned for ${escapeHtml(formatAdDate(selectedDateIso) || selectedDateIso)}. Add a custom task above or import a JSON roadmap from the ⋮ menu.</div>`
          : `<ul class="todo-checklist" id="todo-day-list">
              ${dayItems
                .map((item) => {
                  const isEditing = editingTodoId === item.id;
                  if (isEditing) {
                    return `
                    <li class="todo-item">
                      <form class="todo-edit-form" data-edit-form="${escapeHtml(item.id)}" style="width: 100%;">
                        <div class="row-actions" style="align-items: flex-end;">
                          <div class="field" style="flex: 2 1 180px; margin-bottom: 0;">
                            <label class="field__label">Title</label>
                            <input class="input" name="title" type="text" value="${escapeHtml(item.title)}" required />
                          </div>
                          <div class="field" style="flex: 1 1 130px; margin-bottom: 0;">
                            <label class="field__label">Date</label>
                            <input class="input" name="date" type="date" value="${escapeHtml(item.date)}" required />
                          </div>
                          <div class="field" style="flex: 0 1 85px; margin-bottom: 0;">
                            <label class="field__label">Min</label>
                            <input class="input" name="minutes" type="number" min="0" max="600" value="${Number(item.minutes) || 0}" />
                          </div>
                        </div>
                        <div class="row-actions" style="margin-top: 0.5rem; justify-content: space-between; align-items: flex-end;">
                          <div class="field" style="flex: 1 1 200px; margin-bottom: 0;">
                            <label class="field__label">Note</label>
                            <input class="input" name="note" type="text" value="${escapeHtml(item.note || "")}" />
                          </div>
                          <div class="row-actions">
                            <button type="submit" class="btn btn--primary btn--sm">Save</button>
                            <button type="button" class="btn btn--sm" data-cancel-edit>Cancel</button>
                          </div>
                        </div>
                      </form>
                    </li>`;
                  }
                  return `
                  <li class="todo-item ${item.done ? "todo-item--done" : ""}">
                    <div class="todo-item__main">
                      <input type="checkbox" class="todo-item__check" data-toggle="${escapeHtml(item.id)}" ${item.done ? "checked" : ""} aria-label="Mark ${escapeHtml(item.title)} done" />
                      <div class="todo-item__content">
                        <span class="todo-item__title">${escapeHtml(item.title)}</span>
                        ${item.note ? `<span class="todo-item__note">${escapeHtml(item.note)}</span>` : ""}
                        <div class="todo-item__meta">
                          <span class="todo-source-label ${item.sourceId === CUSTOM_SOURCE_ID ? "todo-source-label--custom" : ""}">${escapeHtml(getSourceLabel(item.sourceId))}</span>
                          <span class="field__hint">${Number(item.minutes) || 0} min</span>
                          ${item.movedFrom ? `<span class="field__hint">Moved from ${escapeHtml(item.movedFrom)}</span>` : ""}
                        </div>
                      </div>
                    </div>
                    <div class="todo-item__actions">
                      <button type="button" class="btn btn--sm" data-edit="${escapeHtml(item.id)}">Edit</button>
                      <button type="button" class="btn btn--danger btn--sm" data-del="${escapeHtml(item.id)}">Delete</button>
                    </div>
                  </li>`;
                })
                .join("")}
            </ul>`
      }
    </section>
  `;

  // Populate day heading with optional Nepali BS date pair
  const dayHeading = container.querySelector("#todo-day-heading");
  if (dayHeading) {
    dayHeading.appendChild(createDatePairElement(selectedDateIso, Boolean(settings.showNepaliDate)));
  }

  const feedbackEl = container.querySelector("#todo-feedback");
  const showFeedback = (html) => {
    if (feedbackEl) feedbackEl.innerHTML = html;
  };

  // Date navigation
  container.querySelector("#todo-prev-day").addEventListener("click", () => {
    selectedDateIso = addDaysIso(selectedDateIso, -1);
    editingTodoId = null;
    renderTodosView(container, ctx);
  });
  container.querySelector("#todo-next-day").addEventListener("click", () => {
    selectedDateIso = addDaysIso(selectedDateIso, 1);
    editingTodoId = null;
    renderTodosView(container, ctx);
  });
  container.querySelector("#todo-date-picker").addEventListener("change", (e) => {
    if (isValidIsoDate(e.target.value)) {
      selectedDateIso = e.target.value;
      editingTodoId = null;
      renderTodosView(container, ctx);
    }
  });
  const todayBtn = container.querySelector("#todo-today-btn");
  if (todayBtn) {
    todayBtn.addEventListener("click", () => {
      selectedDateIso = todayIso;
      editingTodoId = null;
      renderTodosView(container, ctx);
    });
  }

  // Three-dot menu open/close
  const menuBtn = container.querySelector("#todo-menu-btn");
  const menuDropdown = container.querySelector("#todo-menu-dropdown");
  const closeMenu = () => {
    menuDropdown.hidden = true;
    menuBtn.setAttribute("aria-expanded", "false");
  };
  menuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const isHidden = menuDropdown.hidden;
    menuDropdown.hidden = !isHidden;
    menuBtn.setAttribute("aria-expanded", isHidden ? "true" : "false");
  });
  menuDropdown.addEventListener("click", (e) => e.stopPropagation());
  const onDocClick = () => {
    if (!menuDropdown.isConnected) {
      document.removeEventListener("click", onDocClick);
      return;
    }
    if (!menuDropdown.hidden) closeMenu();
  };
  document.addEventListener("click", onDocClick);

  // Copy prompt button
  const copyBtn = container.querySelector("#todo-copy-prompt-btn");
  copyBtn.addEventListener("click", async () => {
    const promptEl = container.querySelector("#todo-prompt-text");
    try {
      await navigator.clipboard.writeText(TODO_AI_PROMPT);
    } catch {
      promptEl.select();
      document.execCommand?.("copy");
    }
    copyBtn.textContent = "Copied";
    setTimeout(() => {
      if (copyBtn.isConnected) copyBtn.textContent = "Copy";
    }, 1800);
  });

  // Remove existing tasks by tag
  const removeChecks = [...container.querySelectorAll("[data-remove-tag]")];
  const removeBtn = container.querySelector("#todo-remove-tags-btn");
  if (removeBtn && removeChecks.length > 0) {
    const syncRemoveBtn = () => {
      const checkedCount = removeChecks.filter((cb) => cb.checked).length;
      removeBtn.disabled = checkedCount === 0;
    };
    removeChecks.forEach((cb) => cb.addEventListener("change", syncRemoveBtn));
    removeBtn.addEventListener("click", async () => {
      const selectedIds = removeChecks.filter((cb) => cb.checked).map((cb) => cb.dataset.removeTag);
      if (selectedIds.length === 0) return;

      const selectedTags = existingTags.filter((t) => selectedIds.includes(t.id));
      const totalTasks = selectedTags.reduce((sum, t) => sum + t.count, 0);
      const tagNames = selectedTags.map((t) => t.name).join(", ");
      const confirmed = confirm(
        `Delete ${totalTasks} task${totalTasks === 1 ? "" : "s"} from: ${tagNames}?\n\nUnchecked tags will remain in the app.`
      );
      if (!confirmed) return;

      closeMenu();
      await deleteTodoTags(selectedIds, storage);
      editingTodoId = null;
      await renderTodosView(container, ctx);
      const freshFeedback = container.querySelector("#todo-feedback");
      if (freshFeedback) {
        freshFeedback.innerHTML = `<div class="notice notice--success">Removed ${totalTasks} task${totalTasks === 1 ? "" : "s"} from ${escapeHtml(tagNames)}.</div>`;
      }
    });
  }

  // Import JSON
  const importInput = container.querySelector("#todo-import-input");
  container.querySelector("#todo-import-btn").addEventListener("click", () => {
    importInput.click();
  });
  importInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    closeMenu();
    const text = await file.text();
    let res = await importTodosFromJson(text, { storage });
    if (!res.ok && res.duplicate) {
      const confirmed = confirm(
        `${res.message}\n\nReplace only that plan? Your other plans and custom tasks will stay safe.`
      );
      if (!confirmed) {
        e.target.value = "";
        return;
      }
      res = await importTodosFromJson(text, { storage, replaceExisting: true });
    }
    e.target.value = "";
    if (!res.ok) {
      showFeedback(`<div class="notice notice--danger">${escapeHtml(res.error)}</div>`);
      return;
    }
    renderTodosView(container, ctx);
  });

  // Export JSON
  container.querySelector("#todo-export-btn").addEventListener("click", async () => {
    closeMenu();
    try {
      await exportTodosToFile(storage);
      showFeedback(`<div class="notice notice--success">Exported To-Do plan as JSON.</div>`);
    } catch (err) {
      showFeedback(`<div class="notice notice--danger">Could not export: ${escapeHtml(err.message)}</div>`);
    }
  });

  // Add custom task form
  container.querySelector("#todo-add-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    try {
      const added = await addCustomTodo(
        {
          title: f.title.value,
          date: f.date.value,
          minutes: f.minutes.value,
          note: f.note.value,
        },
        storage
      );
      selectedDateIso = added.date;
      renderTodosView(container, ctx);
    } catch (err) {
      showFeedback(`<div class="notice notice--danger">${escapeHtml(err.message)}</div>`);
    }
  });

  // Missed section actions
  const moveBtn = container.querySelector("#todo-move-missed-btn");
  if (moveBtn) {
    moveBtn.addEventListener("click", async () => {
      const tickedIds = [...container.querySelectorAll("[data-missed-check]:checked")].map(
        (el) => el.dataset.missedCheck
      );
      if (tickedIds.length > 0) {
        await moveMissedTasksToToday(tickedIds, todayIso, storage);
      }
      dismissMissedPromptToday(todayIso);
      selectedDateIso = todayIso;
      renderTodosView(container, ctx);
    });
  }
  const dismissBtn = container.querySelector("#todo-dismiss-missed-btn");
  if (dismissBtn) {
    dismissBtn.addEventListener("click", () => {
      dismissMissedPromptToday(todayIso);
      renderTodosView(container, ctx);
    });
  }

  // Toggle done
  container.querySelectorAll("[data-toggle]").forEach((cb) => {
    cb.addEventListener("change", async (e) => {
      await toggleTodoDone(e.target.dataset.toggle, e.target.checked, storage);
      renderTodosView(container, ctx);
    });
  });

  // Edit / Cancel / Save
  container.querySelectorAll("[data-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      editingTodoId = btn.dataset.edit;
      renderTodosView(container, ctx);
    });
  });
  const cancelEditBtn = container.querySelector("[data-cancel-edit]");
  if (cancelEditBtn) {
    cancelEditBtn.addEventListener("click", () => {
      editingTodoId = null;
      renderTodosView(container, ctx);
    });
  }
  container.querySelectorAll("[data-edit-form]").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = form.dataset.editForm;
      try {
        await updateTodoItem(
          id,
          {
            title: form.title.value,
            date: form.date.value,
            minutes: form.minutes.value,
            note: form.note.value,
          },
          storage
        );
        editingTodoId = null;
        renderTodosView(container, ctx);
      } catch (err) {
        showFeedback(`<div class="notice notice--danger">${escapeHtml(err.message)}</div>`);
      }
    });
  });

  // Delete
  container.querySelectorAll("[data-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await deleteTodoItem(btn.dataset.del, storage);
      renderTodosView(container, ctx);
    });
  });

  if (forceOpenMissed) {
    const missedEl = container.querySelector("#todo-missed-section");
    missedEl?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}
