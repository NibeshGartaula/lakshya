/**
 * Forest focus timer:
 * - Separate tree type per subject (15 distinct types, stable assignment)
 * - Tabs: Overall Study (default), each subject (normal & active Back Exam), Extra (last)
 * - Extra tab checkbox: "Show Extra trees in Overall Study" (unticked by default)
 * - Gradual tree growth over the session (weed -> sprout -> stem -> shrub -> sapling -> full tree)
 * - Red "Give Up" button only while running (no Cancel/Restart while active)
 * - Every stopped session is saved once at the stage it reached
 * - Smooth calm ambient audio generated offline via Web Audio API with volume control
 */

import { generateId, getSettings, getStorage, saveSettings } from "../core/storage.js";
import { listSubjectsForStudy } from "../core/subjects.js";
import { getTodayIso } from "../core/dates.js";
import {
  EXTRA_SUBJECT_ID,
  EXTRA_TREE_TYPE,
  OVERALL_VIEW_ID,
  TREE_TYPE_NAMES,
  buildForestSvg,
  ensureSubjectTreeAssignments,
  getForestSessionsForView,
  getGrowthStage,
  getStageLabel,
} from "../core/forest-svg.js";
import { escapeHtml } from "../core/ui.js";

export const POMODORO_STUDY_MIN = 25;
export const POMODORO_REST_MIN = 5;

const TIMER_KEY = "lakshya-active-timer";
let tickInterval = null;
let wakeLockSentinel = null;
let audioCtx = null;
let masterGain = null;
let audioStopFn = null;
let selectedTab = OVERALL_VIEW_ID;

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

/**
 * Persist a focus session ONCE at the growth stage it reached.
 */
async function saveFocusPlantSession(
  { sessionId, subjectId, elapsedSec, targetSec, treeType },
  storage = getStorage()
) {
  const id = sessionId || generateId("foc");
  const existing = await storage.get("focusSessions", id);
  if (existing) return existing; // Prevent duplicate saves for the same attempt

  const safeElapsed = Math.max(0, Math.round(elapsedSec));
  const safeTarget = Math.max(60, Math.round(targetSec || POMODORO_STUDY_MIN * 60));
  const stage = getGrowthStage(safeElapsed, safeTarget);
  const minutes = Math.max(1, Math.round(safeElapsed / 60));
  const todayIso = getTodayIso();

  const record = {
    id,
    dateIso: todayIso,
    subjectId: subjectId || EXTRA_SUBJECT_ID,
    minutes,
    elapsedSec: safeElapsed,
    targetSec: safeTarget,
    stage,
    treeType,
    completedAt: new Date().toISOString(),
  };
  await storage.put("focusSessions", record);

  // Also record bySubject minutes in studyMinutesByDay without erasing foreground activeSeconds
  const existingDay = await storage.get("studyMinutesByDay", todayIso);
  const nextMinutes = Math.max(Number(existingDay?.minutes) || 0, minutes);
  const bySubject = { ...(existingDay?.bySubject || {}) };
  const key = subjectId || EXTRA_SUBJECT_ID;
  bySubject[key] = (bySubject[key] || 0) + minutes;
  await storage.put("studyMinutesByDay", {
    ...(existingDay || {}),
    id: todayIso,
    minutes: nextMinutes,
    activeSeconds: Number(existingDay?.activeSeconds) || 0,
    bySubject,
  });

  return record;
}

export async function renderFocusView(container, ctx = {}) {
  const storage = getStorage();
  const [freshSettings, subjects, sessions] = await Promise.all([
    getSettings(storage),
    listSubjectsForStudy(true, storage),
    storage.getAll("focusSessions"),
  ]);

  // Ensure every subject has a stable assigned tree type (0..14)
  const { treeMap, changed } = ensureSubjectTreeAssignments(subjects, freshSettings.subjectTreeMap);
  let currentSettings = freshSettings;
  if (changed) {
    currentSettings = await saveSettings({ subjectTreeMap: treeMap }, storage);
    if (ctx.onSettingsChange) ctx.onSettingsChange(currentSettings);
  }

  let active = loadActiveTimer() || {
    mode: "pomodoro",
    phase: "study",
    durationSec: POMODORO_STUDY_MIN * 60,
    subjectId: subjects[0]?.id || EXTRA_SUBJECT_ID,
    soundOn: false,
    soundKind: "rain",
    volume: 0.6,
    running: false,
    startedAtMs: null,
    sessionId: null,
  };
  if (typeof active.volume !== "number") active.volume = 0.6;
  if (!active.subjectId) active.subjectId = subjects[0]?.id || EXTRA_SUBJECT_ID;

  // Keep selectedTab valid if a subject was removed
  const validSubjectIds = new Set(subjects.map((s) => s.id));
  if (
    selectedTab !== OVERALL_VIEW_ID &&
    selectedTab !== EXTRA_SUBJECT_ID &&
    !validSubjectIds.has(selectedTab)
  ) {
    selectedTab = OVERALL_VIEW_ID;
  }

  // Determine which subject a new timer started from this tab belongs to
  const effectiveTimerSubjectId =
    active.running
      ? active.subjectId
      : selectedTab === EXTRA_SUBJECT_ID
        ? EXTRA_SUBJECT_ID
        : selectedTab === OVERALL_VIEW_ID
          ? (validSubjectIds.has(active.subjectId) ? active.subjectId : subjects[0]?.id || EXTRA_SUBJECT_ID)
          : selectedTab;

  const timerTreeType =
    effectiveTimerSubjectId === EXTRA_SUBJECT_ID
      ? EXTRA_TREE_TYPE
      : treeMap[effectiveTimerSubjectId] ?? 0;

  const forestSessions = getForestSessionsForView(sessions, {
    view: selectedTab,
    treeMap,
    showExtraInOverall: Boolean(currentSettings.showExtraInOverall),
  });

  const liveStatus = computeTimerRemaining(active);
  const liveStage = active.running && active.phase === "study"
    ? getGrowthStage(liveStatus.elapsedSec, active.durationSec)
    : null;

  const shouldShowLiveInCurrentTab =
    active.running &&
    active.phase === "study" &&
    (selectedTab === OVERALL_VIEW_ID
      ? active.subjectId !== EXTRA_SUBJECT_ID || Boolean(currentSettings.showExtraInOverall)
      : selectedTab === active.subjectId);

  const forestItemsToRender = shouldShowLiveInCurrentTab
    ? [...forestSessions, { treeType: timerTreeType, stage: liveStage, isLive: true }]
    : forestSessions;

  const wakeSupported = typeof navigator !== "undefined" && "wakeLock" in navigator;
  const activeTabLabel =
    selectedTab === OVERALL_VIEW_ID
      ? "Overall Study"
      : selectedTab === EXTRA_SUBJECT_ID
        ? "Extra"
        : subjects.find((s) => s.id === selectedTab)?.name || "Subject";

  const selectedTreeTypeName =
    selectedTab === EXTRA_SUBJECT_ID
      ? TREE_TYPE_NAMES[EXTRA_TREE_TYPE]
      : selectedTab !== OVERALL_VIEW_ID
        ? TREE_TYPE_NAMES[treeMap[selectedTab] ?? 0]
        : null;

  container.innerHTML = `
    <div class="card focus-tabs-card" style="margin-bottom: 1rem;">
      <div class="row-actions" role="tablist" aria-label="Study forest tabs" style="overflow-x: auto; flex-wrap: nowrap; padding-bottom: 0.25rem;">
        <button type="button" role="tab" aria-selected="${selectedTab === OVERALL_VIEW_ID}" class="btn btn--sm ${selectedTab === OVERALL_VIEW_ID ? "btn--primary" : ""}" data-tab="${OVERALL_VIEW_ID}" style="white-space: nowrap;">
          Overall Study
        </button>
        ${subjects
          .map(
            (s) => `
          <button type="button" role="tab" aria-selected="${selectedTab === s.id}" class="btn btn--sm ${selectedTab === s.id ? "btn--primary" : ""}" data-tab="${escapeHtml(s.id)}" style="white-space: nowrap;">
            ${escapeHtml(s.name)}${s.isBack ? " (Back)" : ""}
          </button>`
          )
          .join("")}
        <button type="button" role="tab" aria-selected="${selectedTab === EXTRA_SUBJECT_ID}" class="btn btn--sm ${selectedTab === EXTRA_SUBJECT_ID ? "btn--primary" : ""}" data-tab="${EXTRA_SUBJECT_ID}" style="white-space: nowrap;">
          Extra
        </button>
      </div>
    </div>

    <div class="split-grid">
      <section class="card" style="text-align: center;">
        <div class="field focus-mobile-subject">
          <label class="field__label" for="focus-mobile-subject-select">Subject</label>
          <select class="select" id="focus-mobile-subject-select" aria-label="Subject">
            <option value="${OVERALL_VIEW_ID}" ${selectedTab === OVERALL_VIEW_ID ? "selected" : ""}>Overall Study</option>
            ${subjects
              .map(
                (s) => `<option value="${escapeHtml(s.id)}" ${selectedTab === s.id ? "selected" : ""}>${escapeHtml(s.name)}${s.isBack ? " (Back)" : ""}</option>`
              )
              .join("")}
            <option value="${EXTRA_SUBJECT_ID}" ${selectedTab === EXTRA_SUBJECT_ID ? "selected" : ""}>Extra</option>
          </select>
        </div>
        <p class="card__title">${active.phase === "rest" ? "Rest time" : "Focus session"}</p>
        <p class="card__value" id="focus-clock" style="font-size: 3rem; font-variant-numeric: tabular-nums;">${formatClock(liveStatus.remainingSec)}</p>
        <p class="field__hint" id="focus-stage-label" style="margin-top: -0.25rem;">
          ${liveStage ? `Growing: ${escapeHtml(getStageLabel(liveStage))}` : `Ready to plant: ${escapeHtml(TREE_TYPE_NAMES[timerTreeType] || "Tree")}`}
        </p>

        ${
          !active.running
            ? `
          <div class="row-actions" style="justify-content: center; margin: 1rem 0;">
            <select class="select" id="focus-mode" style="max-width: 170px;" aria-label="Timer mode">
              <option value="pomodoro" ${active.mode === "pomodoro" ? "selected" : ""}>Pomodoro (25/5)</option>
              <option value="free" ${active.mode === "free" ? "selected" : ""}>Free mode</option>
            </select>
            <input class="input" id="focus-custom-min" type="number" min="1" max="180" value="${Math.round(active.durationSec / 60)}" style="max-width: 90px; display: ${active.mode === "free" ? "inline-flex" : "none"};" aria-label="Custom minutes" />
          </div>

          ${
            selectedTab === OVERALL_VIEW_ID && subjects.length
              ? `
            <div class="field focus-desktop-subject" style="text-align: left;">
              <label class="field__label" for="focus-subject">Subject</label>
              <select class="select" id="focus-subject">
                ${subjects.map((s) => `<option value="${escapeHtml(s.id)}" ${effectiveTimerSubjectId === s.id ? "selected" : ""}>${escapeHtml(s.name)}${s.isBack ? " (Back)" : ""} — ${escapeHtml(TREE_TYPE_NAMES[treeMap[s.id] ?? 0])}</option>`).join("")}
              </select>
            </div>`
              : ""
          }
          `
            : `<p class="card__meta" style="margin: 0.75rem 0;">Studying: <strong>${
                active.subjectId === EXTRA_SUBJECT_ID
                  ? "Extra"
                  : escapeHtml(subjects.find((s) => s.id === active.subjectId)?.name || "Subject")
              }</strong></p>`
        }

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
          ${
            active.running
              ? `<button type="button" class="btn btn--danger" id="focus-give-up" style="background: #c62828; border-color: #c62828; color: #ffffff;">Give Up</button>`
              : `<button type="button" class="btn btn--primary" id="focus-start">Start</button>`
          }
        </div>

        ${
          !wakeSupported
            ? `<p class="field__hint" style="margin-top: 0.75rem;">This browser does not support Screen Wake Lock, so your screen may dim. Elapsed time is still saved accurately.</p>`
            : ""
        }
      </section>

      <section class="card">
        <h2>${escapeHtml(activeTabLabel)} Forest</h2>
        <p class="card__meta">
          ${
            selectedTreeTypeName
              ? `Tree type: <strong>${escapeHtml(selectedTreeTypeName)}</strong> · ${forestSessions.length} plant${forestSessions.length === 1 ? "" : "s"} saved.`
              : `Combined forest across your subjects · ${forestSessions.length} plant${forestSessions.length === 1 ? "" : "s"}.`
          }
        </p>
        <div id="focus-forest-wrap">${buildForestSvg(forestItemsToRender)}</div>
        ${
          selectedTab === EXTRA_SUBJECT_ID
            ? `
          <div class="switch-row" style="margin-top: 0.75rem; border-top: 1px solid var(--color-border); padding-top: 0.75rem;">
            <label for="opt-extra-in-overall"><strong>Show Extra trees in Overall Study</strong></label>
            <input type="checkbox" id="opt-extra-in-overall" ${currentSettings.showExtraInOverall ? "checked" : ""} />
          </div>`
            : ""
        }
      </section>
    </div>
  `;

  const clockEl = container.querySelector("#focus-clock");
  const stageLabelEl = container.querySelector("#focus-stage-label");
  const forestWrapEl = container.querySelector("#focus-forest-wrap");
  const modeEl = container.querySelector("#focus-mode");
  const customEl = container.querySelector("#focus-custom-min");
  const subjectEl = container.querySelector("#focus-subject");
  const mobileSubjectEl = container.querySelector("#focus-mobile-subject-select");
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

  function updateLiveVisuals(status) {
    if (clockEl) clockEl.textContent = formatClock(status.remainingSec);
    if (active.running && active.phase === "study") {
      const stage = getGrowthStage(status.elapsedSec, active.durationSec);
      if (stageLabelEl) stageLabelEl.textContent = `Growing: ${getStageLabel(stage)}`;
      if (forestWrapEl && shouldShowLiveInCurrentTab) {
        forestWrapEl.innerHTML = buildForestSvg([
          ...forestSessions,
          { treeType: timerTreeType, stage, isLive: true },
        ]);
      }
    }
  }

  async function finalizeCurrentSession(elapsedSec) {
    clearTicker();
    stopCalmAudio();
    await releaseWakeLock();

    const finishedFull = elapsedSec >= active.durationSec;
    if (active.phase === "study") {
      const treeType =
        active.subjectId === EXTRA_SUBJECT_ID
          ? EXTRA_TREE_TYPE
          : treeMap[active.subjectId] ?? 0;
      const saved = await saveFocusPlantSession(
        {
          sessionId: active.sessionId || generateId("foc"),
          subjectId: active.subjectId,
          elapsedSec,
          targetSec: active.durationSec,
          treeType,
        },
        storage
      );

      active = {
        ...active,
        phase: finishedFull && active.mode === "pomodoro" ? "rest" : "study",
        durationSec:
          finishedFull && active.mode === "pomodoro"
            ? POMODORO_REST_MIN * 60
            : POMODORO_STUDY_MIN * 60,
        running: false,
        startedAtMs: null,
        sessionId: null,
      };
      saveActiveTimer(active);

      if (finishedFull) {
        alert("Focus session complete! A full-grown tree was planted in your forest.");
      } else {
        alert(`Session ended. Saved as: ${getStageLabel(saved.stage)}.`);
      }
    } else {
      active = {
        ...active,
        phase: "study",
        durationSec: POMODORO_STUDY_MIN * 60,
        running: false,
        startedAtMs: null,
        sessionId: null,
      };
      saveActiveTimer(active);
      alert("Rest finished! Ready for the next session.");
    }
    renderFocusView(container, ctx);
  }

  function startTicker() {
    clearTicker();
    tickInterval = setInterval(() => {
      const status = computeTimerRemaining(active);
      updateLiveVisuals(status);
      if (status.finished) {
        finalizeCurrentSession(active.durationSec);
      }
    }, 1000);
  }

  if (active.running) {
    startTicker();
    requestWakeLock();
  }

  // Tab switching (shared by desktop tabs and mobile Subject dropdown)
  function selectForestTab(nextTab) {
    selectedTab = nextTab;
    if (!active.running && selectedTab !== OVERALL_VIEW_ID) {
      active.subjectId = selectedTab;
      saveActiveTimer(active);
    }
    renderFocusView(container, ctx);
  }

  container.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => selectForestTab(btn.dataset.tab));
  });

  if (mobileSubjectEl) {
    mobileSubjectEl.addEventListener("change", () => selectForestTab(mobileSubjectEl.value));
  }

  const extraOverallToggle = container.querySelector("#opt-extra-in-overall");
  if (extraOverallToggle) {
    extraOverallToggle.addEventListener("change", async (e) => {
      currentSettings = await saveSettings({ showExtraInOverall: e.target.checked }, storage);
      if (ctx.onSettingsChange) ctx.onSettingsChange(currentSettings);
    });
  }

  if (modeEl) {
    modeEl.addEventListener("change", () => {
      active.mode = modeEl.value;
      if (customEl) customEl.style.display = active.mode === "free" ? "inline-flex" : "none";
      if (!active.running) {
        active.phase = "study";
        active.durationSec =
          active.mode === "pomodoro"
            ? POMODORO_STUDY_MIN * 60
            : Math.max(1, Number(customEl?.value) || 25) * 60;
        if (clockEl) clockEl.textContent = formatClock(active.durationSec);
        saveActiveTimer(active);
      }
    });
  }

  if (customEl) {
    customEl.addEventListener("change", () => {
      if (!active.running && active.mode === "free") {
        active.durationSec = Math.max(1, Number(customEl.value) || 25) * 60;
        if (clockEl) clockEl.textContent = formatClock(active.durationSec);
        saveActiveTimer(active);
      }
    });
  }

  if (subjectEl) {
    subjectEl.addEventListener("change", () => {
      active.subjectId = subjectEl.value;
      saveActiveTimer(active);
      renderFocusView(container, ctx);
    });
  }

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

  const startBtn = container.querySelector("#focus-start");
  if (startBtn) {
    startBtn.addEventListener("click", async () => {
      if (active.running) return;
      active.subjectId = effectiveTimerSubjectId;
      active.running = true;
      active.startedAtMs = Date.now();
      active.sessionId = generateId("foc");
      saveActiveTimer(active);
      if (active.soundOn) startCalmAudio(active.soundKind, active.volume);
      await requestWakeLock();
      renderFocusView(container, ctx);
    });
  }

  const giveUpBtn = container.querySelector("#focus-give-up");
  if (giveUpBtn) {
    giveUpBtn.addEventListener("click", async () => {
      const status = computeTimerRemaining(active);
      await finalizeCurrentSession(status.elapsedSec);
    });
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && active.running) {
      requestWakeLock();
      const status = computeTimerRemaining(active);
      updateLiveVisuals(status);
      if (status.finished) finalizeCurrentSession(active.durationSec);
    }
  });
}
