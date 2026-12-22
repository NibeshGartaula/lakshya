/**
 * Safe PWA Full Refresh & Auto Refresh helpers.
 * Unregisters service workers and clears Cache Storage ONLY.
 * NEVER touches localStorage, IndexedDB, or any user data.
 */

export const LAST_REFRESH_KEY = "lakshya-last-full-refresh";
export const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;
export const ONE_MONTH_MS = 30 * 24 * 60 * 60 * 1000;

export function getLastFullRefreshAt() {
  try {
    const raw = localStorage.getItem(LAST_REFRESH_KEY);
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

export function setLastFullRefreshAt(ts = Date.now()) {
  try {
    localStorage.setItem(LAST_REFRESH_KEY, String(ts));
  } catch {
    // ignore
  }
}

/**
 * Determine whether an automatic full refresh is due based on mode:
 * - "default": hidden 2-day default
 * - "month": 30-day interval
 * - "off": never auto-refresh
 */
export function shouldAutoRefresh(autoRefreshMode = "default", lastRefreshAt = 0, nowMs = Date.now()) {
  if (autoRefreshMode === "off") return false;
  if (!lastRefreshAt || lastRefreshAt <= 0) return false; // Wait one interval after first timestamping
  const intervalMs = autoRefreshMode === "month" ? ONE_MONTH_MS : TWO_DAYS_MS;
  return nowMs - lastRefreshAt >= intervalMs;
}

/**
 * Unregister all service workers and clear Cache Storage without touching user data.
 */
export async function clearAppCachesOnly() {
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister()));
    } catch {
      // ignore
    }
  }
  if (typeof caches !== "undefined") {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    } catch {
      // ignore
    }
  }
  setLastFullRefreshAt(Date.now());
}

/**
 * Full safe refresh: clear SW + Cache Storage, then reload bypassing cache.
 */
export async function performFullRefresh() {
  await clearAppCachesOnly();
  if (typeof window !== "undefined" && window.location) {
    const url = new URL(window.location.href);
    url.searchParams.set("_refresh", String(Date.now()));
    window.location.replace(url.toString());
  }
}

/**
 * Check on app startup whether an automatic full refresh should run.
 * Only runs when online so offline usage is never disrupted.
 */
export async function checkAutoRefreshOnStart(autoRefreshMode = "default") {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  const last = getLastFullRefreshAt();
  if (!last) {
    setLastFullRefreshAt(Date.now());
    return false;
  }
  if (!shouldAutoRefresh(autoRefreshMode, last)) return false;
  await performFullRefresh();
  return true;
}
