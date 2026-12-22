import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildForestSvg } from "../js/core/forest-svg.js";
import { lookupGradeByGpa, calculateWeightedGpa } from "../js/features/gpa.js";

const scalesData = JSON.parse(
  fs.readFileSync(path.resolve("data/grading-scales.json"), "utf8")
);
const nebScale = scalesData.scales.find((s) => s.id === "nepal-neb-see");
const tuFomScale = scalesData.scales.find((s) => s.id === "nepal-tu-fom");

test("buildForestSvg shows empty message cleanly above the island", () => {
  const svg = buildForestSvg(0);
  assert.match(svg, /Finish a focus session to plant your first tree/);
  // Text should sit above the island ellipse (y="52" < ry/cy around 116)
  assert.match(svg, /y="52"[^>]*>Finish a focus session to plant your first tree</);
});

test("buildForestSvg grows one tree per session without capping at 30", () => {
  const svg5 = buildForestSvg(5);
  const svg40 = buildForestSvg(40);
  assert.match(svg5, /with 5 trees/);
  assert.match(svg40, /with 40 trees/);
  // Each tree emits a ground shadow ellipse with fill="rgba(31,42,34,0.12)"
  const shadows5 = (svg5.match(/rgba\(31,42,34,0\.12\)/g) || []).length;
  const shadows40 = (svg40.match(/rgba\(31,42,34,0\.12\)/g) || []).length;
  assert.equal(shadows5, 5);
  assert.equal(shadows40, 40);
});

test("lookupGradeByGpa maps direct GPA values to official NEB/SEE GPA bands", () => {
  assert.equal(lookupGradeByGpa(nebScale, 4.0)?.grade, "A+");
  assert.equal(lookupGradeByGpa(nebScale, 3.61)?.grade, "A+");
  assert.equal(lookupGradeByGpa(nebScale, 3.6)?.grade, "A");
  assert.equal(lookupGradeByGpa(nebScale, 3.21)?.grade, "A");
  assert.equal(lookupGradeByGpa(nebScale, 3.2)?.grade, "B+");
  assert.equal(lookupGradeByGpa(nebScale, 3.01)?.grade, "B+");
  assert.equal(lookupGradeByGpa(nebScale, 2.81)?.grade, "B+");
  assert.equal(lookupGradeByGpa(nebScale, 2.8)?.grade, "B");
  assert.equal(lookupGradeByGpa(nebScale, 2.41)?.grade, "B");
  assert.equal(lookupGradeByGpa(nebScale, 2.01)?.grade, "C+");
  assert.equal(lookupGradeByGpa(nebScale, 1.61)?.grade, "C");
  assert.equal(lookupGradeByGpa(nebScale, 1.21)?.grade, "D");
  assert.equal(lookupGradeByGpa(nebScale, 0)?.grade, "NG");
  assert.equal(lookupGradeByGpa(nebScale, 4.5), null);
});

test("lookupGradeByGpa respects explicit gpaMin/gpaMax ranges on TU FoM scale", () => {
  assert.equal(lookupGradeByGpa(tuFomScale, 4.0)?.grade, "A");
  assert.equal(lookupGradeByGpa(tuFomScale, 3.95)?.grade, "A-");
  assert.equal(lookupGradeByGpa(tuFomScale, 3.7)?.grade, "A-");
  assert.equal(lookupGradeByGpa(tuFomScale, 3.65)?.grade, "B+");
  assert.equal(lookupGradeByGpa(tuFomScale, 3.3)?.grade, "B+");
  assert.equal(lookupGradeByGpa(tuFomScale, 3.25)?.grade, "B");
  assert.equal(lookupGradeByGpa(tuFomScale, 3.01)?.grade, "B");
  assert.equal(lookupGradeByGpa(tuFomScale, 2.75)?.grade, "B-");
  assert.equal(lookupGradeByGpa(tuFomScale, 2.5)?.grade, "F");
  assert.equal(lookupGradeByGpa(tuFomScale, 0)?.grade, "F");
});

test("calculateWeightedGpa populates matching letter grade in direct GPA mode", () => {
  const res = calculateWeightedGpa(
    [
      { name: "Math", mode: "gpa", value: "4.00", credits: 3 },
      { name: "DBMS", mode: "gpa", value: "3.01", credits: 3 },
    ],
    nebScale
  );
  assert.equal(res.results.length, 2);
  assert.equal(res.results[0].grade, "A+");
  assert.equal(res.results[1].grade, "B+");
  assert.equal(res.finalGpa, 3.51);
  assert.equal(res.finalGrade, "A");
});
