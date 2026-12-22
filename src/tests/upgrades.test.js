import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  formatCountdownBreakdown,
  computeStudyStreak,
  filterMarksByTimeframe,
} from "../js/features/dashboard.js";
import { calculateWeightedGpa } from "../js/features/gpa.js";

test("exam countdown breaks days into months, weeks, and days", () => {
  assert.deepEqual(formatCountdownBreakdown(40), {
    past: false,
    months: 1,
    weeks: 1,
    days: 3,
    label: "1 mo · 1 wk · 3 d",
  });
  assert.equal(formatCountdownBreakdown(0).label, "Today");
  assert.equal(formatCountdownBreakdown(5).label, "5 d");
  assert.equal(formatCountdownBreakdown(-2).past, true);
});

test("study streak lights up at 1+ days and resets to 0 when broken", () => {
  const active = [
    { id: "2026-12-20", minutes: 30 },
    { id: "2026-12-21", minutes: 45 },
    { id: "2026-12-22", minutes: 25 },
  ];
  assert.equal(computeStudyStreak(active, "2026-12-22"), 3);

  // Yesterday studied still keeps streak alive until end of today
  const yesterday = [
    { id: "2026-12-20", minutes: 30 },
    { id: "2026-12-21", minutes: 45 },
  ];
  assert.equal(computeStudyStreak(yesterday, "2026-12-22"), 2);

  // Missing yesterday and today resets streak to 0
  const broken = [{ id: "2026-12-19", minutes: 60 }];
  assert.equal(computeStudyStreak(broken, "2026-12-22"), 0);
  assert.equal(computeStudyStreak([], "2026-12-22"), 0);
});

test("marks filter supports week, month, and year timeframes", () => {
  const marks = [
    { testName: "Recent", date: "2026-12-20" },
    { testName: "Last Month", date: "2026-12-01" },
    { testName: "Old Test", date: "2026-04-10" },
  ];
  assert.equal(filterMarksByTimeframe(marks, "week", "2026-12-22").length, 1);
  assert.equal(filterMarksByTimeframe(marks, "month", "2026-12-22").length, 2);
  assert.equal(filterMarksByTimeframe(marks, "year", "2026-12-22").length, 3);
});

test("weighted GPA calculates from mixed marks, letter grade, and direct GPA", () => {
  const raw = fs.readFileSync(new URL("../../data/grading-scales.json", import.meta.url), "utf8");
  const neb = JSON.parse(raw).scales.find((s) => s.id === "nepal-neb-see");

  // 92 marks -> A+ (4.0) * 3 credits = 12.0
  // grade A   -> 3.6 * 3 credits = 10.8
  // direct 3.2 -> 3.2 * 4 credits = 12.8
  // total = 35.6 / 10 = 3.56
  const res = calculateWeightedGpa(
    [
      { name: "DBMS", mode: "marks", value: 92, credits: 3 },
      { name: "AI", mode: "grade", value: "A", credits: 3 },
      { name: "Math", mode: "gpa", value: 3.2, credits: 4 },
    ],
    neb
  );
  assert.equal(res.totalCredits, 10);
  assert.equal(res.finalGpa, 3.56);
});
