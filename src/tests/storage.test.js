import test from "node:test";
import assert from "node:assert/strict";
import {
  createMemoryAdapter,
  getSettings,
  saveSettings,
  STORE_NAMES,
} from "../js/core/storage.js";

test("storage adapter saves, reads, updates, and deletes records", async () => {
  const store = createMemoryAdapter();
  await store.put("notes", { id: "n1", title: "Formula sheet", body: "F = ma" });
  const fetched = await store.get("notes", "n1");
  assert.equal(fetched.title, "Formula sheet");

  const all = await store.getAll("notes");
  assert.equal(all.length, 1);

  await store.delete("notes", "n1");
  assert.equal(await store.get("notes", "n1"), undefined);
});

test("settings merge defaults without losing existing keys", async () => {
  const store = createMemoryAdapter();
  const initial = await getSettings(store);
  assert.equal(initial.showNepaliDate, false);
  assert.equal(initial.studyWindowStart, "18:00");

  await saveSettings({ showNepaliDate: true }, store);
  const updated = await getSettings(store);
  assert.equal(updated.showNepaliDate, true);
  assert.equal(updated.studyWindowStart, "18:00");
  assert.equal(updated.studyWindowEnd, "22:00");
});

test("exportAll returns every defined store", async () => {
  const store = createMemoryAdapter();
  const snapshot = await store.exportAll();
  for (const name of STORE_NAMES) {
    assert.ok(Array.isArray(snapshot[name]));
  }
});
