import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  buildFlashcardsPrompt,
  matchSpokenAnswer,
  parseFlashcardsOutput,
} from "../js/parsers/flashcards-parser.js";
import {
  buildImportantQuestionsPrompt,
  joinPartsInOrder,
  parseImportantQuestionsOutput,
} from "../js/parsers/important-questions-parser.js";
import { lookupGradeByMarks } from "../js/features/gpa.js";

test("flashcards prompt replaces placeholders verbatim", () => {
  const p = buildFlashcardsPrompt({ subject: "DBMS", code: "IT 238", topic: "Normalization" });
  assert.ok(p.includes("SUBJECT: DBMS"));
  assert.ok(p.includes("SUBJECT CODE: IT 238"));
  assert.ok(p.includes("TOPIC: Normalization"));
  assert.ok(!p.includes("{{SUBJECT}}"));
});

test("flashcards parser handles good, messy, curly-quoted, and broken answers", () => {
  const good = `===START===
Q: What is photosynthesis?
A: The process by which green plants make food from sunlight, water and carbon dioxide.

Q: Which gas do plants take in?
A: Carbon dioxide.
===END===`;
  const rGood = parseFlashcardsOutput(good);
  assert.equal(rGood.cards.length, 2);
  assert.equal(rGood.failedLines.length, 0);

  const messy = `Sure! Here are your cards:
\`\`\`
===START===
Q: What is \u201Cacid\u201D?
A: A substance that donates protons.

Random chatter line that is broken
Q: Orphan question without answer
===END===
\`\`\`
Hope this helps!`;
  const rMessy = parseFlashcardsOutput(messy);
  assert.equal(rMessy.cards.length, 1);
  assert.equal(rMessy.cards[0].question, 'What is "acid"?');
  assert.ok(rMessy.failedLines.length >= 1);

  assert.equal(parseFlashcardsOutput("").cards.length, 0);
});

test("voice answer matcher uses forgiving word overlap", () => {
  const ok = matchSpokenAnswer(
    "green plants make food from sunlight and water",
    "The process by which green plants make food from sunlight, water and carbon dioxide."
  );
  assert.equal(ok.matched, true);

  const no = matchSpokenAnswer("completely unrelated words", "Carbon dioxide gas");
  assert.equal(no.matched, false);
});

test("important questions parser handles multi-part paste and groups", () => {
  const prompt = buildImportantQuestionsPrompt({ subject: "OS", code: "IT 240", level: "BIM TU" });
  assert.ok(prompt.includes("LEVEL OR PROGRAM: BIM TU"));

  const part1 = `===START===
===NOTES===
Pattern found: Groups A and B.
===ENDNOTES===
===GROUP=== Group A | 1 mark each
===Q=== Define an operating system.
===MARKS=== 1
===ANSWER=== System software that manages hardware and software resources.
===ENDQ===`;
  const part2 = `===GROUP=== Group B | 2 marks each
===Q=== List two CPU scheduling algorithms.
===MARKS=== 2
===ANSWER===
- FCFS
- Round Robin
===ENDQ===
===END===`;

  const parsed = parseImportantQuestionsOutput(joinPartsInOrder([part1, part2]));
  assert.ok(parsed.researchNotes.includes("Groups A and B"));
  assert.equal(parsed.groups.length, 2);
  assert.equal(parsed.groups[0].questions.length, 1);
  assert.equal(parsed.groups[1].questions.length, 1);
  assert.ok(parsed.groups[1].questions[0].answer.includes("Round Robin"));
});

test("GPA calculator lookup matches NEB scale from data/grading-scales.json", () => {
  const raw = fs.readFileSync(new URL("../../data/grading-scales.json", import.meta.url), "utf8");
  const data = JSON.parse(raw);
  const neb = data.scales.find((s) => s.id === "nepal-neb-see");
  assert.equal(neb.verified, false);
  assert.equal(lookupGradeByMarks(neb, 92).grade, "A+");
  assert.equal(lookupGradeByMarks(neb, 82).gpa, 3.6);
  assert.equal(lookupGradeByMarks(neb, 30).grade, "NG");
  assert.equal(lookupGradeByMarks(neb, 120), null);
});
