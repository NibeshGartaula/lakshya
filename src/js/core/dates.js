/**
 * Offline English (AD) <-> Nepali Bikram Sambat (BS) date conversion.
 *
 * Lookup table covers BS 2000 to 2090 (1943-04-14 AD to 2034-04-13 AD),
 * sourced from the widely used open Nepali calendar dataset (2000-2090 BS).
 * Anchor: 2000-01-01 BS = 1943-04-14 AD (Wednesday).
 *
 * Note: BS month lengths for 2091-2100 BS vary by annual Panchang and are
 * intentionally omitted until verified against official Nepal calendar data.
 */

export const BS_MONTH_NAMES = [
  "Baishakh",
  "Jestha",
  "Ashadh",
  "Shrawan",
  "Bhadra",
  "Ashwin",
  "Kartik",
  "Mangsir",
  "Poush",
  "Magh",
  "Falgun",
  "Chaitra",
];

export const AD_MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export const BS_YEAR_START = 2000;
export const BS_YEAR_END = 2090;

// Days in each BS month [Baishakh ... Chaitra] for years 2000..2090 BS
export const BS_MONTH_DAYS = {
  2000: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2001: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2002: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2003: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2004: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2005: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2006: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2007: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2008: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 29, 31],
  2009: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2010: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2011: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2012: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  2013: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2014: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2015: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2016: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  2017: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2018: [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2019: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2020: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2021: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2022: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2023: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2024: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2025: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2026: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2027: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2028: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2029: [31, 31, 32, 31, 32, 30, 30, 29, 30, 29, 30, 30],
  2030: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2031: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2032: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2033: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2034: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2035: [30, 32, 31, 32, 31, 31, 29, 30, 30, 29, 29, 31],
  2036: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2037: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2038: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2039: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  2040: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2041: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2042: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2043: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  2044: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2045: [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2046: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2047: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2048: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2049: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2050: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2051: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2052: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2053: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2054: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2055: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2056: [31, 31, 32, 31, 32, 30, 30, 29, 30, 29, 30, 30],
  2057: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2058: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2059: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2060: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2061: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2062: [30, 32, 31, 32, 31, 31, 29, 30, 29, 30, 29, 31],
  2063: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2064: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2065: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2066: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 29, 31],
  2067: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2068: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2069: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2070: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  2071: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2072: [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2073: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2074: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2075: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2076: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2077: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2078: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2079: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2080: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2081: [31, 31, 32, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2082: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2083: [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
  2084: [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
  2085: [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  2086: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2087: [31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30],
  2088: [30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  2089: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2090: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
};

// Anchor: 1943-04-14 AD (UTC midnight) = 2000-01-01 BS
const ANCHOR_AD_UTC_MS = Date.UTC(1943, 3, 14);
const MS_PER_DAY = 86_400_000;

/**
 * Parse an ISO date string "YYYY-MM-DD" or Date into UTC midnight components.
 */
export function parseAdDate(input) {
  if (typeof input === "string") {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.trim());
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (
      dt.getUTCFullYear() !== year ||
      dt.getUTCMonth() + 1 !== month ||
      dt.getUTCDate() !== day
    ) {
      return null;
    }
    return { year, month, day, utcMs: dt.getTime() };
  }
  if (input instanceof Date && !Number.isNaN(input.getTime())) {
    const year = input.getFullYear();
    const month = input.getMonth() + 1;
    const day = input.getDate();
    return { year, month, day, utcMs: Date.UTC(year, month - 1, day) };
  }
  return null;
}

/**
 * Convert an English AD date to a Nepali BS date.
 * Returns { year, month (1-12), day (1-32), monthName } or null if invalid / out of range.
 */
export function adToBs(adInput) {
  const parsed = parseAdDate(adInput);
  if (!parsed) return null;

  let diffDays = Math.round((parsed.utcMs - ANCHOR_AD_UTC_MS) / MS_PER_DAY);
  if (diffDays < 0) return null;

  for (let year = BS_YEAR_START; year <= BS_YEAR_END; year += 1) {
    const months = BS_MONTH_DAYS[year];
    for (let m = 0; m < 12; m += 1) {
      const daysInMonth = months[m];
      if (diffDays < daysInMonth) {
        return {
          year,
          month: m + 1,
          day: diffDays + 1,
          monthName: BS_MONTH_NAMES[m],
        };
      }
      diffDays -= daysInMonth;
    }
  }
  return null;
}

/**
 * Convert a Nepali BS date (year, month 1-12, day 1-32) to ISO AD string "YYYY-MM-DD".
 * Returns null if invalid or out of range.
 */
export function bsToAd(bsYear, bsMonth, bsDay) {
  if (
    !Number.isInteger(bsYear) ||
    !Number.isInteger(bsMonth) ||
    !Number.isInteger(bsDay) ||
    bsYear < BS_YEAR_START ||
    bsYear > BS_YEAR_END ||
    bsMonth < 1 ||
    bsMonth > 12
  ) {
    return null;
  }
  const monthDays = BS_MONTH_DAYS[bsYear][bsMonth - 1];
  if (bsDay < 1 || bsDay > monthDays) return null;

  let totalDays = 0;
  for (let y = BS_YEAR_START; y < bsYear; y += 1) {
    for (let m = 0; m < 12; m += 1) {
      totalDays += BS_MONTH_DAYS[y][m];
    }
  }
  for (let m = 0; m < bsMonth - 1; m += 1) {
    totalDays += BS_MONTH_DAYS[bsYear][m];
  }
  totalDays += bsDay - 1;

  const ad = new Date(ANCHOR_AD_UTC_MS + totalDays * MS_PER_DAY);
  const y = ad.getUTCFullYear();
  const m = String(ad.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ad.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Format an AD date as "22 Dec 2026".
 */
export function formatAdDate(adInput) {
  const parsed = parseAdDate(adInput);
  if (!parsed) return "";
  return `${parsed.day} ${AD_MONTH_SHORT[parsed.month - 1]} ${parsed.year}`;
}

/**
 * Format a BS date (from AD input) as "7 Poush 2083".
 */
export function formatBsDate(adInput) {
  const bs = adToBs(adInput);
  if (!bs) return "";
  return `${bs.day} ${bs.monthName} ${bs.year}`;
}

/**
 * Return today's local date as "YYYY-MM-DD".
 */
export function getTodayIso(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Render an accessible date pair element (AD always shown; BS shown beneath when enabled).
 */
export function createDatePairElement(adInput, showNepaliDate = false) {
  const wrap = document.createElement("span");
  wrap.className = "date-pair";

  const adEl = document.createElement("span");
  adEl.className = "date-pair__ad";
  adEl.textContent = formatAdDate(adInput) || String(adInput || "");
  wrap.appendChild(adEl);

  if (showNepaliDate) {
    const bsText = formatBsDate(adInput);
    if (bsText) {
      const bsEl = document.createElement("span");
      bsEl.className = "date-pair__bs";
      bsEl.textContent = bsText;
      wrap.appendChild(bsEl);
    }
  }
  return wrap;
}
