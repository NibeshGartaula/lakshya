/**
 * Dashboard shell showing all Section 7.1 summary cards.
 * Every card opens its full feature page when tapped.
 */

import { getStorage } from "../core/storage.js";
import { listSubjects } from "../core/subjects.js";
import { getTodayIso, formatAdDate, formatBsDate } from "../core/dates.js";
import { getBackupStatus } from "../core/backup.js";
import { getTodayPeriods } from "./timetable.js";
import { getAttendanceSummary } from "./attendance.js";
import { escapeHtml, formatPercent } from "../core/ui.js";

function computeStreak(studyRows, todayIso = getTodayIso()) {
  const days = new Set(studyRows.filter((r) => (r.minutes || 0) > 0).map((r) => r.id));
  if (!days.size) return 0;
  let streak = 0;
  const cursor = new Date(`${todayIso}T00:00:00Z`);
  while (true) {
    const iso = cursor.toISOString().slice(0, 10);
    if (days.has(iso)) {
      streak += 1;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export async function renderDashboardView(container, { settings, navigate }) {
  const storage = getStorage();
  const [
    subjects,
    todayPeriods,
    attendance,
    assignments,
    syllabusRows,
    exams,
    focusSessions,
    studyRows,
    backupStatus,
  ] = await Promise.all([
    listSubjects(storage),
    getTodayPeriods(new Date(), storage),
    getAttendanceSummary(storage),
    storage.getAll("assignments"),
    storage.getAll("syllabus"),
    storage.getAll("exams"),
    storage.getAll("focusSessions"),
    storage.getAll("studyMinutesByDay"),
    getBackupStatus(storage),
  ]);

  const completedAssignments = assignments
    .filter((a) => a.done)
    .sort((a, b) => String(b.completedAt || "").localeCompare(String(a.completedAt || "")));
  const pendingAssignments = assignments
    .filter((a) => !a.done)
    .sort((a, b) => String(a.deadline || "9999").localeCompare(String(b.deadline || "9999")));
  const nearestAssignment = pendingAssignments[0] || null;

  const totalTopics = syllabusRows.reduce((acc, u) => acc + (u.topics?.length || 0), 0);
  const doneTopics = syllabusRows.reduce(
    (acc, u) => acc + (u.topics?.filter((t) => t.done).length || 0),
    0
  );
  const syllabusPct = totalTopics ? (doneTopics / totalTopics) * 100 : null;

  const todayIso = getTodayIso();
  const dueForRevision = syllabusRows.reduce((acc, u) => {
    const count = (u.topics || []).filter((t) => t.done && t.nextRevisionDate && t.nextRevisionDate <= todayIso).length;
    return acc + count;
  }, 0);

  const nextExam = exams
    .filter((e) => e.date || e.windowStart)
    .sort((a, b) => String(a.date || a.windowStart).localeCompare(String(b.date || b.windowStart)))[0];

  const streak = computeStreak(studyRows, todayIso);

  container.innerHTML = "";

  if (backupStatus.needsReminder) {
    const reminder = document.createElement("div");
    reminder.className = "notice notice--warning";
    reminder.style.marginBottom = "1rem";
    reminder.innerHTML = `<strong>Backup reminder:</strong> Your study data stays only on this device. Open Settings to export a JSON backup.`;
    container.appendChild(reminder);
  }

  const cards = [
    {
      title: "Today's periods",
      value: String(todayPeriods.length),
      meta: todayPeriods.length
        ? `${todayPeriods[0].subject.name} at ${todayPeriods[0].startTime}`
        : "No classes scheduled today.",
      route: "timetable",
    },
    {
      title: "Attendance",
      value: attendance.overall.percentage === null ? "—" : formatPercent(attendance.overall.percentage),
      meta:
        attendance.overall.total === 0
          ? "Target: 80%. Tap to mark attendance."
          : attendance.overall.behind
            ? `Need ${attendance.overall.needToAttend} more to reach 80%.`
            : `Can still miss ${attendance.overall.canMiss}.`,
      route: "attendance",
      badgeClass: attendance.overall.behind ? "badge--danger" : "",
    },
    {
      title: "Syllabus completion",
      value: syllabusPct === null ? "0%" : formatPercent(syllabusPct),
      meta: totalTopics ? `${doneTopics} of ${totalTopics} topics done` : "Add syllabus units to track progress.",
      route: "syllabus",
    },
    {
      title: "Exam countdown",
      value: nextExam ? (nextExam.date ? formatAdDate(nextExam.date) : `Est. ${formatAdDate(nextExam.windowStart)}`) : "Not set",
      meta: nextExam
        ? `${nextExam.title || "Upcoming exam"}${settings.showNepaliDate && (nextExam.date || nextExam.windowStart) ? ` · ${formatBsDate(nextExam.date || nextExam.windowStart)}` : ""}`
        : "Add an exact date or exam window.",
      route: "exams",
    },
    {
      title: "Nearest assignment",
      value: nearestAssignment ? formatAdDate(nearestAssignment.deadline) : "All clear",
      meta: nearestAssignment
        ? `${nearestAssignment.title}${settings.showNepaliDate ? ` · ${formatBsDate(nearestAssignment.deadline)}` : ""}`
        : "No pending deadlines.",
      route: "assignments",
    },
    {
      title: "Topics for revision",
      value: String(dueForRevision),
      meta: dueForRevision ? "Due for spaced revision." : "Nothing due today.",
      route: "syllabus",
    },
    {
      title: "Quiz score",
      value: "—",
      meta: "Play a flashcard or question quiz to see your score.",
      route: "flashcards",
    },
    {
      title: "Forest",
      value: `${focusSessions.length} trees`,
      meta: "Completed focus sessions grow your island.",
      route: "focus",
    },
    {
      title: "Study streak",
      value: `${streak} day${streak === 1 ? "" : "s"}`,
      meta: "Consecutive days with study time logged.",
      route: "heatmap",
    },
    {
      title: "Completed assignments",
      value: String(completedAssignments.length),
      meta: completedAssignments.length
        ? completedAssignments.slice(0, 3).map((a) => a.title).join(", ")
        : "Finished assignments appear here.",
      route: "assignments",
    },
    {
      title: "Subjects",
      value: String(subjects.length),
      meta: subjects.length ? "Shared across every feature." : "Add your subjects once.",
      route: "subjects",
    },
  ];

  const grid = document.createElement("div");
  grid.className = "dashboard-grid";

  for (const item of cards) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "card card--interactive";
    btn.innerHTML = `
      <p class="card__title">${escapeHtml(item.title)}</p>
      <p class="card__value">${escapeHtml(item.value)}</p>
      <p class="card__meta">${escapeHtml(item.meta)}</p>
    `;
    btn.addEventListener("click", () => navigate(item.route));
    grid.appendChild(btn);
  }

  container.appendChild(grid);
}
