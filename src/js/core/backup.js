/**
 * Local JSON Backup & Restore layer.
 * Exports all IndexedDB stores to one file, validates before restoring,
 * and tracks gentle reminders to back up every few weeks.
 */

import { STORE_NAMES, getSettings, getStorage, saveSettings } from "./storage.js";

export const BACKUP_APP_ID = "lakshya";
export const BACKUP_SCHEMA_VERSION = 1;

export async function createBackupPayload(storage = getStorage(), now = new Date()) {
  const data = await storage.exportAll();
  return {
    app: BACKUP_APP_ID,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    data,
  };
}

/**
 * Validate a parsed JSON backup object before restoring.
 * Returns { valid: true } or { valid: false, error: "..." }.
 */
export function validateBackupPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, error: "This file is not a valid Lakshya backup." };
  }
  if (payload.app !== BACKUP_APP_ID) {
    return { valid: false, error: "This backup file is not from Lakshya." };
  }
  if (
    !Number.isInteger(payload.schemaVersion) ||
    payload.schemaVersion < 1 ||
    payload.schemaVersion > BACKUP_SCHEMA_VERSION
  ) {
    return { valid: false, error: "This backup file uses an unsupported version." };
  }
  if (!payload.data || typeof payload.data !== "object" || Array.isArray(payload.data)) {
    return { valid: false, error: "This backup file is missing student data." };
  }
  for (const key of STORE_NAMES) {
    if (payload.data[key] !== undefined && !Array.isArray(payload.data[key])) {
      return { valid: false, error: `Backup section "${key}" is corrupted.` };
    }
  }
  return { valid: true };
}

export async function exportBackupToFile(storage = getStorage()) {
  const payload = await createBackupPayload(storage);
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const dateStamp = payload.exportedAt.slice(0, 10);

  const link = document.createElement("a");
  link.href = url;
  link.download = `lakshya-backup-${dateStamp}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);

  await saveSettings({ lastBackupAt: payload.exportedAt }, storage);
  return payload;
}

export async function importBackupFromJson(rawJsonText, storage = getStorage()) {
  let parsed;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    return { ok: false, error: "Could not read this file. It is not valid JSON." };
  }

  const check = validateBackupPayload(parsed);
  if (!check.valid) {
    return { ok: false, error: check.error };
  }

  await storage.replaceAll(parsed.data);
  await saveSettings({ lastBackupAt: parsed.exportedAt || new Date().toISOString() }, storage);
  return { ok: true, exportedAt: parsed.exportedAt };
}

/**
 * Returns true if the student has never backed up or their last backup is older than `reminderDays`.
 */
export function shouldRemindBackup(settings, now = new Date()) {
  const days = Number(settings?.backupReminderDays) || 21;
  if (!settings?.lastBackupAt) return true;
  const lastMs = Date.parse(settings.lastBackupAt);
  if (Number.isNaN(lastMs)) return true;
  const diffDays = (now.getTime() - lastMs) / 86_400_000;
  return diffDays >= days;
}

export async function getBackupStatus(storage = getStorage(), now = new Date()) {
  const settings = await getSettings(storage);
  return {
    lastBackupAt: settings.lastBackupAt,
    needsReminder: shouldRemindBackup(settings, now),
    reminderDays: settings.backupReminderDays,
  };
}
