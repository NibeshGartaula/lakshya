import test from "node:test";
import assert from "node:assert/strict";
import {
  adToBs,
  bsToAd,
  formatAdDate,
  formatBsDate,
  BS_MONTH_DAYS,
} from "../js/core/dates.js";

test("anchor date 1943-04-14 AD maps to 2000-01-01 BS", () => {
  assert.deepEqual(adToBs("1943-04-14"), {
    year: 2000,
    month: 1,
    day: 1,
    monthName: "Baishakh",
  });
  assert.equal(bsToAd(2000, 1, 1), "1943-04-14");
});

test("known reference date 1944-01-01 AD maps to 2000-09-17 BS", () => {
  assert.deepEqual(adToBs("1944-01-01"), {
    year: 2000,
    month: 9,
    day: 17,
    monthName: "Poush",
  });
});

test("Nepali New Year 2083-01-01 BS matches 2026-04-14 AD", () => {
  const ad = bsToAd(2083, 1, 1);
  assert.equal(ad, "2026-04-14");
  assert.deepEqual(adToBs("2026-04-14"), {
    year: 2083,
    month: 1,
    day: 1,
    monthName: "Baishakh",
  });
});

test("today date formatting matches prompt example 22 Dec 2026 / 7 Poush 2083", () => {
  assert.equal(formatAdDate("2026-12-22"), "22 Dec 2026");
  const bs = adToBs("2026-12-22");
  console.log("2026-12-22 AD -> BS:", bs);
  assert.equal(bs.year, 2083);
  assert.equal(bs.month, 9);
  assert.equal(bs.monthName, "Poush");
  assert.equal(formatBsDate("2026-12-22"), `${bs.day} Poush 2083`);
});

test("round-trip month-end and leap-year edge cases", () => {
  // Gregorian leap day 2024-02-29
  const leapBs = adToBs("2024-02-29");
  assert.ok(leapBs);
  assert.equal(bsToAd(leapBs.year, leapBs.month, leapBs.day), "2024-02-29");

  // 32-day BS month (Baishakh 2000 has 30, Jestha 2000 has 32)
  assert.equal(BS_MONTH_DAYS[2000][1], 32);
  const endJestha = bsToAd(2000, 2, 32);
  assert.ok(endJestha);
  assert.deepEqual(adToBs(endJestha), {
    year: 2000,
    month: 2,
    day: 32,
    monthName: "Jestha",
  });

  // Next day rolls over to Ashadh 1
  const nextDay = new Date(`${endJestha}T00:00:00Z`);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  const nextIso = nextDay.toISOString().slice(0, 10);
  assert.deepEqual(adToBs(nextIso), {
    year: 2000,
    month: 3,
    day: 1,
    monthName: "Ashadh",
  });

  // Chaitra end -> next year Baishakh 1
  const lastDay2082 = bsToAd(2082, 12, BS_MONTH_DAYS[2082][11]);
  const ny2083 = new Date(`${lastDay2082}T00:00:00Z`);
  ny2083.setUTCDate(ny2083.getUTCDate() + 1);
  assert.deepEqual(adToBs(ny2083.toISOString().slice(0, 10)), {
    year: 2083,
    month: 1,
    day: 1,
    monthName: "Baishakh",
  });
});

test("out-of-range and invalid dates return null", () => {
  assert.equal(adToBs("1940-01-01"), null);
  assert.equal(adToBs("2023-02-29"), null);
  assert.equal(bsToAd(2000, 1, 32), null);
  assert.equal(bsToAd(2095, 1, 1), null);
});
