import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryAdapter, saveSettings } from "../js/core/storage.js";
import { addSubject, addBackSubject } from "../js/core/subjects.js";
import {
  calculateAttendanceStats,
  setAttendanceRecord,
  getAttendanceSummary,
} from "../js/features/attendance.js";
import { addTimetableEntry, getTodayPeriods } from "../js/features/timetable.js";

test("80% attendance math: hand-worked examples", () => {
  // 0 present, 0 absent -> no data yet
  const empty = calculateAttendanceStats(0, 0);
  assert.equal(empty.percentage, null);
  assert.equal(empty.behind, false);

  // 8 present, 2 absent = 8/10 = 80.0% -> on target, can miss 0
  const exact = calculateAttendanceStats(8, 2);
  assert.equal(exact.percentage, 80);
  assert.equal(exact.behind, false);
  assert.equal(exact.needToAttend, 0);
  assert.equal(exact.canMiss, 0);

  // 16 present, 2 absent = 16/18 = 88.9% -> can miss 2 (16/20 = 80%)
  const ahead = calculateAttendanceStats(16, 2);
  assert.equal(ahead.percentage, 88.9);
  assert.equal(ahead.behind, false);
  assert.equal(ahead.canMiss, 2);

  // 6 present, 4 absent = 6/10 = 60.0% -> need 10 more ((6+10)/(10+10) = 16/20 = 80%)
  const behind = calculateAttendanceStats(6, 4);
  assert.equal(behind.percentage, 60);
  assert.equal(behind.behind, true);
  assert.equal(behind.needToAttend, 10);
  assert.equal(behind.canMiss, 0);

  // 7 present, 2 absent = 7/9 = 77.8% -> need 1 more (8/10 = 80%)
  const close = calculateAttendanceStats(7, 2);
  assert.equal(close.percentage, 77.8);
  assert.equal(close.behind, true);
  assert.equal(close.needToAttend, 1);
});

test("holidays are excluded from attendance in both daily and subject modes", async () => {
  const store = createMemoryAdapter();
  await saveSettings({ attendanceMode: "daily" }, store);
  await setAttendanceRecord({ mode: "daily", dateIso: "2026-12-01", status: "present" }, store);
  await setAttendanceRecord({ mode: "daily", dateIso: "2026-12-02", status: "present" }, store);
  await setAttendanceRecord({ mode: "daily", dateIso: "2026-12-03", status: "holiday" }, store);

  const summary = await getAttendanceSummary(store);
  assert.equal(summary.overall.total, 2);
  assert.equal(summary.overall.percentage, 100);
  assert.equal(summary.holidaysCount, 1);
});

test("back subjects never appear in attendance or today's timetable", async () => {
  const store = createMemoryAdapter();
  const normal = await addSubject({ name: "AI", code: "IT 244" }, store);
  const back = await addBackSubject({ name: "Old C", code: "IT 101", semester: "1st" }, store);

  // Attendance
  await saveSettings({ attendanceMode: "subject" }, store);
  await setAttendanceRecord(
    { mode: "subject", subjectId: back.id, dateIso: "2026-12-01", status: "absent" },
    store
  );
  await setAttendanceRecord(
    { mode: "subject", subjectId: normal.id, dateIso: "2026-12-01", status: "present" },
    store
  );
  const att = await getAttendanceSummary(store);
  assert.equal(att.bySubject.length, 1);
  assert.equal(att.bySubject[0].subject.id, normal.id);
  assert.equal(att.overall.percentage, 100);

  // Timetable (Tuesday = 2)
  await addTimetableEntry({ dayOfWeek: 2, subjectId: normal.id, startTime: "07:00" }, store);
  await addTimetableEntry({ dayOfWeek: 2, subjectId: back.id, startTime: "08:00" }, store);
  const tuesday = new Date(2026, 11, 22); // Dec 22, 2026 is Tuesday
  const periods = await getTodayPeriods(tuesday, store);
  assert.equal(periods.length, 1);
  assert.equal(periods[0].subject.id, normal.id);
});
