import { createDatePairElement, getTodayIso } from "./core/dates.js";
import { DEFAULT_ENABLED_FEATURES, getSettings, getStorage, saveSettings } from "./core/storage.js";
import { startAppTimeTracker } from "./core/app-time-tracker.js";
import { checkAutoRefreshOnStart, performFullRefresh } from "./core/refresh.js";
import {
  BROWSER_LIMIT_NOTICE,
  getNotificationPermission,
  requestNotificationPermission,
} from "./core/notifications.js";
import {
  exportBackupToFile,
  getBackupStatus,
  importBackupFromJson,
} from "./core/backup.js";
import {
  getCloudSyncState,
  initCloudSync,
  signInWithGoogle,
  signOutFromCloud,
  subscribeCloudSync,
  syncWithCloud,
} from "./core/cloud-sync.js";
import { renderDashboardView } from "./features/dashboard.js";
import { renderSubjectsView } from "./features/subjects.js";
import { renderTimetableView } from "./features/timetable.js";
import { renderAttendanceView } from "./features/attendance.js";
import { renderAssignmentsView } from "./features/assignments.js";
import { renderSyllabusView } from "./features/syllabus.js";
import { renderFocusView } from "./features/focus.js";
import { renderHeatmapView } from "./features/heatmap.js";
import { renderFlashcardsView } from "./features/flashcards.js";
import { renderImportantQuestionsView } from "./features/important-questions.js";
import { renderMarksView } from "./features/marks.js";
import { renderPastPapersView } from "./features/past-papers.js";
import { renderGpaView } from "./features/gpa.js";
import { renderExamsView } from "./features/exams.js";
import { renderScholarshipsView } from "./features/scholarships.js";
import { renderHabitsView } from "./features/habits.js";
import { renderTodosView } from "./features/todos.js";
import { renderStatsNotesView } from "./features/stats-notes.js";
import { renderBackExamsView } from "./features/back-exams.js";
import { escapeHtml } from "./core/ui.js";

const APP_VERSION = "1.3.0";

const state = {
  route: "dashboard",
  settings: null,
};

/**
 * Independent toggleable features shown as checkboxes in Settings -> Features.
 * Always on (no checkbox): Home, Subjects, Focus Timer, Settings.
 */
const TOGGLEABLE_FEATURES = [
  { key: "timetable", route: "timetable", label: "Time Table" },
  { key: "attendance", route: "attendance", label: "Attendance" },
  { key: "assignments", route: "assignments", label: "Assignments" },
  { key: "syllabus", route: "syllabus", label: "Syllabus" },
  { key: "heatmap", route: "heatmap", label: "Heatmap" },
  { key: "flashcards", route: "flashcards", label: "Flash Cards" },
  { key: "importantQuestions", route: "important-questions", label: "Important Questions" },
  { key: "marks", route: "marks", label: "Marks" },
  { key: "pastPapers", route: "past-papers", label: "Past Paper" },
  { key: "gpa", route: "gpa", label: "GPA Calculator" },
  { key: "exams", route: "exams", label: "Exams" },
  { key: "scholarships", route: "scholarships", label: "Scholarships" },
  { key: "habits", route: "habits", label: "Habits" },
  { key: "todos", route: "todos", label: "To-Do" },
  { key: "stats", route: "stats", label: "Study and Notes" },
  { key: "backExams", route: "back-exams", label: "Back Exam" },
];

const ROUTE_TO_FEATURE_KEY = new Map(TOGGLEABLE_FEATURES.map((f) => [f.route, f.key]));

const ROUTE_TITLES = {
  dashboard: "Lakshya",
  subjects: "Subjects",
  timetable: "Timetable",
  attendance: "Attendance",
  assignments: "Assignments",
  syllabus: "Syllabus",
  focus: "Forest Focus Timer",
  heatmap: "Study Heatmap",
  flashcards: "Flashcards",
  "important-questions": "Exam Important Questions",
  marks: "Marks Tracker",
  "past-papers": "Past Question Papers",
  gpa: "GPA Calculator",
  exams: "Exam Countdown",
  scholarships: "Scholarships & Admissions",
  habits: "Habit Tracker",
  todos: "To-Do",
  stats: "Statistics & Notes",
  "back-exams": "Back Exams",
  settings: "Settings",
};

function getEnabledFeatures(settings) {
  return { ...DEFAULT_ENABLED_FEATURES, ...(settings?.enabledFeatures || {}) };
}

function isRouteEnabled(route, settings) {
  const key = ROUTE_TO_FEATURE_KEY.get(route);
  if (!key) return true; // Home, Subjects, Focus Timer, Settings are always on
  return Boolean(getEnabledFeatures(settings)[key]);
}

function applyThemeAndMotion(settings) {
  document.documentElement.setAttribute("data-theme", settings.theme === "dark" ? "dark" : "light");
  document.documentElement.setAttribute("data-reduce-motion", settings.reduceMotion ? "true" : "false");
  const themeBtn = document.getElementById("theme-toggle-btn");
  if (themeBtn) {
    themeBtn.textContent = settings.theme === "dark" ? "Light mode" : "Dark mode";
  }

  // Apply feature visibility to navigation tabs (never deletes any data)
  const feat = getEnabledFeatures(settings);
  for (const item of TOGGLEABLE_FEATURES) {
    const btn = document.querySelector(`.nav-item[data-route="${item.route}"]`);
    if (btn) {
      btn.hidden = !feat[item.key];
    }
  }
}

function renderTodayHeader() {
  const slot = document.getElementById("today-date-slot");
  if (!slot) return;
  slot.innerHTML = "";
  slot.appendChild(createDatePairElement(getTodayIso(), state.settings.showNepaliDate));
}

function updateNavActive(route) {
  document.querySelectorAll(".nav-item[data-route]").forEach((btn) => {
    if (btn.dataset.route === route) {
      btn.setAttribute("aria-current", "page");
    } else {
      btn.removeAttribute("aria-current");
    }
  });
  const backBtn = document.getElementById("header-back-btn");
  if (backBtn) {
    backBtn.hidden = route === "dashboard";
  }
}

async function renderSettings(container) {
  const s = state.settings;
  const feat = getEnabledFeatures(s);
  const perm = getNotificationPermission();
  const backupStatus = await getBackupStatus();

  container.innerHTML = `
    <div class="split-grid">
      <section class="card" aria-labelledby="pref-heading">
        <h2 id="pref-heading">Display & dates</h2>
        <div class="switch-row">
          <label for="opt-nepali-date"><strong>Show Nepali date</strong><br /><span class="field__hint">Shows Bikram Sambat under the English date</span></label>
          <input type="checkbox" id="opt-nepali-date" ${s.showNepaliDate ? "checked" : ""} />
        </div>
        <div class="switch-row">
          <label for="opt-dark-mode"><strong>Dark mode</strong><br /><span class="field__hint">Calm low-light study palette</span></label>
          <input type="checkbox" id="opt-dark-mode" ${s.theme === "dark" ? "checked" : ""} />
        </div>
        <div class="switch-row">
          <label for="opt-reduce-motion"><strong>Reduce motion</strong><br /><span class="field__hint">Turns off short animations</span></label>
          <input type="checkbox" id="opt-reduce-motion" ${s.reduceMotion ? "checked" : ""} />
        </div>
        <p class="card__meta" style="margin-top: 0.75rem;">Storage: <strong>${escapeHtml(getStorage().type)}</strong> · Version: <strong>v${APP_VERSION}</strong></p>
      </section>

      <section class="card" aria-labelledby="features-heading">
        <h2 id="features-heading">Features</h2>
        <p class="card__meta" style="margin-bottom: 0.5rem;">Show or hide tabs in navigation. Hiding a feature never deletes your saved data.</p>
        <p class="field__hint" style="margin-bottom: 0.5rem;">Always on: Home, Subjects, Focus Timer, Settings.</p>
        ${TOGGLEABLE_FEATURES.map(
          (f) => `
          <div class="switch-row" style="min-height: 36px; padding: 0.25rem 0;">
            <label for="opt-feat-${f.key}"><strong>${escapeHtml(f.label)}</strong></label>
            <input type="checkbox" id="opt-feat-${f.key}" data-feature-key="${f.key}" ${feat[f.key] ? "checked" : ""} />
          </div>`
        ).join("")}
      </section>

      <section class="card" aria-labelledby="notif-heading">
        <h2 id="notif-heading">Study window & reminders</h2>
        <div class="switch-row">
          <label for="opt-notif"><strong>Enable reminders</strong><br /><span class="field__hint">Permission status: ${escapeHtml(perm)}</span></label>
          <input type="checkbox" id="opt-notif" ${s.notificationsEnabled ? "checked" : ""} />
        </div>
        <div class="row-actions" style="margin-top: 0.5rem;">
          <div class="field" style="flex: 1 1 120px;">
            <label class="field__label" for="opt-win-start">Start time</label>
            <input class="input" type="time" id="opt-win-start" value="${escapeHtml(s.studyWindowStart)}" />
          </div>
          <div class="field" style="flex: 1 1 120px;">
            <label class="field__label" for="opt-win-end">End time</label>
            <input class="input" type="time" id="opt-win-end" value="${escapeHtml(s.studyWindowEnd)}" />
          </div>
        </div>
        <div class="notice">${escapeHtml(BROWSER_LIMIT_NOTICE)}</div>
      </section>

      <section class="card" aria-labelledby="backup-heading">
        <h2 id="backup-heading">Backup & restore</h2>
        <p class="card__meta">All data stays on this device. Export a JSON backup every few weeks so you never lose progress.</p>
        <p class="field__hint" style="margin-bottom: 0.75rem;">
          Last backup: ${backupStatus.lastBackupAt ? escapeHtml(backupStatus.lastBackupAt.slice(0, 10)) : "Never"}
        </p>
        <div class="row-actions">
          <button type="button" class="btn btn--primary" id="btn-export-backup">Export backup</button>
          <label class="btn" for="input-import-backup">Import backup</label>
          <input type="file" id="input-import-backup" accept="application/json,.json" class="sr-only" />
        </div>
        <div id="backup-feedback" style="margin-top: 0.75rem;"></div>
      </section>

      <section class="card" aria-labelledby="cloud-sync-heading">
        <h2 id="cloud-sync-heading">Cloud sync & account</h2>
        <div id="cloud-sync-panel"></div>
      </section>

      <section class="card" aria-labelledby="refresh-heading">
        <h2 id="refresh-heading">App refresh</h2>
        <p class="card__meta" style="margin-bottom: 0.75rem;">Clears cached app files and loads the newest version. Your saved data is never deleted.</p>
        <div class="field">
          <label class="field__label" for="opt-auto-refresh">Auto Refresh</label>
          <select class="select" id="opt-auto-refresh">
            <option value="off" ${s.autoRefreshMode === "off" ? "selected" : ""}>Off</option>
            <option value="month" ${s.autoRefreshMode === "month" ? "selected" : ""}>Every 1 month</option>
          </select>
        </div>
        <div class="row-actions" style="margin-top: 0.5rem;">
          <button type="button" class="btn btn--danger" id="btn-full-refresh" style="background: #c62828; border-color: #c62828; color: #ffffff;">Full Refresh</button>
        </div>
        <div id="refresh-feedback" style="margin-top: 0.75rem;"></div>
      </section>
    </div>
    <footer style="text-align: center; margin-top: 1.75rem; font-size: 0.78rem; color: var(--color-text-muted); line-height: 1.6;">
      <div>Version v${APP_VERSION}</div>
      <div>Developer: Nibesh Gartaula</div>
    </footer>
  `;

  const cloudPanel = container.querySelector("#cloud-sync-panel");
  const drawCloudPanel = (syncState = getCloudSyncState()) => {
    if (!cloudPanel || !cloudPanel.isConnected) return;
    if (!syncState.user) {
      cloudPanel.innerHTML = `
        <p class="card__meta">Optional Google Sign-In syncs your study data across devices with Firebase Firestore. Without signing in, everything stays local on this device.</p>
        <p class="field__hint" style="margin-bottom: 0.75rem;">${escapeHtml(syncState.message)}</p>
        <div class="row-actions">
          <button type="button" class="btn btn--primary" id="btn-google-signin">Sign in with Google</button>
        </div>
        <div id="cloud-sync-feedback" style="margin-top: 0.75rem;"></div>
      `;
      cloudPanel.querySelector("#btn-google-signin").addEventListener("click", async () => {
        const fb = cloudPanel.querySelector("#cloud-sync-feedback");
        const btn = cloudPanel.querySelector("#btn-google-signin");
        btn.disabled = true;
        fb.innerHTML = "";
        try {
          await signInWithGoogle();
        } catch (err) {
          fb.innerHTML = `<div class="notice notice--danger">Sign-in failed: ${escapeHtml(err?.message || "Please try again when online.")}</div>`;
          btn.disabled = false;
        }
      });
    } else {
      cloudPanel.innerHTML = `
        <p class="card__meta">Signed in as <strong>${escapeHtml(syncState.user.displayName)}</strong> (${escapeHtml(syncState.user.email)}).</p>
        <p class="field__hint" style="margin-bottom: 0.75rem;">
          ${escapeHtml(syncState.message)}<br />
          Note: Uploaded past paper PDFs/images stay local on each device.
        </p>
        <div class="row-actions">
          <button type="button" class="btn btn--primary" id="btn-sync-now" ${syncState.status === "syncing" ? "disabled" : ""}>Sync now</button>
          <button type="button" class="btn" id="btn-google-signout">Sign out</button>
        </div>
        <div id="cloud-sync-feedback" style="margin-top: 0.75rem;"></div>
      `;
      cloudPanel.querySelector("#btn-sync-now").addEventListener("click", async () => {
        const fb = cloudPanel.querySelector("#cloud-sync-feedback");
        const res = await syncWithCloud({
          onDataPulled: async () => {
            state.settings = await getSettings();
            applyThemeAndMotion(state.settings);
            renderTodayHeader();
          },
        });
        if (!res.ok) {
          fb.innerHTML = `<div class="notice notice--warning">${escapeHtml(res.error || "Could not sync right now.")}</div>`;
        }
      });
      cloudPanel.querySelector("#btn-google-signout").addEventListener("click", async () => {
        await signOutFromCloud();
      });
    }
  };
  drawCloudPanel();

  // Display preferences
  container.querySelector("#opt-nepali-date").addEventListener("change", async (e) => {
    state.settings = await saveSettings({ showNepaliDate: e.target.checked });
    renderTodayHeader();
  });

  container.querySelector("#opt-dark-mode").addEventListener("change", async (e) => {
    state.settings = await saveSettings({ theme: e.target.checked ? "dark" : "light" });
    applyThemeAndMotion(state.settings);
  });

  container.querySelector("#opt-reduce-motion").addEventListener("change", async (e) => {
    state.settings = await saveSettings({ reduceMotion: e.target.checked });
    applyThemeAndMotion(state.settings);
  });

  // Feature visibility checkboxes
  container.querySelectorAll("[data-feature-key]").forEach((cb) => {
    cb.addEventListener("change", async (e) => {
      const key = e.target.dataset.featureKey;
      const nextFeatures = { ...getEnabledFeatures(state.settings), [key]: e.target.checked };
      const patch = { enabledFeatures: nextFeatures };
      if (key === "backExams") patch.backExamsEnabled = e.target.checked;
      state.settings = await saveSettings(patch);
      applyThemeAndMotion(state.settings);
    });
  });

  // Notifications
  container.querySelector("#opt-notif").addEventListener("change", async (e) => {
    if (e.target.checked) {
      await requestNotificationPermission();
    }
    state.settings = await saveSettings({ notificationsEnabled: e.target.checked });
    renderSettings(container);
  });

  container.querySelector("#opt-win-start").addEventListener("change", async (e) => {
    state.settings = await saveSettings({ studyWindowStart: e.target.value });
  });

  container.querySelector("#opt-win-end").addEventListener("change", async (e) => {
    state.settings = await saveSettings({ studyWindowEnd: e.target.value });
  });

  // Backup & restore (kept as is)
  container.querySelector("#btn-export-backup").addEventListener("click", async () => {
    const feedback = container.querySelector("#backup-feedback");
    try {
      await exportBackupToFile();
      state.settings = await getSettings();
      feedback.innerHTML = `<div class="notice notice--success">Backup exported. Keep this file somewhere safe.</div>`;
    } catch (err) {
      feedback.innerHTML = `<div class="notice notice--danger">Could not export backup: ${escapeHtml(err.message)}</div>`;
    }
  });

  container.querySelector("#input-import-backup").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const feedback = container.querySelector("#backup-feedback");
    const confirmed = confirm("Importing a backup will replace all current data on this device. Continue?");
    if (!confirmed) {
      e.target.value = "";
      return;
    }
    const text = await file.text();
    const res = await importBackupFromJson(text);
    if (!res.ok) {
      feedback.innerHTML = `<div class="notice notice--danger">${escapeHtml(res.error)}</div>`;
    } else {
      state.settings = await getSettings();
      applyThemeAndMotion(state.settings);
      renderTodayHeader();
      feedback.innerHTML = `<div class="notice notice--success">Backup restored successfully.</div>`;
    }
    e.target.value = "";
  });

  // Auto Refresh & Full Refresh
  const autoRefreshEl = container.querySelector("#opt-auto-refresh");
  if (s.autoRefreshMode !== "off" && s.autoRefreshMode !== "month") {
    // Keep hidden 2-day default until user explicitly picks Off or Every 1 month
    autoRefreshEl.selectedIndex = -1;
  }
  autoRefreshEl.addEventListener("change", async (e) => {
    const val = e.target.value === "month" ? "month" : "off";
    state.settings = await saveSettings({ autoRefreshMode: val });
  });

  container.querySelector("#btn-full-refresh").addEventListener("click", async () => {
    const fb = container.querySelector("#refresh-feedback");
    fb.innerHTML = `<div class="notice notice--success">Clearing cached app files and loading the latest version... Your data stays safe.</div>`;
    await new Promise((r) => setTimeout(r, 350));
    await performFullRefresh();
  });
}

async function navigate(route) {
  const main = document.getElementById("main-content");
  if (!main) return;

  // Never show a hidden feature page — fall back cleanly to Home
  const targetRoute = isRouteEnabled(route, state.settings) ? route : "dashboard";
  state.route = targetRoute;
  updateNavActive(targetRoute);
  document.getElementById("page-title").textContent = ROUTE_TITLES[targetRoute] || "Lakshya";

  const ctx = {
    settings: state.settings,
    navigate,
    onSettingsChange: (next) => {
      state.settings = next;
      applyThemeAndMotion(state.settings);
    },
  };

  switch (targetRoute) {
    case "dashboard":
      await renderDashboardView(main, ctx);
      break;
    case "subjects":
      await renderSubjectsView(main, ctx);
      break;
    case "timetable":
      await renderTimetableView(main, ctx);
      break;
    case "attendance":
      await renderAttendanceView(main, ctx);
      break;
    case "assignments":
      await renderAssignmentsView(main, ctx);
      break;
    case "syllabus":
      await renderSyllabusView(main, ctx);
      break;
    case "focus":
      await renderFocusView(main, ctx);
      break;
    case "heatmap":
      await renderHeatmapView(main, ctx);
      break;
    case "flashcards":
      await renderFlashcardsView(main, ctx);
      break;
    case "important-questions":
      await renderImportantQuestionsView(main, ctx);
      break;
    case "marks":
      await renderMarksView(main, ctx);
      break;
    case "past-papers":
      await renderPastPapersView(main, ctx);
      break;
    case "gpa":
      await renderGpaView(main, ctx);
      break;
    case "exams":
      await renderExamsView(main, ctx);
      break;
    case "scholarships":
      await renderScholarshipsView(main, ctx);
      break;
    case "habits":
      await renderHabitsView(main, ctx);
      break;
    case "todos":
      await renderTodosView(main, ctx);
      break;
    case "stats":
      await renderStatsNotesView(main, ctx);
      break;
    case "back-exams":
      await renderBackExamsView(main, ctx);
      break;
    case "settings":
      await renderSettings(main);
      break;
    default:
      await renderDashboardView(main, ctx);
      break;
  }
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Silent fallback if served from file:// or restricted context
    });
  }
}

async function init() {
  state.settings = await getSettings();

  // Check hidden 2-day default (or user's "Every 1 month" setting) on start when online
  const refreshing = await checkAutoRefreshOnStart(state.settings.autoRefreshMode);
  if (refreshing) return;

  applyThemeAndMotion(state.settings);
  renderTodayHeader();
  startAppTimeTracker();

  document.getElementById("app-version-label").textContent = `v${APP_VERSION}`;

  document.querySelectorAll(".nav-item[data-route]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.route));
  });

  document.getElementById("header-back-btn").addEventListener("click", () => {
    navigate("dashboard");
  });

  document.getElementById("theme-toggle-btn").addEventListener("click", async () => {
    const nextTheme = state.settings.theme === "dark" ? "light" : "dark";
    state.settings = await saveSettings({ theme: nextTheme });
    applyThemeAndMotion(state.settings);
    if (state.route === "settings") {
      await renderSettings(document.getElementById("main-content"));
    }
  });

  subscribeCloudSync(async () => {
    if (state.route === "settings") {
      await renderSettings(document.getElementById("main-content"));
    }
  });

  await navigate("dashboard");
  registerServiceWorker();
  initCloudSync();
}

init();
