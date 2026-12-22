# Changelog

All notable changes to Lakshya will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-22

### Added
- Shared foundation: design system (light/dark + reduced motion), responsive phone/tablet/desktop layout, offline AD↔BS date conversion (2000–2090 BS), versioned IndexedDB storage, subjects registry with separate back subjects, on-device notification window enforcement, and JSON backup/restore.
- Dashboard shell linking to every feature card, plus optional Back Exams shortcut (hidden when off).
- Weekly class timetable & Attendance tracker (subject-wise and daily modes, holiday exclusion, 80% catch-up/buffer math).
- Assignments tracker & Completed Assignments history with per-subject counts.
- Syllabus tracker with unit/topic parser, inline editing, Extra Topics section, and spaced revision reminders (+6 days / +30 days).
- Forest focus timer (Pomodoro 25/5 & free mode), offline Web Audio calm sounds, Screen Wake Lock, elapsed-time recovery, and SVG forest island.
- GitHub-style 120-day study heatmap with legend and tap-for-minutes view.
- Flashcards with sticky-note colors, mixed spaced-repetition quiz, optional browser voice quiz, and verbatim copy-paste AI prompt parser.
- Exam Important Questions bank with honest disclaimer, multi-part paste joining, plain `.txt` import, and question tags.
- Marks tracker with plain inline SVG progress graphs.
- Offline Past Question Papers viewer storing user-added images and PDFs locally in IndexedDB.
- GPA calculator reading centralized `data/grading-scales.json` with unverified warnings.
- Exam countdown with exact dates or estimated windows.
- Scholarship & admission deadlines with editable document checklists.
- Habit tracker, study statistics & offline quick notes, and optional Back Exams feature.

## [0.1.0] - 2026-12-22

### Added
- Initial open source repository structure for Lakshya (MIT licence by Nibesh Gartaula).
