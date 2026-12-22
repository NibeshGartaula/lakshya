# Copy-and-Paste AI Prompts

Lakshya keeps AI completely optional and free of API keys or servers. Students copy a prompt below, paste it into any AI chatbot, and paste the answer back into Lakshya.

## 1. Flashcards Prompt

Placeholders replaced by the app: `{{SUBJECT}}`, `{{CODE}}`, `{{TOPIC}}`.

```text
You are an expert teacher and exam coach. Create study flashcards for the topic below.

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
===END===
```

## 2. Exam Important Questions Prompt

Placeholders replaced by the app: `{{SUBJECT}}`, `{{CODE}}`, `{{LEVEL}}`.

```text
You are a senior examiner, a paper setter and an expert teacher for the course below. Your job is to find the questions that are most likely to appear in the final exam and to write model answers that earn full marks.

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
===END===
```
