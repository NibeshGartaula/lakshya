/**
 * Forest focus timer (Section 7.2).
 * - Pomodoro (25/5) and Free mode (custom minutes).
 * - Subject picker includes active back subjects so study time counts in stats, heatmap, and forest.
 * - Smooth, pleasant calm ambient audio generated offline via Web Audio API with volume control.
 * - Saves startedAt timestamp so elapsed time survives screen off / background tabs.
 * - Requests Screen Wake Lock while running and re-requests on visibilitychange.
 */

import { generateId, getStorage } from "../core/storage.js";
import { listSubjectsForStudy } from "../core/subjects.js";
import { getTodayIso } from "../core/dates.js";
import { buildForestSvg } from "../core/forest-svg.js";
import { escapeHtml } from "../core/ui.js";

export const POMODORO_STUDY_MIN = 25;
export const POMODORO_REST_MIN = 5;

const TIMER_KEY = "lakshya-active-timer";
let tickInterval = null;
let wakeLockSentinel = null;
let audioCtx = null;
let masterGain = null;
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

function setCalmAudioVolume(volume01) {
  if (masterGain && audioCtx) {
    const v = Math.max(0, Math.min(1, Number(volume01) || 0));
    masterGain.gain.setTargetAtTime(v * 0.45, audioCtx.currentTime, 0.15);
  }
}

/**
 * Create a smooth pink-noise buffer (much softer and warmer than white noise).
 */
function createPinkNoiseBuffer(ctx, seconds = 4) {
  const length = ctx.sampleRate * seconds;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const out = buffer.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
    b6 = white * 0.115926;
  }
  return buffer;
}

function startCalmAudio(kind, volume01 = 0.6) {
  stopCalmAudio();
  if (typeof AudioContext === "undefined" && typeof webkitAudioContext === "undefined") return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});

  masterGain = audioCtx.createGain();
  masterGain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
  masterGain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume01 * 0.45), audioCtx.currentTime + 0.8);
  masterGain.connect(audioCtx.destination);

  const stoppers = [];

  if (kind === "rain" || kind === "forest") {
    const src = audioCtx.createBufferSource();
    src.buffer = createPinkNoiseBuffer(audioCtx, 4);
    src.loop = true;

    const lowpass = audioCtx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = kind === "rain" ? 950 : 420;
    lowpass.Q.value = 0.6;

    // Very gentle slow breathing LFO on filter cutoff
    const lfo = audioCtx.createOscillator();
    const lfoGain = audioCtx.createGain();
    lfo.frequency.value = kind === "rain" ? 0.08 : 0.05;
    lfoGain.gain.value = kind === "rain" ? 180 : 120;
    lfo.connect(lfoGain);
    lfoGain.connect(lowpass.frequency);

    src.connect(lowpass);
    lowpass.connect(masterGain);
    src.start();
    lfo.start();

    stoppers.push(() => {
      src.stop();
      lfo.stop();
      src.disconnect();
      lfo.disconnect();
    });
  } else {
    // Warm ambient chord tones ("music" or "birds" gentle pad)
    const freqs = kind === "birds" ? [261.63, 329.63, 392.0] : [174.61, 220.0, 261.63, 329.63];
    const padFilter = audioCtx.createBiquadFilter();
    padFilter.type = "lowpass";
    padFilter.frequency.value = kind === "birds" ? 720 : 540;
    padFilter.connect(masterGain);

    for (let i = 0; i < freqs.length; i += 1) {
      const osc = audioCtx.createOscillator();
      osc.type = i % 2 === 0 ? "sine" : "triangle";
      osc.frequency.value = freqs[i];
      osc.detune.value = (i - 1) * 3;
      const g = audioCtx.createGain();
      g.gain.value = 0.14 / freqs.length;
      osc.connect(g);
      g.connect(padFilter);
      osc.start();
      stoppers.push(() => {
        osc.stop();
        osc.disconnect();
      });
    }

    if (kind === "birds") {
      // Soft occasional delicate bird-like chime notes
      const chirpTimer = setInterval(() => {
        if (!audioCtx || audioCtx.state !== "running") return;
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        const base = 1100 + Math.random() * 550;
        osc.type = "sine";
        osc.frequency.setValueAtTime(base, now);
        osc.frequency.exponentialRampToValueAtTime(base * 1.18, now + 0.09);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.035, now + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.25);
      }, 3200);
      stoppers.push(() => clearInterval(chirpTimer));
    }
  }

  audioStopFn = () => {
    for (const fn of stoppers) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
    try {
      masterGain?.disconnect();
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
    soundKind: "rain",
    volume: 0.6,
    running: false,
    startedAtMs: null,
  };
  if (typeof active.volume !== "number") active.volume = 0.6;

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
          <label for="focus-sound-toggle"><strong>Calm background sound</strong><br /><span class="field__hint">Smooth offline audio via Web Audio API</span></label>
          <input type="checkbox" id="focus-sound-toggle" ${active.soundOn ? "checked" : ""} />
        </div>

        <div class="field" style="text-align: left;">
          <select class="select" id="focus-sound-kind" aria-label="Calm sound choice">
            <option value="rain" ${active.soundKind === "rain" ? "selected" : ""}>Soft rain</option>
            <option value="forest" ${active.soundKind === "forest" ? "selected" : ""}>Forest breeze</option>
            <option value="birds" ${active.soundKind === "birds" ? "selected" : ""}>Morning pad & birds</option>
            <option value="music" ${active.soundKind === "music" ? "selected" : ""}>Gentle ambient tones</option>
          </select>
        </div>

        <div class="field" style="text-align: left;">
          <label class="field__label" for="focus-volume">Volume (<span id="focus-vol-label">${Math.round(active.volume * 100)}%</span>)</label>
          <input id="focus-volume" type="range" min="0" max="100" value="${Math.round(active.volume * 100)}" style="width: 100%; accent-color: var(--color-primary);" />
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
        <h2>Your Forest (${sessions.length} tree${sessions.length === 1 ? "" : "s"})</h2>
        <p class="card__meta">Every finished focus session plants a new tree on your island. Keep going to grow a lush forest.</p>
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
  const volInput = container.querySelector("#focus-volume");
  const volLabel = container.querySelector("#focus-vol-label");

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
    if (active.soundOn) startCalmAudio(active.soundKind, active.volume);
    else stopCalmAudio();
  });

  soundKind.addEventListener("change", () => {
    active.soundKind = soundKind.value;
    saveActiveTimer(active);
    if (active.soundOn) startCalmAudio(active.soundKind, active.volume);
  });

  volInput.addEventListener("input", () => {
    active.volume = Number(volInput.value) / 100;
    volLabel.textContent = `${Math.round(active.volume * 100)}%`;
    saveActiveTimer(active);
    setCalmAudioVolume(active.volume);
  });

  container.querySelector("#focus-start").addEventListener("click", async () => {
    if (active.running) return;
    active.running = true;
    active.startedAtMs = Date.now();
    saveActiveTimer(active);
    if (active.soundOn) startCalmAudio(active.soundKind, active.volume);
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
