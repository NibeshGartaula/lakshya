/**
 * Exam Important Questions AI prompt builder & forgiving parser (Groups A–D).
 */

export const IMPORTANT_QUESTIONS_DISCLAIMER =
  "These are likely important questions found from the syllabus and past papers. No one can know the exact paper. Study the full syllabus too.";

export const IMPORTANT_QUESTIONS_PROMPT_TEMPLATE = `You are a senior university examiner, board paper setter, and top-scoring subject teacher for the course below. Your job is to identify the highest-probability exam questions from the syllabus and past papers, and write crisp, accurate, full-marks model answers.

SUBJECT: {{SUBJECT}}
SUBJECT CODE: {{CODE}}
LEVEL OR PROGRAM: {{LEVEL}}

REQUESTED QUESTION COUNTS (include EVERY group below in order):
- Group A (short questions, 1 mark each): {{COUNT_A}} questions
- Group B (short/medium questions, 2 marks each): {{COUNT_B}} questions
- Group C (analytical/structured questions, 3–5 marks each): {{COUNT_C}} questions
- Group D (long/essay/numerical/case questions, 5+ marks each): {{COUNT_D}} questions

PHASE 1 — VERIFY & RESEARCH (do this silently before drafting):
1. Search official university/board sources for the exact syllabus matching this subject code and level, including unit titles, learning outcomes, and mark weightage where published.
2. Check past exam papers, model sets, and sample papers across multiple years. Identify recurring concepts, exact repeated phrasing, numerical/diagram patterns, and high-weightage units.
3. Never fabricate past paper years, official URLs, or citations. If a syllabus or past paper cannot be confirmed, state that clearly inside ===NOTES=== and distinguish verified facts from informed guesses.

PHASE 2 — RESEARCH NOTES (stored in the app backend only):
Inside ===NOTES=== ... ===ENDNOTES===, briefly summarize the verified exam pattern, high-frequency units/topics, and source names. Mark any assumption explicitly as a guess.

PHASE 3 — HIGH-PROBABILITY QUESTIONS & FULL-MARKS MODEL ANSWERS:
- Cover every syllabus unit at least once across Groups A–D, ranking the most frequently tested questions first within each group.
- Match answer depth strictly to the marks:
  - 1 mark: one exact definition, term, value, or single crisp sentence. Nothing extraneous.
  - 2 marks: two to three precise lines or two bullet points.
  - 3–5 marks: a concise paragraph or 3–5 structured bullets with one concrete example (use a Markdown-style pipe table for comparisons/differences).
  - 5+ marks: brief introduction, structured bullet points with sub-headings/key terms, one real example (or complete step-by-step worked numerical/derivation), and a concise closing line.
- For diagrams, write: DIAGRAM: [title, layout, and exact parts to label].
- Include exact formulas, definitions, standards, or algorithms—never invent numbers or facts. Mark anything uncertain with NOT SURE.

DELIVERY & SINGLE-PART RULE:
- Deliver the COMPLETE response in ONE single part with ALL FOUR groups (Group A, Group B, Group C, and Group D) together—do NOT split into Part 1 / Part 2 messages.
- If the full response is too long to fit safely in a single chat message, generate and provide the ENTIRE output as a downloadable plain-text (.txt) file following the exact marker format below.

STRICT OUTPUT FORMAT (parsed by computer — follow EXACTLY, nothing outside markers):
===START===
===NOTES===
Pattern found, high-frequency topics, and verified sources (or note what could not be confirmed).
===ENDNOTES===
===GROUP=== Group A | 1 mark each
===Q=== Question text
===MARKS=== 1
===ANSWER=== Full model answer (multi-line allowed; use - for bullets and | for tables)
===ENDQ===
===GROUP=== Group B | 2 marks each
...
===GROUP=== Group C | 3–5 marks each
...
===GROUP=== Group D | 5+ marks each
...
===END===

Example:
===START===
===NOTES===
Verified structure: Groups A–D. Sources: official syllabus & past papers.
===ENDNOTES===
===GROUP=== Group A | 1 mark each
===Q=== Define an operating system.
===MARKS=== 1
===ANSWER=== System software that manages computer hardware and software resources and provides services for programs.
===ENDQ===
===END===`;

function normalizeCount(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.floor(n);
}

export function buildImportantQuestionsPrompt({
  subject = "",
  code = "",
  level = "",
  groupACount = 20,
  groupBCount = 10,
  groupCCount = 8,
  groupDCount = 6,
} = {}) {
  return IMPORTANT_QUESTIONS_PROMPT_TEMPLATE
    .replace("{{SUBJECT}}", String(subject).trim())
    .replace("{{CODE}}", String(code).trim())
    .replace("{{LEVEL}}", String(level).trim())
    .replace("{{COUNT_A}}", String(normalizeCount(groupACount, 20)))
    .replace("{{COUNT_B}}", String(normalizeCount(groupBCount, 10)))
    .replace("{{COUNT_C}}", String(normalizeCount(groupCCount, 8)))
    .replace("{{COUNT_D}}", String(normalizeCount(groupDCount, 6)));
}

/**
 * Join multiple pasted parts in order (kept for backward compatibility with existing tests).
 */
export function joinPartsInOrder(parts) {
  return (Array.isArray(parts) ? parts : [parts])
    .map((p) => String(p || "").trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * Forgiving parser for the Important Questions marker format (Groups A, B, C, D).
 */
export function parseImportantQuestionsOutput(rawText) {
  const normalized = String(rawText || "").replace(/\r\n/g, "\n");
  if (!normalized.trim()) {
    return { researchNotes: "", groups: [], failedBlocks: 0 };
  }

  let body = normalized;
  const startIdx = normalized.indexOf("===START===");
  const endIdx = normalized.lastIndexOf("===END===");
  if (startIdx !== -1) {
    const afterStart = startIdx + "===START===".length;
    body = endIdx > afterStart ? normalized.slice(afterStart, endIdx) : normalized.slice(afterStart);
  }

  // Extract research notes if present (kept in backend only)
  let researchNotes = "";
  const notesMatch = /===NOTES===([\s\S]*?)===ENDNOTES===/.exec(body);
  if (notesMatch) {
    researchNotes = notesMatch[1].trim();
    body = body.replace(notesMatch[0], "");
  }

  const lines = body.split("\n");
  const groups = [];
  let currentGroup = null;
  let currentQ = null;
  let currentMarks = "";
  let currentAnswerLines = [];
  let readingAnswer = false;
  let failedBlocks = 0;

  const ensureGroup = () => {
    if (!currentGroup) {
      currentGroup = { title: "General Questions", questions: [] };
      groups.push(currentGroup);
    }
    return currentGroup;
  };

  const flushQuestion = () => {
    if (currentQ === null) return;
    const qText = currentQ.trim();
    const ansText = currentAnswerLines.join("\n").trim();
    if (qText && ansText) {
      ensureGroup().questions.push({
        question: qText,
        marks: Number(currentMarks) || currentMarks.trim() || 1,
        answer: ansText,
        tags: [],
      });
    } else {
      failedBlocks += 1;
    }
    currentQ = null;
    currentMarks = "";
    currentAnswerLines = [];
    readingAnswer = false;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith("```")) continue;

    const groupMatch = /^===\s*GROUP\s*===\s*(.*)$/i.exec(trimmed);
    if (groupMatch) {
      flushQuestion();
      const title = groupMatch[1].trim() || "Questions";
      currentGroup = { title, questions: [] };
      groups.push(currentGroup);
      continue;
    }
    const qMatch = /^===\s*Q\s*===\s*(.*)$/i.exec(trimmed);
    if (qMatch) {
      flushQuestion();
      currentQ = qMatch[1].trim();
      continue;
    }
    const marksMatch = /^===\s*MARKS\s*===\s*(.*)$/i.exec(trimmed);
    if (marksMatch) {
      currentMarks = marksMatch[1].trim();
      readingAnswer = false;
      continue;
    }
    const ansMatch = /^===\s*ANSWER\s*===\s*(.*)$/i.exec(trimmed);
    if (ansMatch) {
      readingAnswer = true;
      const inline = ansMatch[1].trim();
      if (inline) currentAnswerLines.push(inline);
      continue;
    }
    if (/^===\s*ENDQ\s*===$/i.test(trimmed)) {
      flushQuestion();
      continue;
    }
    if (/^===\s*(?:END|START)\s*===$/i.test(trimmed)) {
      continue;
    }

    if (readingAnswer) {
      currentAnswerLines.push(rawLine);
    } else if (currentQ !== null && trimmed && !currentMarks) {
      currentQ = `${currentQ} ${trimmed}`;
    }
  }
  flushQuestion();

  return { researchNotes, groups, failedBlocks };
}
