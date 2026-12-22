import { createDatePairElement, getTodayIso } from "./core/dates.js";
import { getSettings, getStorage, saveSettings } from "./core/storage.js";
import {
  addSubject,
  deleteSubject,
  listSubjects,
} from "./core/subjects.js";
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

const APP_VERSION = "0.1.0";

const state = {
  route: "dashboard",
  settings: null,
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

async function renderDashboard(container) {
  document.getElementById("page-title").textContent = "Lakshya";
  const subjects = await listSubjects();
  const backupStatus = await getBackupStatus();

  container.innerHTML = "";

  if (backupStatus.needsReminder) {
    const reminder = document.createElement("div");
    reminder.className = "notice notice--warning";
    reminder.style.marginBottom = "1rem";
    reminder.innerHTML = `<strong>Backup reminder:</strong> Your study data stays only on this device. Open Settings to export a backup copy.`;
    container.appendChild(reminder);
  }

  const grid = document.createElement("div");
  grid.className = "dashboard-grid";

  const cards = [
    {
      title: "Shared Foundation",
      value: `v${APP_VERSION}`,
      meta: "Design system, layout, offline storage, dates, notifications, and backup are ready.",
      route: "settings",
    },
    {
      title: "Subjects",
      value: String(subjects.length),
      meta: subjects.length ? "Used across every study feature." : "Add your subjects once in Subjects.",
      route: "subjects",
    },
    {
      title: "Date Display",
      value: state.settings.showNepaliDate ? "AD + BS" : "AD only",
      meta: "Change anytime in Settings.",
      route: "settings",
    },
    {
      title: "Study Window",
      value: `${state.settings.studyWindowStart}–${state.settings.studyWindowEnd}`,
      meta: "Reminders only fire inside this window.",
      route: "settings",
    },
  ];

  for (const item of cards) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "card card--interactive";
    btn.innerHTML = `
      <p class="card__title">${item.title}</p>
      <p class="card__value">${item.value}</p>
      <p class="card__meta">${item.meta}</p>
    `;
    btn.addEventListener("click", () => navigate(item.route));
    grid.appendChild(btn);
  }

  container.appendChild(grid);
}

async function renderSubjects(container) {
  document.getElementById("page-title").textContent = "Subjects";
  const subjects = await listSubjects();

  container.innerHTML = `
    <div class="split-grid">
      <section class="card" aria-labelledby="add-subject-heading">
        <h2 id="add-subject-heading">Add a subject</h2>
        <p class="card__meta">Enter your subjects once. Every feature reads from this list.</p>
        <form id="subject-form">
          <div class="field">
            <label class="field__label" for="subj-name">Subject name</label>
            <input class="input" id="subj-name" name="name" type="text" required placeholder="e.g. Database Management System" />
          </div>
          <div class="field">
            <label class="field__label" for="subj-code">Subject code (optional)</label>
            <input class="input" id="subj-code" name="code" type="text" placeholder="e.g. IT 238" />
          </div>
          <button type="submit" class="btn btn--primary">Save subject</button>
        </form>
      </section>

      <section class="card" aria-labelledby="subject-list-heading">
        <h2 id="subject-list-heading">Your subjects (${subjects.length})</h2>
        <div id="subject-list-wrap"></div>
      </section>
    </div>
  `;

  const wrap = container.querySelector("#subject-list-wrap");
  if (!subjects.length) {
    wrap.innerHTML = `<div class="empty-state">No subjects yet. Add your first subject on the left.</div>`;
  } else {
    const ul = document.createElement("ul");
    ul.className = "list-clean";
    for (const s of subjects) {
      const li = document.createElement("li");
      li.className = "list-clean__item";
      const info = document.createElement("div");
      info.innerHTML = `<strong></strong> ${s.code ? `<span class="badge"></span>` : ""}`;
      info.querySelector("strong").textContent = s.name;
      if (s.code) info.querySelector(".badge").textContent = s.code;

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn--danger btn--sm";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", async () => {
        if (confirm(`Delete "${s.name}"?`)) {
          await deleteSubject(s.id);
          renderSubjects(container);
        }
      });

      li.appendChild(info);
      li.appendChild(delBtn);
      ul.appendChild(li);
    }
    wrap.appendChild(ul);
  }

  container.querySelector("#subject-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const name = form.name.value;
    const code = form.code.value;
    try {
      await addSubject({ name, code });
      renderSubjects(container);
    } catch (err) {
      alert(err.message);
    }
  });
}

async function renderSettings(container) {
  document.getElementById("page-title").textContent = "Settings";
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
        <p class="card__meta" style="margin-top: 0.75rem;">Storage: <strong>${getStorage().type}</strong> · Version: <strong>v${APP_VERSION}</strong></p>
      </section>

      <section class="card" aria-labelledby="notif-heading">
        <h2 id="notif-heading">Study window & reminders</h2>
        <div class="switch-row">
          <label for="opt-notif"><strong>Enable reminders</strong><br /><span class="field__hint">Permission status: ${perm}</span></label>
          <input type="checkbox" id="opt-notif" ${s.notificationsEnabled ? "checked" : ""} />
        </div>
        <div class="row-actions" style="margin-top: 0.5rem;">
          <div class="field" style="flex: 1 1 120px;">
            <label class="field__label" for="opt-win-start">Start time</label>
            <input class="input" type="time" id="opt-win-start" value="${s.studyWindowStart}" />
          </div>
          <div class="field" style="flex: 1 1 120px;">
            <label class="field__label" for="opt-win-end">End time</label>
            <input class="input" type="time" id="opt-win-end" value="${s.studyWindowEnd}" />
          </div>
        </div>
        <div class="notice">${BROWSER_LIMIT_NOTICE}</div>
      </section>

      <section class="card" aria-labelledby="backup-heading">
        <h2 id="backup-heading">Backup & restore</h2>
        <p class="card__meta">All data stays on this device. Export a JSON backup every few weeks so you never lose progress.</p>
        <p class="field__hint" style="margin-bottom: 0.75rem;">
          Last backup: ${backupStatus.lastBackupAt ? backupStatus.lastBackupAt.slice(0, 10) : "Never"}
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
      feedback.innerHTML = `<div class="notice notice--danger">Could not export backup: ${err.message}</div>`;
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
      feedback.innerHTML = `<div class="notice notice--danger">${res.error}</div>`;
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
  state.route = route;
  updateNavActive(route);
  const main = document.getElementById("main-content");
  if (!main) return;
  if (route === "subjects") {
    await renderSubjects(main);
  } else if (route === "settings") {
    await renderSettings(main);
  } else {
    await renderDashboard(main);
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
