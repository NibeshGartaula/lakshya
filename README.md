# Lakshya

A free, open source, offline-first student study Progressive Web App (PWA) built for students in Nepal, India, and beyond.

> **Version:** 1.2.0
> **Author:** Nibesh Gartaula
> **Privacy promise:** No server, no database server, no tracking, no ads, and no analytics. All student data stays on your device in IndexedDB or localStorage.

## Features
- Dashboard showing today's periods, syllabus completion, exam window, attendance, nearest assignment, topics due for revision, quiz score, forest, study streak, and recently completed assignments.
- Subjects list shared across every feature, plus optional **Back Exams** mode.
- Class timetable & Attendance tracker (subject-wise or daily, 80% target math, holiday handling).
- Assignments tracker & Completed Assignments history.
- Syllabus tracker with spaced revision reminders and Extra Topics section.
- Forest focus timer (Pomodoro & free mode) with Screen Wake Lock and offline calm audio.
- Study heatmap (GitHub-style contribution grid).
- Flashcards with spaced repetition, optional browser voice quiz, and copy-paste AI prompt parser.
- Exam Important Questions bank with copy-paste AI prompt parser (text, PDF, and Word import).
- Marks tracker with plain SVG/Canvas graphs.
- Past question papers viewer (offline images and PDFs; **users add their own files—no copyrighted papers are bundled**).
- GPA calculator with centralized grading scales (`data/grading-scales.json`, marked unverified pending official source checks).
- Exam countdown with exact dates or estimated windows.
- Scholarship and admission deadlines with editable document checklists.
- Habit tracker, statistics, and quick offline notes.
- English AD dates with optional Nepali Bikram Sambat (BS) dates offline.
- Local JSON backup export and import with validation.

## Screenshots
- `[Placeholder: Mobile dashboard (light mode)]`
- `[Placeholder: Mobile dashboard (dark mode)]`
- `[Placeholder: Desktop dashboard layout]`
- `[Placeholder: Forest focus timer & study heatmap]`

## Run locally
Because Lakshya uses plain ES modules with no build step, serve the folder over HTTP (for example, using Python or VS Code Live Server):

```bash
python -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

## Deploy to GitHub Pages
1. Push this repository to GitHub with the default branch set to `main`.
2. Open **Settings → Pages**.
3. Under **Build and deployment**, select **GitHub Actions**.
4. The workflow in `.github/workflows/deploy.yml` will deploy automatically on every push to `main`.

## Install on a phone
- **Android (Chrome):** Open the deployed link, tap the menu (⋮), and choose **Add to Home screen** or **Install app**.
- **iPhone (Safari):** Open the deployed link, tap the **Share** button, and choose **Add to Home Screen**.

*Note: Browsers limit background reminders and stop timers/audio when the screen is locked. Installing Lakshya to the home screen improves reliability, and the timer recalculates elapsed time from its saved start timestamp.*

## Backup and restore
Open **Settings → Backup & Restore** to export your data as a single `.json` file. To restore, choose **Import backup** and select that file. Lakshya validates the file and asks for confirmation before replacing existing device data.

## Credits and licences
- Code: [MIT License](LICENSE) — Copyright (c) 2026 Nibesh Gartaula.
- Calm ambient audio: synthesized offline via the browser Web Audio API (no third-party audio files bundled).
- Syllabus photo OCR (optional): lazy-loads Tesseract.js from CDN only when the user clicks "Read text from photo (OCR)", keeping initial load fast and working offline after first use.
- Icons: original inline SVG icons (`assets/icons/icon-192.svg`, `assets/icons/icon-512.svg`).
- Fonts: system UI font stack (no external font downloads).
- Offline Nepali BS calendar lookup table (`src/js/core/dates.js`): 2000–2090 BS open Nepali calendar table (years 2091–2100 BS pending official verification).
- Grading scales (`data/grading-scales.json`): all marked `verified: false` pending verification against official board/university sources.

## Note on past papers
No copyrighted past question papers are included in this repository. Students add their own images and PDFs locally on their devices.
