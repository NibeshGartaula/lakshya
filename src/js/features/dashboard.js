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
import { getLastQuizScore } from "./flashcards.js";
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
    scholarships,
    habits,
    marks,
    papers,
    notes,
    backSubjects,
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
    storage.getAll("scholarships"),
    storage.getAll("habits"),
    storage.getAll("marks"),
    storage.getAll("pastPapers"),
    storage.getAll("notes"),
    storage.getAll("backSubjects"),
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
  const quizScore = getLastQuizScore();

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
      value: quizScore === null ? "—" : `${quizScore}%`,
      meta: "Flashcards & spaced-repetition quiz.",
      route: "flashcards",
    },
    {
      title: "Forest",
      value: `${focusSessions.length} trees`,
      meta: "Pomodoro & free focus timer.",
      route: "focus",
    },
    {
      title: "Study streak",
      value: `${streak} day${streak === 1 ? "" : "s"}`,
      meta: "View GitHub-style study heatmap.",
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
      title: "Important Questions",
      value: "Bank",
      meta: "Exam question bank & AI prompt builder.",
      route: "important-questions",
    },
    {
      title: "Marks tracker",
      value: String(marks.length),
      meta: "Test results & SVG progress graphs.",
      route: "marks",
    },
    {
      title: "Past papers",
      value: String(papers.length),
      meta: "Offline images and PDFs you add.",
      route: "past-papers",
    },
    {
      title: "GPA calculator",
      value: "Calc",
      meta: "NEB, TU, PU, CBSE, and UGC scales.",
      route: "gpa",
    },
    {
      title: "Scholarships",
      value: String(scholarships.length),
      meta: "Admission, funding & document checklist.",
      route: "scholarships",
    },
    {
      title: "Habits",
      value: String(habits.length),
      meta: "Simple daily habit ticks.",
      route: "habits",
    },
    {
      title: "Stats & notes",
      value: `${notes.length} notes`,
      meta: "Weekly study hours by subject.",
      route: "stats",
    },
    {
      title: "Subjects",
      value: String(subjects.length),
      meta: subjects.length ? "Shared across every feature." : "Add your subjects once.",
      route: "subjects",
    },
  ];

  // Back Exams shortcut stays hidden when turned off (Section 7.14)
  if (settings.backExamsEnabled) {
    const activeBackCount = backSubjects.filter((b) => !b.cleared).length;
    cards.push({
      title: "Back Exams",
      value: String(activeBackCount),
      meta: "Separate list for earlier-semester back papers.",
      route: "back-exams",
    });
  }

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
