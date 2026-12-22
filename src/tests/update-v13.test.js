import test from "node:test";
import assert from "node:assert/strict";
import { getDayActiveMinutes } from "../js/core/app-time-tracker.js";
import {
  EXTRA_SUBJECT_ID,
  OVERALL_VIEW_ID,
  SUBJECT_TREE_COUNT,
  ensureSubjectTreeAssignments,
  getForestSessionsForView,
  getGrowthStage,
} from "../js/core/forest-svg.js";
import { buildFocusRevisionReminders } from "../js/features/dashboard.js";
import { ONE_MONTH_MS, TWO_DAYS_MS, shouldAutoRefresh } from "../js/core/refresh.js";

test("getDayActiveMinutes combines activeSeconds with legacy minutes", () => {
  assert.equal(getDayActiveMinutes(null), 0);
  assert.equal(getDayActiveMinutes({ minutes: 0, activeSeconds: 0 }), 0);
  assert.equal(getDayActiveMinutes({ minutes: 0, activeSeconds: 20 }), 1);
  assert.equal(getDayActiveMinutes({ minutes: 5, activeSeconds: 120 }), 5);
  assert.equal(getDayActiveMinutes({ minutes: 10, activeSeconds: 1800 }), 30);
});

test("ensureSubjectTreeAssignments gives 15 distinct stable tree types", () => {
  const subjects = Array.from({ length: 16 }, (_, i) => ({ id: `sub_${i}`, name: `Subject ${i}` }));
  const first = ensureSubjectTreeAssignments(subjects, {});
  assert.equal(first.changed, true);

  const first15Types = subjects.slice(0, SUBJECT_TREE_COUNT).map((s) => first.treeMap[s.id]);
  assert.equal(new Set(first15Types).size, SUBJECT_TREE_COUNT);

  // Re-running keeps every existing assignment identical
  const second = ensureSubjectTreeAssignments(subjects, first.treeMap);
  assert.equal(second.changed, false);
  assert.deepEqual(second.treeMap, first.treeMap);
});

test("getGrowthStage progresses from weed to full-grown tree", () => {
  assert.equal(getGrowthStage(30, 1500), "weed");
  assert.equal(getGrowthStage(180, 1500), "sprout");
  assert.equal(getGrowthStage(420, 1500), "stem");
  assert.equal(getGrowthStage(600, 1500), "shrub");
  assert.equal(getGrowthStage(1200, 1500), "sapling");
  assert.equal(getGrowthStage(1500, 1500), "tree");
});

test("getForestSessionsForView isolates subjects and respects showExtraInOverall", () => {
  const sessions = [
    { id: "1", subjectId: "sub_ai", stage: "tree" },
    { id: "2", subjectId: "sub_py", stage: "shrub" },
    { id: "3", subjectId: EXTRA_SUBJECT_ID, stage: "tree" },
  ];
  assert.equal(
    getForestSessionsForView(sessions, { view: "sub_ai" }).length,
    1
  );
  assert.equal(
    getForestSessionsForView(sessions, { view: EXTRA_SUBJECT_ID }).length,
    1
  );
  assert.equal(
    getForestSessionsForView(sessions, { view: OVERALL_VIEW_ID, showExtraInOverall: false }).length,
    2
  );
  assert.equal(
    getForestSessionsForView(sessions, { view: OVERALL_VIEW_ID, showExtraInOverall: true }).length,
    3
  );
});

test("buildFocusRevisionReminders generates subject-level reminders from focus sessions", () => {
  const subjects = [{ id: "sub_ai", name: "AI" }];
  const sessions = [
    { id: "f1", subjectId: "sub_ai", dateIso: "2026-12-15", minutes: 25 },
  ];
  const reminders = buildFocusRevisionReminders(sessions, subjects, "2026-12-22");
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].text, "You studied AI 1 week ago (25 min). Time to revise.");
});

test("shouldAutoRefresh enforces hidden 2-day default, monthly, and off modes", () => {
  const now = 1_700_000_000_000;
  assert.equal(shouldAutoRefresh("default", now - TWO_DAYS_MS + 1000, now), false);
  assert.equal(shouldAutoRefresh("default", now - TWO_DAYS_MS, now), true);
  assert.equal(shouldAutoRefresh("month", now - TWO_DAYS_MS, now), false);
  assert.equal(shouldAutoRefresh("month", now - ONE_MONTH_MS, now), true);
  assert.equal(shouldAutoRefresh("off", now - ONE_MONTH_MS * 3, now), false);
});
