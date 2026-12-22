import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { FIREBASE_CONFIG, SYNC_STORE_NAMES, getCloudSyncState } from "../js/core/cloud-sync.js";
import { STORE_NAMES } from "../js/core/storage.js";

test("cloud-sync config uses the configured Firebase project", () => {
  assert.equal(FIREBASE_CONFIG.projectId, "lakshya-bacb9");
  assert.equal(FIREBASE_CONFIG.authDomain, "lakshya-bacb9.firebaseapp.com");
});

test("SYNC_STORE_NAMES includes all JSON stores and excludes binary pastPapers", () => {
  assert.equal(SYNC_STORE_NAMES.includes("pastPapers"), false);
  assert.equal(SYNC_STORE_NAMES.length, STORE_NAMES.length - 1);
  assert.equal(SYNC_STORE_NAMES.includes("subjects"), true);
  assert.equal(SYNC_STORE_NAMES.includes("assignments"), true);
  assert.equal(SYNC_STORE_NAMES.includes("syllabus"), true);
});

test("getCloudSyncState starts safely signed out without crashing offline", () => {
  const s = getCloudSyncState();
  assert.equal(s.user, null);
  assert.equal(typeof s.message, "string");
});

test("sw.js bypasses cross-origin requests and Firebase /__/ auth paths", () => {
  const sw = fs.readFileSync(new URL("../../sw.js", import.meta.url), "utf8");
  assert.match(sw, /url\.origin\s*!==\s*self\.location\.origin/);
  assert.match(sw, /url\.pathname\.startsWith\("\/__\/"\)/);
  assert.match(sw, /"\.\/src\/js\/core\/cloud-sync\.js"/);
});
