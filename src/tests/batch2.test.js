import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryAdapter } from "../js/core/storage.js";
import { addSubject } from "../js/core/subjects.js";
import {
  addAssignment,
  toggleAssignmentDone,
  summarizeCompletedAssignments,
} from "../js/features/assignments.js";
import {
  parseSyllabusText,
  advanceTopicRevision,
  FIRST_REVISION_DAYS,
  SECOND_REVISION_DAYS,
} from "../js/features/syllabus.js";
import { computeTimerRemaining } from "../js/features/focus.js";
import { getHeatmapLevel } from "../js/features/heatmap.js";

test("completed assignments summary counts total and per subject", async () => {
  const store = createMemoryAdapter();
  const s1 = await addSubject({ name: "DBMS" }, store);
  const s2 = await addSubject({ name: "AI" }, store);

  const a1 = await addAssignment({ subjectId: s1.id, title: "ER Lab", deadline: "2026-12-25" }, store);
  const a2 = await addAssignment({ subjectId: s1.id, title: "SQL Queries", deadline: "2026-12-28" }, store);
  const a3 = await addAssignment({ subjectId: s2.id, title: "BFS Notes", deadline: "2026-12-30" }, store);
  await addAssignment({ subjectId: s2.id, title: "Pending task", deadline: "2027-01-05" }, store);

  await toggleAssignmentDone(a1.id, true, store);
  await toggleAssignmentDone(a2.id, true, store);
  await toggleAssignmentDone(a3.id, true, store);

  const all = await store.getAll("assignments");
  const summary = summarizeCompletedAssignments(all, [s1, s2]);
  assert.equal(summary.total, 3);
  const dbmsCount = summary.countsBySubject.find((c) => c.subjectName === "DBMS")?.count;
  const aiCount = summary.countsBySubject.find((c) => c.subjectName === "AI")?.count;
  assert.equal(dbmsCount, 2);
  assert.equal(aiCount, 1);
});

test("syllabus parser handles normal text, no commas, and strange characters", () => {
  const normal = parseSyllabusText("Unit 1: Intro\nData, Information, DBMS\nUnit 2: Model\nKeys, Entities");
  assert.equal(normal.length, 2);
  assert.equal(normal[0].topics.length, 3);
  assert.equal(normal[1].topics.length, 2);

  const noCommas = parseSyllabusText("Single unit without any commas @#$% & symbols");
  assert.equal(noCommas.length, 1);
  assert.equal(noCommas[0].topics.length, 1);
  assert.ok(noCommas[0].topics[0].name.includes("@#$%"));

  assert.deepEqual(parseSyllabusText("   "), []);
});

test("spaced revision schedules 6 days first, then 30 days on next tick", () => {
  const topic = { id: "t1", name: "Normalization", done: false, revisionCount: 0 };
  const first = advanceTopicRevision(topic, "2026-12-22");
  assert.equal(first.done, true);
  assert.equal(FIRST_REVISION_DAYS, 6);
  assert.equal(first.nextRevisionDate, "2026-12-28");

  const second = advanceTopicRevision(first, "2026-12-28");
  assert.equal(second.revisionCount, 1);
  assert.equal(SECOND_REVISION_DAYS, 30);
  assert.equal(second.nextRevisionDate, "2027-01-27");
});

test("focus timer computes elapsed time from saved startedAt timestamp", () => {
  const startedAtMs = 1_000_000;
  const state = { running: true, startedAtMs, durationSec: 1500 }; // 25 min

  // Simulate screen off for 10 minutes (600,000 ms)
  const mid = computeTimerRemaining(state, startedAtMs + 600_000);
  assert.equal(mid.elapsedSec, 600);
  assert.equal(mid.remainingSec, 900);
  assert.equal(mid.finished, false);

  // Simulate screen off past end (30 min)
  const done = computeTimerRemaining(state, startedAtMs + 1_800_000);
  assert.equal(done.remainingSec, 0);
  assert.equal(done.finished, true);
});

test("study heatmap levels match 6-level app-open time thresholds", () => {
  assert.equal(getHeatmapLevel(0), 0);
  assert.equal(getHeatmapLevel(2), 1);
  assert.equal(getHeatmapLevel(29), 1);
  assert.equal(getHeatmapLevel(30), 2);
  assert.equal(getHeatmapLevel(59), 2);
  assert.equal(getHeatmapLevel(60), 3);
  assert.equal(getHeatmapLevel(119), 3);
  assert.equal(getHeatmapLevel(120), 4);
  assert.equal(getHeatmapLevel(179), 4);
  assert.equal(getHeatmapLevel(180), 5);
});
