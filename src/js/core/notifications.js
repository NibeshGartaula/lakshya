/**
 * On-device Notification layer with Study Time Window enforcement.
 * Never sends data to any server.
 */

export const BROWSER_LIMIT_NOTICE =
  "Reminders are created on your device with no server. Browsers limit background reminders when an app is closed, so reminders work best when Lakshya is installed to your home screen and opened regularly. If your screen turns off, the browser may pause timers and audio—Lakshya recalculates elapsed time from the saved start time when you come back.";

/**
 * Parse "HH:MM" into minutes since midnight (0..1439).
 */
export function parseTimeToMinutes(timeStr) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(timeStr || "").trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * Return true only if `date` falls inside [startStr, endStr).
 * Strictly never returns true after the window ends.
 */
export function isWithinStudyWindow(date, startStr = "18:00", endStr = "22:00") {
  const start = parseTimeToMinutes(startStr);
  const end = parseTimeToMinutes(endStr);
  if (start === null || end === null || start === end) return false;

  const current = date.getHours() * 60 + date.getMinutes();
  if (start < end) {
    return current >= start && current < end;
  }
  // Overnight window (e.g. 21:00 to 01:00)
  return current >= start || current < end;
}

export function getNotificationPermission() {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

export async function requestNotificationPermission() {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission === "granted") return "granted";
  return Notification.requestPermission();
}

/**
 * Show a notification ONLY if enabled and inside the student's study time window.
 */
export function sendStudyReminder({ title, body, settings, now = new Date(), tag = "lakshya-reminder" }) {
  if (!settings || !settings.notificationsEnabled) {
    return { sent: false, reason: "disabled" };
  }
  if (!isWithinStudyWindow(now, settings.studyWindowStart, settings.studyWindowEnd)) {
    return { sent: false, reason: "outside_study_window" };
  }
  if (typeof Notification === "undefined") {
    return { sent: false, reason: "unsupported" };
  }
  if (Notification.permission !== "granted") {
    return { sent: false, reason: "permission_not_granted" };
  }

  new Notification(title, {
    body,
    tag,
    icon: "./assets/icons/icon-192.svg",
  });
  return { sent: true, reason: "ok" };
}
