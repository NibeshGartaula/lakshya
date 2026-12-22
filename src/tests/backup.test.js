import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryAdapter } from "../js/core/storage.js";
import { addSubject, addBackSubject, listSubjects, listBackSubjects } from "../js/core/subjects.js";
import {
  createBackupPayload,
  validateBackupPayload,
  importBackupFromJson,
  shouldRemindBackup,
} from "../js/core/backup.js";

test("backup export, wipe, and import restores subjects and back subjects", async () => {
  const store = createMemoryAdapter();
  await addSubject({ name: "Software Engineering", code: "IT 239" }, store);
  await addBackSubject({ name: "Discrete Math", code: "MTH 201", semester: "2nd" }, store);

  const payload = await createBackupPayload(store);
  assert.equal(validateBackupPayload(payload).valid, true);
  const json = JSON.stringify(payload);

  // Wipe device data
  await store.clear("subjects");
  await store.clear("backSubjects");
  assert.equal((await listSubjects(store)).length, 0);
  assert.equal((await listBackSubjects({}, store)).length, 0);

  // Restore from JSON
  const res = await importBackupFromJson(json, store);
  assert.equal(res.ok, true);
  assert.equal((await listSubjects(store)).length, 1);
  assert.equal((await listBackSubjects({}, store)).length, 1);
});

test("corrupted or wrong-app backup files are rejected safely", async () => {
  const store = createMemoryAdapter();
  assert.equal((await importBackupFromJson("{broken json", store)).ok, false);
  assert.equal(
    validateBackupPayload({ app: "other-app", schemaVersion: 1, data: {} }).valid,
    false
  );
  assert.equal(
    validateBackupPayload({ app: "lakshya", schemaVersion: 99, data: {} }).valid,
    false
  );
  assert.equal(
    validateBackupPayload({ app: "lakshya", schemaVersion: 1, data: { subjects: "nope" } }).valid,
    false
  );
});

test("shouldRemindBackup triggers when never backed up or older than threshold", () => {
  const now = new Date("2026-12-22T00:00:00Z");
  assert.equal(shouldRemindBackup({ lastBackupAt: null, backupReminderDays: 21 }, now), true);
  assert.equal(
    shouldRemindBackup({ lastBackupAt: "2026-12-15T00:00:00Z", backupReminderDays: 21 }, now),
    false
  );
  assert.equal(
    shouldRemindBackup({ lastBackupAt: "2026-11-20T00:00:00Z", backupReminderDays: 21 }, now),
    true
  );
});
