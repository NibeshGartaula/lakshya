import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryAdapter } from "../js/core/storage.js";
import {
  addSubject,
  updateSubject,
  deleteSubject,
  listSubjects,
  addBackSubject,
  markBackSubjectCleared,
  listBackSubjects,
  listSubjectsForStudy,
} from "../js/core/subjects.js";

test("subjects CRUD works and enforces non-empty name", async () => {
  const store = createMemoryAdapter();
  await assert.rejects(() => addSubject({ name: "   " }, store));

  const s = await addSubject({ name: "DBMS", code: "IT 238" }, store);
  assert.equal(s.isBack, false);

  await updateSubject(s.id, { name: "Database Systems" }, store);
  const list = await listSubjects(store);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, "Database Systems");
  assert.equal(list[0].code, "IT 238");

  await deleteSubject(s.id, store);
  assert.equal((await listSubjects(store)).length, 0);
});

test("back subjects stay strictly separate from normal subjects", async () => {
  const store = createMemoryAdapter();
  await addSubject({ name: "Artificial Intelligence", code: "IT 244" }, store);
  const back = await addBackSubject(
    { name: "C Programming", code: "IT 232", semester: "1st" },
    store
  );

  // Normal list must NEVER contain back subjects
  const normal = await listSubjects(store);
  assert.equal(normal.length, 1);
  assert.equal(normal[0].name, "Artificial Intelligence");

  // Combined study picker includes uncleared back subjects when requested
  const studyAll = await listSubjectsForStudy(true, store);
  assert.equal(studyAll.length, 2);

  // Clearing a back subject hides it from active study picker but keeps it in history
  await markBackSubjectCleared(back.id, true, store);
  const studyAfterClear = await listSubjectsForStudy(true, store);
  assert.equal(studyAfterClear.length, 1);
  const allBacks = await listBackSubjects({ includeCleared: true }, store);
  assert.equal(allBacks.length, 1);
  assert.equal(allBacks[0].cleared, true);
});
