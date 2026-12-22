/**
 * Forest focus timer (Section 7.2).
 * - Pomodoro (25/5) and Free mode (custom minutes).
 * - Subject picker includes active back subjects so study time counts in stats, heatmap, and forest.
 * - Calm repeating ambient audio synthesized offline via Web Audio API (no copyrighted files needed).
 * - Saves startedAt timestamp so elapsed time survives screen off / background tabs.
 * - Requests Screen Wake Lock while running and re-requests on visibilitychange.
 */

import { generateId, getStorage } from "../core/storage.js";
import { listSubjectsForStudy } from "../core/subjects.js";
import { getTodayIso } from "../core/dates.js";
import { escapeHtml } from "../core/ui.js";

export const POMODORO_STUDY_MIN = 25;
export const POMODORO_REST_MIN = 5;

const TIMER_KEY = "lakshya-active-timer";
let tickInterval = null;
let wakeLockSentinel = null;
let audioCtx = null;
let audioStopFn = null;

/**
 * Pure elapsed/remaining calculator from saved start timestamp.
 */
export function computeTimerRemaining(timerState, nowMs = Date.now()) {
  if (!timerState || !timerState.running || !timerState.startedAtMs) {
    return {
      remainingSec: Math.max(0, Math.round(timerState?.durationSec || 0)),
      elapsedSec: 0,
      finished: false,
    };
  }
  const elapsedSec = Math.max(0, Math.floor((nowMs - timerState.startedAtMs) / 1000));
  const remainingSec = Math.max(0, timerState.durationSec - elapsedSec);
  return {
    remainingSec,
    elapsedSec,
    finished: remainingSec === 0,
  };
}

function formatClock(totalSec) {
  const m = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const s = String(totalSec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function loadActiveTimer() {
  try {
    const raw = localStorage.getItem(TIMER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveActiveTimer(state) {
  if (!state) {
    localStorage.removeItem(TIMER_KEY);
    return;
  }
  localStorage.setItem(TIMER_KEY, JSON.stringify(state));
}

async function requestWakeLock() {
  if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return false;
  try {
    wakeLockSentinel = await navigator.wakeLock.request("screen");
    return true;
  } catch {
    return false;
  }
}

async function releaseWakeLock() {
  if (wakeLockSentinel) {
    try {
      await wakeLockSentinel.release();
    } catch {
      // ignore
    }
    wakeLockSentinel = null;
  }
}

function stopCalmAudio() {
  if (audioStopFn) {
    audioStopFn();
    audioStopFn = null;
  }
}

function startCalmAudio(kind) {
  stopCalmAudio();
  if (typeof AudioContext === "undefined" && typeof webkitAudioContext === "undefined") return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});

  const bufferSize = audioCtx.sampleRate * 2;
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < bufferSize; i += 1) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = kind === "rain" ? white * 0.15 : last * 0.9;
  }

  const noise = audioCtx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;

  const filter = audioCtx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = kind === "rain" ? 1200 : kind === "forest" ? 500 : kind === "birds" ? 1600 : 320;

  const gain = audioCtx.createGain();
  gain.gain.value = kind === "music" ? 0.08 : 0.06;

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);
  noise.start();

  audioStopFn = () => {
    try {
      noise.stop();
      noise.disconnect();
    } catch {
      // ignore
    }
  };
}

async function logCompletedSession({ subjectId, minutes }, storage = getStorage()) {
  const todayIso = getTodayIso();
  await storage.put("focusSessions", {
    id: generateId("foc"),
    dateIso: todayIso,
    subjectId: subjectId || "",
    minutes,
    completedAt: new Date().toISOString(),
  });

  const existingDay = await storage.get("studyMinutesByDay", todayIso);
  const nextMinutes = (existingDay?.minutes || 0) + minutes;
  const bySubject = { ...(existingDay?.bySubject || {}) };
  if (subjectId) {
    bySubject[subjectId] = (bySubject[subjectId] || 0) + minutes;
  }
  await storage.put("studyMinutesByDay", {
    id: todayIso,
    minutes: nextMinutes,
    bySubject,
  });
}

function buildForestSvg(sessionsCount) {
  const capped = Math.min(30, sessionsCount);
  let trees = "";
  for (let i = 0; i < capped; i += 1) {
    const col = i % 10;
    const row = Math.floor(i / 10);
    const x = 30 + col * 32 + (row % 2) * 10;
    const y = 62 + row * 24;
    trees += `
      <rect x="${x - 2}" y="${y}" width="4" height="10" fill="#6d4c3d" />
      <circle cx="${x}" cy="${y - 4}" r="10" fill="${i % 2 === 0 ? "#2f6f4e" : "#4aa36c"}" />
    `;
  }
  return `
    <svg viewBox="0 0 360 130" width="100%" height="130" role="img" aria-label="Study forest island with ${sessionsCount} trees">
      <rect x="0" y="0" width="360" height="130" rx="16" fill="var(--color-primary-soft)" />
      <ellipse cx="180" cy="96" rx="160" ry="26" fill="#cde3d2" />
      ${trees || `<text x="180" y="72" text-anchor="middle" fill="var(--color-text-muted)" font-size="13">Finish a focus session to plant your first tree</text>`}
    </svg>
  `;
}

export async function renderFocusView(container, { settings }) {
  const storage = getStorage();
  const [subjects, sessions] = await Promise.all([
    listSubjectsForStudy(true, storage),
    storage.getAll("focusSessions"),
  ]);

  let active = loadActiveTimer() || {
    mode: "pomodoro",
    phase: "study",
    durationSec: POMODORO_STUDY_MIN * 60,
    subjectId: subjects[0]?.id || "",
    soundOn: false,
    soundKind: "forest",
    running: false,
    startedAtMs: null,
  };

  const wakeSupported = typeof navigator !== "undefined" && "wakeLock" in navigator;

  container.innerHTML = `
    <div class="split-grid">
      <section class="card" style="text-align: center;">
        <p class="card__title">${active.phase === "rest" ? "Rest time" : "Focus session"}</p>
        <p class="card__value" id="focus-clock" style="font-size: 3rem; font-variant-numeric: tabular-nums;">${formatClock(computeTimerRemaining(active).remainingSec)}</p>

        <div class="row-actions" style="justify-content: center; margin: 1rem 0;">
          <select class="select" id="focus-mode" style="max-width: 170px;" aria-label="Timer mode">
            <option value="pomodoro" ${active.mode === "pomodoro" ? "selected" : ""}>Pomodoro (25/5)</option>
            <option value="free" ${active.mode === "free" ? "selected" : ""}>Free mode</option>
          </select>
          <input class="input" id="focus-custom-min" type="number" min="1" max="180" value="${Math.round(active.durationSec / 60)}" style="max-width: 90px; display: ${active.mode === "free" ? "inline-flex" : "none"};" aria-label="Custom minutes" />
        </div>

        <div class="field" style="text-align: left;">
          <label class="field__label" for="focus-subject">Subject (normal & active back subjects)</label>
          <select class="select" id="focus-subject">
            <option value="">General study</option>
            ${subjects.map((s) => `<option value="${escapeHtml(s.id)}" ${active.subjectId === s.id ? "selected" : ""}>${escapeHtml(s.name)}${s.isBack ? " [Back]" : ""}</option>`).join("")}
          </select>
        </div>

        <div class="switch-row" style="text-align: left;">
          <label for="focus-sound-toggle"><strong>Calm background audio</strong><br /><span class="field__hint">Generated offline with Web Audio API</span></label>
          <input type="checkbox" id="focus-sound-toggle" ${active.soundOn ? "checked" : ""} />
        </div>
        <div class="field" style="text-align: left;">
          <select class="select" id="focus-sound-kind" aria-label="Calm sound choice">
            <option value="forest" ${active.soundKind === "forest" ? "selected" : ""}>Forest sounds</option>
            <option value="rain" ${active.soundKind === "rain" ? "selected" : ""}>Rain</option>
            <option value="birds" ${active.soundKind === "birds" ? "selected" : ""}>Birds</option>
            <option value="music" ${active.soundKind === "music" ? "selected" : ""}>Soft calm music</option>
          </select>
        </div>

        <div class="row-actions" style="justify-content: center; margin-top: 1rem;">
          <button type="button" class="btn btn--primary" id="focus-start">${active.running ? "Running..." : "Start"}</button>
          <button type="button" class="btn" id="focus-stop">Stop / Reset</button>
        </div>

        ${
          !wakeSupported
            ? `<p class="field__hint" style="margin-top: 0.75rem;">This browser does not support Screen Wake Lock, so your screen may dim. Elapsed time is still saved accurately.</p>`
            : ""
        }
      </section>

      <section class="card">
        <h2>Your Forest (${sessions.length} trees)</h2>
        <p class="card__meta">Every finished session plants a tree on your island. Studying daily builds a thick forest.</p>
        ${buildForestSvg(sessions.length)}
      </section>
    </div>
  `;

  const clockEl = container.querySelector("#focus-clock");
  const modeEl = container.querySelector("#focus-mode");
  const customEl = container.querySelector("#focus-custom-min");
  const subjectEl = container.querySelector("#focus-subject");
  const soundToggle = container.querySelector("#focus-sound-toggle");
  const soundKind = container.querySelector("#focus-sound-kind");

  function clearTicker() {
    if (tickInterval) {
      clearInterval(tickInterval);
      tickInterval = null;
    }
  }

  async function onSessionFinish() {
    clearTicker();
    stopCalmAudio();
    await releaseWakeLock();

    if (active.phase === "study") {
      const minutes = Math.max(1, Math.round(active.durationSec / 60));
      await logCompletedSession({ subjectId: active.subjectId, minutes }, storage);
      if (active.mode === "pomodoro") {
        active = {
          ...active,
          phase: "rest",
          durationSec: POMODORO_REST_MIN * 60,
          running: false,
          startedAtMs: null,
        };
      } else {
        active = { ...active, running: false, startedAtMs: null };
      }
      saveActiveTimer(active);
      alert("Focus session complete! A new tree grew in your forest.");
    } else {
      active = {
        ...active,
        phase: "study",
        durationSec: POMODORO_STUDY_MIN * 60,
        running: false,
        startedAtMs: null,
      };
      saveActiveTimer(active);
      alert("Rest finished! Ready for the next session.");
    }
    renderFocusView(container, { settings });
  }

  function startTicker() {
    clearTicker();
    tickInterval = setInterval(() => {
      const status = computeTimerRemaining(active);
      if (clockEl) clockEl.textContent = formatClock(status.remainingSec);
      if (status.finished) {
        onSessionFinish();
      }
    }, 1000);
  }

  if (active.running) {
    startTicker();
    requestWakeLock();
  }

  modeEl.addEventListener("change", () => {
    active.mode = modeEl.value;
    customEl.style.display = active.mode === "free" ? "inline-flex" : "none";
    if (!active.running) {
      active.phase = "study";
      active.durationSec =
        active.mode === "pomodoro"
          ? POMODORO_STUDY_MIN * 60
          : Math.max(1, Number(customEl.value) || 25) * 60;
      clockEl.textContent = formatClock(active.durationSec);
      saveActiveTimer(active);
    }
  });

  customEl.addEventListener("change", () => {
    if (!active.running && active.mode === "free") {
      active.durationSec = Math.max(1, Number(customEl.value) || 25) * 60;
      clockEl.textContent = formatClock(active.durationSec);
      saveActiveTimer(active);
    }
  });

  subjectEl.addEventListener("change", () => {
    active.subjectId = subjectEl.value;
    saveActiveTimer(active);
  });

  soundToggle.addEventListener("change", () => {
    active.soundOn = soundToggle.checked;
    saveActiveTimer(active);
    if (active.running && active.soundOn) startCalmAudio(active.soundKind);
    else stopCalmAudio();
  });

  soundKind.addEventListener("change", () => {
    active.soundKind = soundKind.value;
    saveActiveTimer(active);
    if (active.running && active.soundOn) startCalmAudio(active.soundKind);
  });

  container.querySelector("#focus-start").addEventListener("click", async () => {
    if (active.running) return;
    active.running = true;
    active.startedAtMs = Date.now();
    saveActiveTimer(active);
    if (active.soundOn) startCalmAudio(active.soundKind);
    await requestWakeLock();
    startTicker();
    container.querySelector("#focus-start").textContent = "Running...";
  });

  container.querySelector("#focus-stop").addEventListener("click", async () => {
    clearTicker();
    stopCalmAudio();
    await releaseWakeLock();
    active.running = false;
    active.startedAtMs = null;
    active.phase = "study";
    active.durationSec =
      active.mode === "pomodoro"
        ? POMODORO_STUDY_MIN * 60
        : Math.max(1, Number(customEl.value) || 25) * 60;
    saveActiveTimer(active);
    renderFocusView(container, { settings });
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && active.running) {
      requestWakeLock();
      const status = computeTimerRemaining(active);
      if (clockEl) clockEl.textContent = formatClock(status.remainingSec);
      if (status.finished) onSessionFinish();
    }
  });
}
