import test from "node:test";
import assert from "node:assert/strict";
import {
  isWithinStudyWindow,
  sendStudyReminder,
} from "../js/core/notifications.js";

test("isWithinStudyWindow allows inside window and blocks outside", () => {
  const at1759 = new Date(2026, 11, 22, 17, 59);
  const at1800 = new Date(2026, 11, 22, 18, 0);
  const at2159 = new Date(2026, 11, 22, 21, 59);
  const at2200 = new Date(2026, 11, 22, 22, 0);

  assert.equal(isWithinStudyWindow(at1759, "18:00", "22:00"), false);
  assert.equal(isWithinStudyWindow(at1800, "18:00", "22:00"), true);
  assert.equal(isWithinStudyWindow(at2159, "18:00", "22:00"), true);
  assert.equal(isWithinStudyWindow(at2200, "18:00", "22:00"), false);
});

test("isWithinStudyWindow supports overnight window", () => {
  const at2330 = new Date(2026, 11, 22, 23, 30);
  const at0030 = new Date(2026, 11, 23, 0, 30);
  const at0200 = new Date(2026, 11, 23, 2, 0);

  assert.equal(isWithinStudyWindow(at2330, "22:00", "01:00"), true);
  assert.equal(isWithinStudyWindow(at0030, "22:00", "01:00"), true);
  assert.equal(isWithinStudyWindow(at0200, "22:00", "01:00"), false);
});

test("sendStudyReminder refuses to send outside the window or when disabled", () => {
  const outside = new Date(2026, 11, 22, 23, 0);
  const resOutside = sendStudyReminder({
    title: "Revise",
    body: "Check syllabus",
    settings: {
      notificationsEnabled: true,
      studyWindowStart: "18:00",
      studyWindowEnd: "22:00",
    },
    now: outside,
  });
  assert.equal(resOutside.sent, false);
  assert.equal(resOutside.reason, "outside_study_window");

  const resDisabled = sendStudyReminder({
    title: "Revise",
    body: "Check syllabus",
    settings: {
      notificationsEnabled: false,
      studyWindowStart: "18:00",
      studyWindowEnd: "22:00",
    },
    now: new Date(2026, 11, 22, 19, 0),
  });
  assert.equal(resDisabled.sent, false);
  assert.equal(resDisabled.reason, "disabled");
});
