/**
 * Visual Dashboard widgets:
 * - Forest island growing one tree per completed focus session
 * - Attendance percentage ring (target 80%)
 * - Progress bars for assignments and syllabus
 * - Exam countdown in months, weeks, and days
 * - Nearest assignments list
 * - Topics left to revise
 * - Quiz score visual bar
 * - Marks chart with Week / Month / Year time frame selector
 * - Study streak with fire icon (grey at 0, lit red at 1+, resets when broken) + embedded GitHub-style heatmap
 * - Helpful empty states with action buttons instead of bare zeros
 */

import { getStorage } from "../core/storage.js";
import { getTodayIso, formatAdDate, formatBsDate } from "../core/dates.js";
import { getBackupStatus } from "../core/backup.js";
import { getAttendanceSummary } from "./attendance.js";
import { getLastQuizScore } from "./flashcards.js";
import { getHeatmapLevel } from "./heatmap.js";
import { daysBetweenIso, escapeHtml, formatPercent } from "../core/ui.js";

/**
 * Pure helper: break days left into months (30d), weeks (7d), and remaining days.
 */
export function formatCountdownBreakdown(daysLeft) {
  if (daysLeft === null || !Number.isFinite(daysLeft)) return null;
  if (daysLeft < 0) return { past: true, months: 0, weeks: 0, days: Math.abs(daysLeft), label: `${Math.abs(daysLeft)} day(s) ago` };
  if (daysLeft === 0) return { past: false, months: 0, weeks: 0, days: 0, label: "Today" };

  const months = Math.floor(daysLeft / 30);
  const remAfterMonths = daysLeft % 30;
  const weeks = Math.floor(remAfterMonths / 7);
  const days = remAfterMonths % 7;

  const parts = [];
  if (months > 0) parts.push(`${months} mo`);
  if (weeks > 0) parts.push(`${weeks} wk`);
  if (days > 0 || parts.length === 0) parts.push(`${days} d`);
  return { past: false, months, weeks, days, label: parts.join(" · ") };
}

/**
 * Pure helper: compute consecutive study streak ending today (or yesterday grace).
 * Resets to 0 if neither today nor yesterday has study minutes > 0.
 */
export function computeStudyStreak(studyRows, todayIso = getTodayIso()) {
  const days = new Set((studyRows || []).filter((r) => (r.minutes || 0) > 0).map((r) => r.id));
  if (!days.size) return 0;

  const today = new Date(`${todayIso}T00:00:00Z`);
  if (!days.has(todayIso)) {
    // Allow streak to stay alive if yesterday was studied; otherwise streak broke -> 0
    const yest = new Date(today);
    yest.setUTCDate(yest.getUTCDate() - 1);
    if (!days.has(yest.toISOString().slice(0, 10))) {
      return 0;
    }
    today.setUTCDate(today.getUTCDate() - 1);
  }

  let streak = 0;
  const cursor = new Date(today);
  while (days.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

export function filterMarksByTimeframe(marks, timeframe = "month", todayIso = getTodayIso()) {
  const days = timeframe === "week" ? 7 : timeframe === "year" ? 365 : 30;
  const start = new Date(`${todayIso}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  const startIso = start.toISOString().slice(0, 10);
  return (marks || [])
    .filter((m) => m.date >= startIso && m.date <= todayIso)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

function buildForestSvg(count) {
  const maxShow = Math.min(36, count);
  let trees = "";
  for (let i = 0; i < maxShow; i += 1) {
    const col = i % 12;
    const row = Math.floor(i / 12);
    const x = 28 + col * 28 + (row % 2) * 8;
    const y = 58 + row * 22;
    trees += `<rect x="${x - 2}" y="${y}" width="4" height="9" fill="#6d4c3d" /><circle cx="${x}" cy="${y - 4}" r="9" fill="${i % 2 === 0 ? "#2f6f4e" : "#4aa36c"}" />`;
  }
  return `
    <svg viewBox="0 0 380 120" width="100%" height="120" role="img" aria-label="Forest with ${count} trees">
      <rect x="0" y="0" width="380" height="120" rx="14" fill="var(--color-primary-soft)" />
      <ellipse cx="190" cy="92" rx="170" ry="22" fill="#c7e0ce" />
      ${trees}
    </svg>
  `;
}

function buildAttendanceRingSvg(pct) {
  const r = 38;
  const c = 2 * Math.PI * r;
  const safe = Math.max(0, Math.min(100, pct));
  const offset = c - (safe / 100) * c;
  const strokeColor = safe >= 80 ? "var(--color-success)" : "var(--color-danger)";
  return `
    <svg viewBox="0 0 96 96" width="96" height="96" role="img" aria-label="Attendance ${safe}%">
      <circle cx="48" cy="48" r="${r}" fill="none" stroke="var(--color-surface-muted)" stroke-width="10" />
      <circle cx="48" cy="48" r="${r}" fill="none" stroke="${strokeColor}" stroke-width="10"
        stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        stroke-linecap="round" transform="rotate(-90 48 48)" />
      <text x="48" y="53" text-anchor="middle" font-size="16" font-weight="700" fill="var(--color-text)">${Math.round(safe)}%</text>
    </svg>
  `;
}

function buildMarksChartSvg(items) {
  const w = 340;
  const h = 115;
  const pad = 18;
  const pts = items.map((it, i) => {
    const pct = it.fullMarks > 0 ? Math.min(100, Math.max(0, (it.score / it.fullMarks) * 100)) : 0;
    const x = items.length === 1 ? w / 2 : pad + (i / (items.length - 1)) * (w - pad * 2);
    const y = h - pad - (pct / 100) * (h - pad * 2);
    return { x, y, pct, label: it.testName };
  });
  const line = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  return `
    <svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="Marks percentage chart">
      <line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="var(--color-border-strong)" />
      <line x1="${pad}" y1="${pad}" x2="${w - pad}" y2="${pad}" stroke="var(--color-border)" stroke-dasharray="3 3" />
      ${pts.length > 1 ? `<polyline fill="none" stroke="var(--color-primary)" stroke-width="2.5" points="${line}" />` : ""}
      ${pts.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="var(--color-primary)"><title>${escapeHtml(p.label)}: ${p.pct.toFixed(1)}%</title></circle>`).join("")}
    </svg>
  `;
}

function buildFireSvg(isLit) {
  return `
    <svg class="fire-icon ${isLit ? "fire-icon--lit" : "fire-icon--off"}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12.5 2c.6 3.2-.6 5.2-2.2 6.8C9.2 9.9 8 11.4 8 13.5a4 4 0 0 0 8 0c0-1.4-.5-2.7-1.4-3.7 2.2 1.2 3.9 3.6 3.9 6.2A6.5 6.5 0 0 1 12 22a6.5 6.5 0 0 1-6.5-6.5c0-3.2 2-5.7 4-7.6C11 6.4 12.2 4.7 12.5 2z" />
    </svg>
  `;
}

function buildMiniHeatmapHtml(studyRows, timeframe, todayIso) {
  const map = new Map((studyRows || []).map((r) => [r.id, r.minutes || 0]));
  const totalDays = timeframe === "week" ? 7 : timeframe === "year" ? 182 : 30;
  const cols = timeframe === "week" ? 7 : timeframe === "year" ? 26 : 10;
  const start = new Date(`${todayIso}T00:00:00Z`);
  let cells = "";
  for (let i = totalDays - 1; i >= 0; i -= 1) {
    const dt = new Date(start);
    dt.setUTCDate(dt.getUTCDate() - i);
    const iso = dt.toISOString().slice(0, 10);
    const mins = map.get(iso) || 0;
    const lvl = getHeatmapLevel(mins);
    cells += `<span class="mini-heat-cell" title="${iso}: ${mins} min" style="background: var(--heat-${lvl});"></span>`;
  }
  return `<div class="mini-heat-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">${cells}</div>`;
}

let activeTimeframe = "month";

export async function renderDashboardView(container, { settings, navigate }) {
  const storage = getStorage();
  const [
    attendance,
    assignments,
    syllabusRows,
    exams,
    focusSessions,
    studyRows,
    marks,
    backupStatus,
  ] = await Promise.all([
    getAttendanceSummary(storage),
    storage.getAll("assignments"),
    storage.getAll("syllabus"),
    storage.getAll("exams"),
    storage.getAll("focusSessions"),
    storage.getAll("studyMinutesByDay"),
    storage.getAll("marks"),
    getBackupStatus(storage),
  ]);

  const todayIso = getTodayIso();
  const pendingAssignments = assignments
    .filter((a) => !a.done)
    .sort((a, b) => String(a.deadline || "9999").localeCompare(String(b.deadline || "9999")));
  const doneAssignmentsCount = assignments.filter((a) => a.done).length;
  const assignPct = assignments.length ? (doneAssignmentsCount / assignments.length) * 100 : 0;

  const totalTopics = syllabusRows.reduce((acc, u) => acc + (u.topics?.length || 0), 0);
  const doneTopics = syllabusRows.reduce((acc, u) => acc + (u.topics?.filter((t) => t.done).length || 0), 0);
  const syllabusPct = totalTopics ? (doneTopics / totalTopics) * 100 : 0;

  const dueTopics = [];
  for (const u of syllabusRows) {
    for (const t of u.topics || []) {
      if (t.done && t.nextRevisionDate && t.nextRevisionDate <= todayIso) {
        dueTopics.push(t);
      }
    }
  }

  const nextExam = exams
    .filter((e) => e.date || e.windowStart)
    .sort((a, b) => String(a.date || a.windowStart).localeCompare(String(b.date || b.windowStart)))[0];
  const examTarget = nextExam ? nextExam.date || nextExam.windowStart : null;
  const examBreakdown = examTarget ? formatCountdownBreakdown(daysBetweenIso(todayIso, examTarget)) : null;

  const streak = computeStudyStreak(studyRows, todayIso);
  const quizScore = getLastQuizScore();
  const filteredMarks = filterMarksByTimeframe(marks, activeTimeframe, todayIso);

  container.innerHTML = "";

  if (backupStatus.needsReminder) {
    const reminder = document.createElement("div");
    reminder.className = "notice notice--warning";
    reminder.style.marginBottom = "1rem";
    reminder.innerHTML = `<strong>Backup reminder:</strong> Your study data stays only on this device. Open Settings to export a JSON backup.`;
    container.appendChild(reminder);
  }

  // Time frame selector bar
  const tfBar = document.createElement("div");
  tfBar.className = "row-actions";
  tfBar.style.justifyContent = "space-between";
  tfBar.style.marginBottom = "1rem";
  tfBar.innerHTML = `
    <span class="card__meta">Time frame for charts & heatmap</span>
    <div class="timeframe-bar" role="group" aria-label="Chart time frame">
      ${["week", "month", "year"]
        .map(
          (tf) =>
            `<button type="button" class="timeframe-btn" data-tf="${tf}" aria-pressed="${activeTimeframe === tf}">${tf.charAt(0).toUpperCase() + tf.slice(1)}</button>`
        )
        .join("")}
    </div>
  `;
  tfBar.querySelectorAll("[data-tf]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTimeframe = btn.dataset.tf;
      renderDashboardView(container, { settings, navigate });
    });
  });
  container.appendChild(tfBar);

  const grid = document.createElement("div");
  grid.className = "dashboard-grid";

  // 1. Forest widget (wide)
  const forestCard = document.createElement("section");
  forestCard.className = "card widget widget--wide";
  forestCard.innerHTML = `
    <div class="widget__head">
      <h2 class="widget__title">Study Forest (${focusSessions.length} tree${focusSessions.length === 1 ? "" : "s"})</h2>
      <button type="button" class="btn btn--sm" data-go="focus">Open timer</button>
    </div>
    ${
      focusSessions.length
        ? `${buildForestSvg(focusSessions.length)}<p class="card__meta">Each completed focus session grows one tree on your island.</p>`
        : `<div class="widget-empty"><span>No trees planted yet. Finish one focus session to grow your first tree.</span><button type="button" class="btn btn--primary btn--sm" data-go="focus">Start Focus Timer</button></div>`
    }
  `;
  grid.appendChild(forestCard);

  // 2. Attendance Ring
  const attCard = document.createElement("section");
  attCard.className = "card widget";
  attCard.innerHTML = `
    <div class="widget__head">
      <h2 class="widget__title">Attendance</h2>
      <button type="button" class="btn btn--sm" data-go="attendance">Mark</button>
    </div>
    ${
      attendance.overall.total === 0
        ? `<div class="widget-empty"><span>No attendance logged yet. Target is 80%.</span><button type="button" class="btn btn--primary btn--sm" data-go="attendance">Mark attendance</button></div>`
        : `<div class="ring-wrap">${buildAttendanceRingSvg(attendance.overall.percentage)}<div><strong>${attendance.overall.behind ? `Attend ${attendance.overall.needToAttend} more` : `Can miss ${attendance.overall.canMiss}`}</strong><div class="field__hint">${attendance.overall.present}/${attendance.overall.total} counted</div></div></div>`
    }
  `;
  grid.appendChild(attCard);

  // 3. Study Streak with Fire Icon + embedded GitHub-style heatmap (wide)
  const streakCard = document.createElement("section");
  streakCard.className = "card widget widget--wide";
  streakCard.innerHTML = `
    <div class="widget__head">
      <div class="fire-badge">
        ${buildFireSvg(streak > 0)}
        <span>${streak} day streak</span>
      </div>
      <button type="button" class="btn btn--sm" data-go="heatmap">Full heatmap</button>
    </div>
    ${buildMiniHeatmapHtml(studyRows, activeTimeframe, todayIso)}
    <p class="card__meta">${
      streak > 0
        ? "Your flame is lit! Keep studying daily to keep the streak alive."
        : "Flame is grey until you log a study session today. Missing a day resets it to 0."
    }</p>
  `;
  grid.appendChild(streakCard);

  // 4. Exam Countdown (months, weeks, days)
  const examCard = document.createElement("section");
  examCard.className = "card widget";
  examCard.innerHTML = `
    <div class="widget__head">
      <h2 class="widget__title">Exam countdown</h2>
      <button type="button" class="btn btn--sm" data-go="exams">Manage</button>
    </div>
    ${
      !nextExam || !examBreakdown
        ? `<div class="widget-empty"><span>No exam date set yet. Add an exact date or estimated window.</span><button type="button" class="btn btn--primary btn--sm" data-go="exams">Add exam</button></div>`
        : `<p class="card__value" style="font-size: 1.5rem;">${escapeHtml(examBreakdown.label)}</p><p class="card__meta"><strong>${escapeHtml(nextExam.title)}</strong> · ${formatAdDate(examTarget)}${settings.showNepaliDate ? ` (${formatBsDate(examTarget)})` : ""}</p>`
    }
  `;
  grid.appendChild(examCard);

  // 5. Assignments & Syllabus Progress Bars
  const progCard = document.createElement("section");
  progCard.className = "card widget";
  progCard.innerHTML = `
    <h2 class="widget__title">Progress</h2>
    <div>
      <div class="row-actions" style="justify-content: space-between; font-size: 0.85rem;">
        <span>Assignments</span><strong>${assignments.length ? `${doneAssignmentsCount}/${assignments.length}` : "None yet"}</strong>
      </div>
      <div class="progress-bar" style="margin-top: 4px;"><div class="progress-bar__fill" style="width: ${assignPct}%;"></div></div>
    </div>
    <div>
      <div class="row-actions" style="justify-content: space-between; font-size: 0.85rem;">
        <span>Syllabus</span><strong>${totalTopics ? `${doneTopics}/${totalTopics} (${formatPercent(syllabusPct)})` : "None yet"}</strong>
      </div>
      <div class="progress-bar" style="margin-top: 4px;"><div class="progress-bar__fill" style="width: ${syllabusPct}%;"></div></div>
    </div>
    ${
      !assignments.length && !totalTopics
        ? `<div class="row-actions"><button type="button" class="btn btn--sm" data-go="assignments">Add assignment</button><button type="button" class="btn btn--sm" data-go="syllabus">Add syllabus</button></div>`
        : ""
    }
  `;
  grid.appendChild(progCard);

  // 6. Nearest assignments
  const nearCard = document.createElement("section");
  nearCard.className = "card widget";
  nearCard.innerHTML = `
    <div class="widget__head">
      <h2 class="widget__title">Nearest assignments</h2>
      <button type="button" class="btn btn--sm" data-go="assignments">View all</button>
    </div>
    ${
      !pendingAssignments.length
        ? `<div class="widget-empty"><span>No pending deadlines right now.</span><button type="button" class="btn btn--primary btn--sm" data-go="assignments">Add assignment</button></div>`
        : `<ul class="list-clean">${pendingAssignments
            .slice(0, 3)
            .map((a) => `<li class="list-clean__item" style="padding: 0.5rem 0.75rem;"><span>${escapeHtml(a.title)}</span><span class="field__hint">${formatAdDate(a.deadline)}</span></li>`)
            .join("")}</ul>`
    }
  `;
  grid.appendChild(nearCard);

  // 7. Topics left to revise
  const revCard = document.createElement("section");
  revCard.className = "card widget";
  revCard.innerHTML = `
    <div class="widget__head">
      <h2 class="widget__title">Topics to revise</h2>
      <button type="button" class="btn btn--sm" data-go="syllabus">Open</button>
    </div>
    ${
      !dueTopics.length
        ? `<div class="widget-empty"><span>Nothing due for revision today.</span><button type="button" class="btn btn--sm" data-go="syllabus">Track syllabus</button></div>`
        : `<ul class="list-clean">${dueTopics
            .slice(0, 3)
            .map((t) => `<li class="list-clean__item" style="padding: 0.5rem 0.75rem;"><span>${escapeHtml(t.name)}</span><span class="badge badge--warning">Revise</span></li>`)
            .join("")}</ul>`
    }
  `;
  grid.appendChild(revCard);

  // 8. Quiz score widget
  const quizCard = document.createElement("section");
  quizCard.className = "card widget";
  quizCard.innerHTML = `
    <div class="widget__head">
      <h2 class="widget__title">Quiz score</h2>
      <button type="button" class="btn btn--sm" data-go="flashcards">Quiz</button>
    </div>
    ${
      quizScore === null
        ? `<div class="widget-empty"><span>No quiz score recorded yet.</span><button type="button" class="btn btn--primary btn--sm" data-go="flashcards">Start flashcard quiz</button></div>`
        : `<p class="card__value">${quizScore}%</p><div class="progress-bar"><div class="progress-bar__fill" style="width: ${quizScore}%;"></div></div><p class="card__meta">Most recent mixed quiz</p>`
    }
  `;
  grid.appendChild(quizCard);

  // 9. Marks chart (wide)
  const marksCard = document.createElement("section");
  marksCard.className = "card widget widget--wide";
  marksCard.innerHTML = `
    <div class="widget__head">
      <h2 class="widget__title">Marks chart (${activeTimeframe})</h2>
      <button type="button" class="btn btn--sm" data-go="marks">Add marks</button>
    </div>
    ${
      !filteredMarks.length
        ? `<div class="widget-empty"><span>No marks recorded in this ${activeTimeframe}.</span><button type="button" class="btn btn--primary btn--sm" data-go="marks">Add test marks</button></div>`
        : `${buildMarksChartSvg(filteredMarks)}<p class="card__meta">${filteredMarks.length} test(s) shown for this ${activeTimeframe}.</p>`
    }
  `;
  grid.appendChild(marksCard);

  grid.querySelectorAll("[data-go]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.go));
  });

  container.appendChild(grid);
}
