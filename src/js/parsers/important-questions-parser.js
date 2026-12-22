/**
 * Verbatim Exam Important Questions AI prompt builder & forgiving multi-part parser (Section 9).
 */

export const IMPORTANT_QUESTIONS_DISCLAIMER =
  "These are likely important questions found from the syllabus and past papers. No one can know the exact paper. Study the full syllabus too.";

export const IMPORTANT_QUESTIONS_PROMPT_TEMPLATE = `You are a senior examiner, a paper setter and an expert teacher for the course below. Your job is to find the questions that are most likely to appear in the final exam and to write model answers that earn full marks.

SUBJECT: {{SUBJECT}}
SUBJECT CODE: {{CODE}}
LEVEL OR PROGRAM: {{LEVEL}}

PHASE 1. RESEARCH. Do this fully before writing any question.
1. Search the web for the official syllabus of this subject code and level. Use the university or board website first. List the units and their weightage if it is published.
2. Search for past question papers of this subject from as many years as you can find, on the official site, on trusted education sites, and in student shared collections. Search for model question papers and sample papers too.
3. From the papers, find the exam pattern: how many groups or sections there are, how many questions in each, the marks per question, the time, and which questions are compulsory or optional.
4. From the papers, find which topics and which exact questions repeat across years, and which units carry the most marks. Note the type of each question, for example define, explain, differentiate, list, numerical, diagram, short note, long answer or case.
5. If you cannot find a past paper or the syllabus, say so clearly in the research notes and use only what you could verify. Never invent a past paper, a year or a source.

PHASE 2. RESEARCH NOTES. Write a short block with the exam pattern you found, the high-frequency topics, and the sources you used with their names. Mark every guess as a guess.

PHASE 3. IMPORTANT QUESTIONS WITH ANSWERS.
Follow the real structure of this exam. If the exam has Group A, Group B, Group C and Group D, or any other structure, copy it exactly, including the marks per question. If you could not find the structure, use this default and say that you did:
Group A, short questions of 1 mark: write 20 to 22 questions.
Group B, questions of 2 marks: write 10 to 15 questions.
Group C, questions of 3 or 5 marks: write 8 to 10 questions.
Group D, long questions of 5 marks or more: write 6 to 7 questions.
Choose the questions by how often the topic repeated in past papers, how many marks the unit carries, and how the examiners phrase things. Cover every unit at least once. Put the most likely questions first in each group.

Write each answer to fit the marks, the way a top student would write it in the exam:
- 1 mark: one short line or one exact word or value. Nothing extra.
- 2 marks: two to three clear lines, or two points.
- 3 marks: a short paragraph or three to four points, with one example.
- 5 marks or more: a full answer with an introduction, the main points in bullet points, one example, and a short conclusion. Not too long and not too short. Match the length to what the marks deserve.
Use bullet points for features, advantages, disadvantages and limitations. Use a table for any difference between two or more things. Give a worked example for every numerical or practical question, with each step shown. Include the formula, the rule or the definition exactly. Give a real example wherever it helps.
If a diagram is normally drawn in the answer, write DIAGRAM: followed by a clear description of what to draw, each part to label, and the title. If you can show a picture, add a search phrase the student can use in Google Images, written as IMAGE SEARCH: followed by the phrase.
Every fact must be correct. If you are not sure of something, say NOT SURE next to it. Never invent facts.

OUTPUT FORMAT. A computer will read your answer, so follow it exactly.
Start with the line: ===START===
Then the research notes, between the lines ===NOTES=== and ===ENDNOTES===.
Then for each group write the line: ===GROUP=== Group A | 1 mark each
Then for each question write:
===Q=== the question text
===MARKS=== the marks as a number
===ANSWER=== the full answer, which may use several lines, bullet points starting with a dash, and tables written with vertical bars
===ENDQ===
End the whole answer with the line: ===END===

Write nothing outside these markers. Put the whole answer inside one code block so it is easy to copy. If the answer is too long for one message, stop at a clean ===ENDQ=== and wait. When the student says continue, carry on from the next question with no repeated questions, and write ===END=== only at the very end.

Example of the format:
===START===
===NOTES===
Pattern found: three groups. Groups A, B, C. Sources: the university site and three past papers.
===ENDNOTES===
===GROUP=== Group A | 1 mark each
===Q=== Define an operating system.
===MARKS=== 1
===ANSWER=== System software that manages hardware and software resources and gives services to programs.
===ENDQ===
===END===`;

export function buildImportantQuestionsPrompt({ subject = "", code = "", level = "" }) {
  return IMPORTANT_QUESTIONS_PROMPT_TEMPLATE
    .replace("{{SUBJECT}}", String(subject).trim())
    .replace("{{CODE}}", String(code).trim())
    .replace("{{LEVEL}}", String(level).trim());
}

/**
 * Join multiple pasted parts in order (for long AI outputs split across messages).
 */
export function joinPartsInOrder(parts) {
  return (Array.isArray(parts) ? parts : [parts])
    .map((p) => String(p || "").trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * Forgiving parser for the Important Questions marker format.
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

  // Extract research notes if present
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
    if (trimmed === "```") continue;

    if (trimmed.startsWith("===GROUP===")) {
      flushQuestion();
      const title = trimmed.replace("===GROUP===", "").trim() || "Questions";
      currentGroup = { title, questions: [] };
      groups.push(currentGroup);
      continue;
    }
    if (trimmed.startsWith("===Q===")) {
      flushQuestion();
      currentQ = trimmed.replace("===Q===", "").trim();
      continue;
    }
    if (trimmed.startsWith("===MARKS===")) {
      currentMarks = trimmed.replace("===MARKS===", "").trim();
      readingAnswer = false;
      continue;
    }
    if (trimmed.startsWith("===ANSWER===")) {
      readingAnswer = true;
      const inline = trimmed.replace("===ANSWER===", "").trim();
      if (inline) currentAnswerLines.push(inline);
      continue;
    }
    if (trimmed === "===ENDQ===") {
      flushQuestion();
      continue;
    }
    if (trimmed === "===END===" || trimmed === "===START===") {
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
