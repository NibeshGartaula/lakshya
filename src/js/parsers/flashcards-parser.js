/**
 * Verbatim Flashcards AI prompt builder, forgiving parser, and voice answer matcher (Section 8).
 */

export const FLASHCARDS_PROMPT_TEMPLATE = `You are an expert teacher and exam coach. Create study flashcards for the topic below.

SUBJECT: {{SUBJECT}}
SUBJECT CODE: {{CODE}}
TOPIC: {{TOPIC}}

RULES
1. Cover the topic completely, from the basic idea to the points that examiners like to ask. Make between 20 and 40 cards unless the topic is very small.
2. Each card has one clear question and one short, correct answer of one to three sentences. One idea per card. No card may depend on another card.
3. Mix the question types: definition, why, how, difference, example, steps, formula or rule, and one-line recall.
4. Use simple English that a student who is not fluent can understand. Keep technical terms, and explain them in the answer.
5. If you are not sure about a fact, leave that card out. Never invent facts, names, dates or numbers.

OUTPUT FORMAT. Follow this exactly, because a computer will read your answer.
Start with the line: ===START===
Then write each card in exactly this form, with a blank line between cards:
Q: the question on one line
A: the answer on one line
End with the line: ===END===

Do not number the cards. Do not use bold, bullet points, tables or any other formatting. Do not write anything before ===START=== or after ===END===. Put the whole answer inside one code block so it is easy to copy.

Example of the format:
===START===
Q: What is photosynthesis?
A: The process by which green plants make food from sunlight, water and carbon dioxide.

Q: Which gas do plants take in during photosynthesis?
A: Carbon dioxide.
===END===`;

export function buildFlashcardsPrompt({ subject = "", code = "", topic = "" }) {
  return FLASHCARDS_PROMPT_TEMPLATE
    .replace("{{SUBJECT}}", String(subject).trim())
    .replace("{{CODE}}", String(code).trim())
    .replace("{{TOPIC}}", String(topic).trim());
}

function normalizeQuotes(str) {
  return String(str || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"');
}

/**
 * Forgiving parser for flashcard AI responses.
 * - Ignores chatter before ===START=== and after ===END===.
 * - Accepts extra whitespace, blank lines, straight and curly quotes.
 * - Tracks failed/unrecognized lines without crashing.
 */
export function parseFlashcardsOutput(rawText) {
  const normalized = normalizeQuotes(String(rawText || "").replace(/\r\n/g, "\n"));
  if (!normalized.trim()) {
    return { cards: [], failedLines: [], usedMarkers: false };
  }

  let body = normalized;
  let usedMarkers = false;
  const startIdx = normalized.indexOf("===START===");
  const endIdx = normalized.lastIndexOf("===END===");
  if (startIdx !== -1) {
    usedMarkers = true;
    const afterStart = startIdx + "===START===".length;
    body = endIdx > afterStart ? normalized.slice(afterStart, endIdx) : normalized.slice(afterStart);
  }

  // Strip surrounding markdown code fences if present
  body = body.replace(/^\s*```[a-zA-Z]*\s*\n?/, "").replace(/\n?\s*```\s*$/, "");

  const lines = body.split("\n");
  const cards = [];
  const failedLines = [];
  let currentQ = null;
  let currentA = null;

  const flush = () => {
    if (currentQ !== null && currentA !== null) {
      cards.push({ question: currentQ.trim(), answer: currentA.trim() });
    } else if (currentQ !== null && currentA === null) {
      failedLines.push(`Q: ${currentQ}`);
    }
    currentQ = null;
    currentA = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line === "```") continue;

    // Strip optional leading numbering like "1. " or "- " or "**"
    const cleaned = line.replace(/^\*\*(Q|A):\*\*/i, "$1:").replace(/^[-*]\s+/, "");

    const qMatch = /^(?:Q|Question)\s*[:\-]\s*(.+)$/i.exec(cleaned);
    if (qMatch) {
      if (currentQ !== null) flush();
      currentQ = qMatch[1].trim();
      currentA = null;
      continue;
    }

    const aMatch = /^(?:A|Answer)\s*[:\-]\s*(.+)$/i.exec(cleaned);
    if (aMatch) {
      if (currentQ === null) {
        failedLines.push(line);
      } else {
        currentA = aMatch[1].trim();
        flush();
      }
      continue;
    }

    // Continuation line for multi-line answer if needed, otherwise log as failed line
    if (currentQ !== null && currentA === null) {
      currentQ = `${currentQ} ${line}`;
    } else {
      failedLines.push(line);
    }
  }
  flush();

  return { cards, failedLines, usedMarkers };
}

/**
 * Forgiving word-overlap matcher for optional voice quiz answers.
 */
export function matchSpokenAnswer(spokenText, expectedAnswer, threshold = 0.5) {
  const tokenize = (s) =>
    normalizeQuotes(s)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !["the", "and", "for", "with", "that", "this", "from", "are", "was", "have"].includes(w));

  const expectedWords = [...new Set(tokenize(expectedAnswer))];
  const spokenSet = new Set(tokenize(spokenText));
  if (!expectedWords.length) {
    return { matched: String(spokenText || "").trim().length > 0, score: 1 };
  }
  const hits = expectedWords.filter((w) => spokenSet.has(w)).length;
  const score = hits / expectedWords.length;
  return { matched: score >= threshold, score: Math.round(score * 100) / 100 };
}
