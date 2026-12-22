/**
 * Single shared Subjects registry (plus separate Back Subjects list).
 * Every feature reads from this list so students never enter a subject twice.
 * Back subjects are stored separately so they never appear in timetable or attendance.
 */

import { generateId, getStorage } from "./storage.js";

function normalizeText(value) {
  return String(value ?? "").trim();
}

export async function listSubjects(storage = getStorage()) {
  const rows = await storage.getAll("subjects");
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

export async function addSubject({ name, code = "" }, storage = getStorage()) {
  const cleanName = normalizeText(name);
  if (!cleanName) {
    throw new Error("Please enter a subject name.");
  }
  const cleanCode = normalizeText(code);
  const record = {
    id: generateId("subj"),
    name: cleanName,
    code: cleanCode,
    isBack: false,
    createdAt: new Date().toISOString(),
  };
  await storage.put("subjects", record);
  return record;
}

export async function updateSubject(id, patch, storage = getStorage()) {
  const existing = await storage.get("subjects", id);
  if (!existing) throw new Error("Subject not found.");
  const nextName = patch.name !== undefined ? normalizeText(patch.name) : existing.name;
  if (!nextName) throw new Error("Subject name cannot be empty.");
  const updated = {
    ...existing,
    name: nextName,
    code: patch.code !== undefined ? normalizeText(patch.code) : existing.code,
    isBack: false,
  };
  await storage.put("subjects", updated);
  return updated;
}

export async function deleteSubject(id, storage = getStorage()) {
  await storage.delete("subjects", id);
}

/* ---------------- Back Exams (kept strictly separate) ---------------- */

export async function listBackSubjects({ includeCleared = true } = {}, storage = getStorage()) {
  const rows = await storage.getAll("backSubjects");
  const filtered = includeCleared ? rows : rows.filter((r) => !r.cleared);
  return filtered.sort((a, b) => Number(Boolean(a.cleared)) - Number(Boolean(b.cleared)) || a.name.localeCompare(b.name));
}

export async function addBackSubject(
  { name, code = "", semester = "", examDate = "", examWindowStart = "", examWindowEnd = "" },
  storage = getStorage()
) {
  const cleanName = normalizeText(name);
  if (!cleanName) {
    throw new Error("Please enter a back subject name.");
  }
  const record = {
    id: generateId("back"),
    name: cleanName,
    code: normalizeText(code),
    semester: normalizeText(semester),
    examDate: normalizeText(examDate),
    examWindowStart: normalizeText(examWindowStart),
    examWindowEnd: normalizeText(examWindowEnd),
    isBack: true,
    cleared: false,
    clearedAt: null,
    createdAt: new Date().toISOString(),
  };
  await storage.put("backSubjects", record);
  return record;
}

export async function updateBackSubject(id, patch, storage = getStorage()) {
  const existing = await storage.get("backSubjects", id);
  if (!existing) throw new Error("Back subject not found.");
  const nextName = patch.name !== undefined ? normalizeText(patch.name) : existing.name;
  if (!nextName) throw new Error("Back subject name cannot be empty.");
  const updated = {
    ...existing,
    ...patch,
    name: nextName,
    code: patch.code !== undefined ? normalizeText(patch.code) : existing.code,
    semester: patch.semester !== undefined ? normalizeText(patch.semester) : existing.semester,
    isBack: true,
  };
  await storage.put("backSubjects", updated);
  return updated;
}

export async function markBackSubjectCleared(id, cleared = true, storage = getStorage()) {
  return updateBackSubject(
    id,
    {
      cleared: Boolean(cleared),
      clearedAt: cleared ? new Date().toISOString() : null,
    },
    storage
  );
}

export async function deleteBackSubject(id, storage = getStorage()) {
  await storage.delete("backSubjects", id);
}

/**
 * Combined picker ONLY for features that explicitly allow back subjects (e.g. Pomodoro timer).
 * Never use this for timetable or attendance.
 */
export async function listSubjectsForStudy(includeBack = false, storage = getStorage()) {
  const normal = await listSubjects(storage);
  if (!includeBack) return normal;
  const backs = await listBackSubjects({ includeCleared: false }, storage);
  return [...normal, ...backs];
}
