/**
 * Foreground app-open time tracker for the Study Heatmap & Streak.
 * Counts seconds only while the app is visible and focused.
 * Flushes accumulated seconds every 20 seconds and on visibilitychange / pagehide.
 */

import { getStorage } from "./storage.js";
import { getTodayIso } from "./dates.js";

const FLUSH_INTERVAL_MS = 20000;

let activeStartMs = null;
let flushTimer = null;
let started = false;
let flushing = false;
let pendingSecondsByDate = new Map();

function isAppActive() {
  if (typeof document === "undefined") return false;
  if (document.visibilityState !== "visible") return false;
  if (typeof document.hasFocus === "function" && !document.hasFocus()) return false;
  return true;
}

function accumulateElapsed(nowMs = Date.now()) {
  if (activeStartMs === null) return;
  const elapsedSec = Math.floor((nowMs - activeStartMs) / 1000);
  if (elapsedSec <= 0) return;
  activeStartMs = nowMs;
  const todayIso = getTodayIso();
  pendingSecondsByDate.set(todayIso, (pendingSecondsByDate.get(todayIso) || 0) + elapsedSec);
}

/**
 * Pure helper: effective active minutes for a day record from studyMinutesByDay.
 * Preserves legacy `minutes` (from older focus sessions) while incorporating `activeSeconds`.
 */
export function getDayActiveMinutes(row) {
  if (!row) return 0;
  const legacyMin = Number(row.minutes) || 0;
  const activeSec = Number(row.activeSeconds) || 0;
  if (activeSec <= 0) return Math.max(0, legacyMin);
  // Any positive tracked app time (>= 1s) counts as at least 1 minute so the day turns lightest green
  const activeMin = Math.max(1, Math.floor(activeSec / 60));
  return Math.max(legacyMin, activeMin);
}

export async function flushAppActiveTime(storage = getStorage()) {
  if (flushing) return;
  accumulateElapsed();
  if (pendingSecondsByDate.size === 0) return;

  flushing = true;
  const batch = [...pendingSecondsByDate.entries()];
  pendingSecondsByDate.clear();

  try {
    for (const [dateIso, deltaSec] of batch) {
      if (deltaSec <= 0) continue;
      const existing = await storage.get("studyMinutesByDay", dateIso);
      const nextActiveSeconds = (Number(existing?.activeSeconds) || 0) + deltaSec;
      const nextMinutes = Math.max(
        Number(existing?.minutes) || 0,
        Math.max(1, Math.floor(nextActiveSeconds / 60))
      );
      await storage.put("studyMinutesByDay", {
        ...(existing || {}),
        id: dateIso,
        activeSeconds: nextActiveSeconds,
        minutes: nextMinutes,
        bySubject: existing?.bySubject || {},
      });
    }
  } catch {
    // Re-queue unsaved seconds so nothing is lost
    for (const [dateIso, deltaSec] of batch) {
      pendingSecondsByDate.set(dateIso, (pendingSecondsByDate.get(dateIso) || 0) + deltaSec);
    }
  } finally {
    flushing = false;
  }
}

function handleResume() {
  if (isAppActive() && activeStartMs === null) {
    activeStartMs = Date.now();
  }
}

function handlePauseAndFlush() {
  accumulateElapsed();
  activeStartMs = null;
  flushAppActiveTime();
}

export function startAppTimeTracker() {
  if (started || typeof document === "undefined" || typeof window === "undefined") return;
  started = true;

  if (isAppActive()) {
    activeStartMs = Date.now();
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      handleResume();
    } else {
      handlePauseAndFlush();
    }
  });

  window.addEventListener("focus", handleResume);
  window.addEventListener("blur", handlePauseAndFlush);
  window.addEventListener("pagehide", handlePauseAndFlush);
  window.addEventListener("beforeunload", handlePauseAndFlush);

  flushTimer = setInterval(() => {
    if (isAppActive()) {
      flushAppActiveTime();
    }
  }, FLUSH_INTERVAL_MS);
}

export function stopAppTimeTracker() {
  if (flushTimer) {
    clearInterval(flushTimer);
    flushTimer = null;
  }
  handlePauseAndFlush();
  started = false;
}
