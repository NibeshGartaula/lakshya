import { createDatePairElement, getTodayIso } from "./core/dates.js";
import { getSettings, getStorage, saveSettings } from "./core/storage.js";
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
import { renderDashboardView } from "./features/dashboard.js";
import { renderSubjectsView } from "./features/subjects.js";
import { renderTimetableView } from "./features/timetable.js";
import { renderAttendanceView } from "./features/attendance.js";
import { renderAssignmentsView } from "./features/assignments.js";
import { renderSyllabusView } from "./features/syllabus.js";
import { renderFocusView } from "./features/focus.js";
import { renderHeatmapView } from "./features/heatmap.js";
import { escapeHtml } from "./core/ui.js";

const APP_VERSION = "0.1.0";

const state = {
  route: "dashboard",
  settings: null,
};

const ROUTE_TITLES = {
  dashboard: "Lakshya",
  subjects: "Subjects",
  timetable: "Timetable",
  attendance: "Attendance",
  assignments: "Assignments",
  syllabus: "Syllabus",
  focus: "Forest Focus Timer",
  heatmap: "Study Heatmap",
  settings: "Settings",
};

function applyThemeAndMotion(settings) {
  document.documentElement.setAttribute("data-theme", settings.theme === "dark" ? "dark" : "light");
  document.documentElement.setAttribute("data-reduce-motion", settings.reduceMotion ? "true" : "false");
  const themeBtn = document.getElementById("theme-toggle-btn");
  if (themeBtn) {
    themeBtn.textContent = settings.theme === "dark" ? "Light mode" : "Dark mode";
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
}

async function renderSettings(container) {
  const s = state.settings;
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
    </div>
  `;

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
}

async function navigate(route) {
  const main = document.getElementById("main-content");
  if (!main) return;

  state.route = route;
  updateNavActive(route);
  document.getElementById("page-title").textContent = ROUTE_TITLES[route] || "Lakshya";

  const ctx = { settings: state.settings, navigate };

  switch (route) {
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
    case "settings":
      await renderSettings(main);
      break;
    default:
      main.innerHTML = `
        <div class="empty-state">
          <h2>${escapeHtml(route.charAt(0).toUpperCase() + route.slice(1))} is coming next</h2>
          <p>We are building each feature step by step in order.</p>
          <button type="button" class="btn btn--primary" id="btn-back-home">Back to dashboard</button>
        </div>
      `;
      main.querySelector("#btn-back-home").addEventListener("click", () => navigate("dashboard"));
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
  applyThemeAndMotion(state.settings);
  renderTodayHeader();

  document.getElementById("app-version-label").textContent = `v${APP_VERSION}`;

  document.querySelectorAll(".nav-item[data-route]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.route));
  });

  document.getElementById("theme-toggle-btn").addEventListener("click", async () => {
    const nextTheme = state.settings.theme === "dark" ? "light" : "dark";
    state.settings = await saveSettings({ theme: nextTheme });
    applyThemeAndMotion(state.settings);
    if (state.route === "settings") {
      await renderSettings(document.getElementById("main-content"));
    }
  });

  await navigate("dashboard");
  registerServiceWorker();
}

init();
