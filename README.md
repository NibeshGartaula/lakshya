# Lakshya

A free, open source, offline-first student study Progressive Web App (PWA) built for students in Nepal, India, and beyond.

> **Version:** 1.2.0
> **Author:** Nibesh Gartaula
> **Privacy promise:** No tracking, no ads, and no analytics. By default, all student data stays on your device in IndexedDB. Google Sign-In and Firebase Firestore cloud sync are completely optional if you want to sync across devices.

## Screenshots

| <img src="docs/screenshots/dashboard-mobile-light.jpeg" alt="Mobile dashboard in light mode showing the Study Forest, time frame selector, and Attendance widget" width="260" /> | <img src="docs/screenshots/dashboard-mobile-dark.jpeg" alt="Mobile dashboard in dark mode with the calm low-light study palette" width="260" /> | <img src="docs/screenshots/focus-timer-mobile-dark.jpeg" alt="Forest Focus Timer with Pomodoro mode, soft rain offline audio, volume control, and forest island" width="260" /> |
| :---: | :---: | :---: |
| *Mobile dashboard (light mode) — Study Forest, time frame selector, and Attendance card.* | *Mobile dashboard (dark mode) — calm low-light study palette.* | *Forest Focus Timer — Pomodoro mode, offline Web Audio calm sound with volume slider, and growing forest island.* |

<p align="center">
  <img src="docs/screenshots/dashboard-desktop-dark.png" alt="Desktop dashboard in dark mode with the full side menu, study streak heatmap, exam countdown, and widgets" width="780" /><br />
  <em>Desktop dashboard (dark mode) — full side menu, study streak heatmap, exam countdown, and progress widgets.</em>
</p>

## Features
- **Visual Dashboard:** Study Forest island (one tree per completed focus session), Attendance percentage ring (80% target), Exam countdown (months, weeks, and days), Assignments & Syllabus progress bars, nearest assignments, topics due for revision, quiz score, marks chart, and study streak with a fire icon and embedded GitHub-style heatmap. Includes a Week / Month / Year time frame selector and helpful empty states with action buttons.
- **Full navigation:** Every feature is accessible from the side menu, with a `← Back` button in the header on inner pages.
- **Subjects & Back Exams:** Shared subjects registry across every feature, plus an optional **Back Exams** mode toggled from Settings.
- **Timetable & Attendance tracker:** Subject-wise or daily mode, 80% target math, holiday handling, and back-subject exclusion.
- **Assignments & History:** Track pending deadlines and view completed assignments.
- **Syllabus tracker & photo OCR:** Split pasted syllabus text into units and topics with spaced revision reminders (`+6` days, then `+30` days) and an Extra Topics section. Includes optional **photo import with on-device OCR** (Tesseract.js lazy-loaded only when you click the button, working offline after the first download) and an editable text preview before splitting.
- **Forest Focus Timer:** Pomodoro & free mode with Screen Wake Lock, 4 hand-drawn SVG tree types that grow into an uncapped forest island, and smoother offline ambient audio (Web Audio API) with an on/off toggle and volume slider.
- **Study Heatmap:** GitHub-style grid colored by minutes/hours studied.
- **Flashcards:** Spaced repetition, optional browser voice quiz, and copy-paste AI prompt parser.
- **Important Questions Bank:** Multi-part parser with text, PDF, and Word import support.
- **Marks Tracker:** Plain SVG charts filtered by Week, Month, or Year.
- **Past Question Papers viewer:** Store and view your own images and PDFs locally in IndexedDB (**no copyrighted papers are bundled**).
- **GPA Calculator:** Credit-weighted calculator supporting **Marks (0–100)**, **Letter Grade**, and **Direct GPA** modes—showing the matching letter grade in all three modes. Uses centralized scales from `data/grading-scales.json`:
  - **Verified official scales:** Nepal SEE & Class 11–12 (NEB), TU Faculty of Management, India CBSE Class 10 (legacy CCE 9-point scale with note on current relative grading), and India UGC 10-point CBCS scale.
  - **Unverified:** Purbanchal University (`verified: false` pending an official university grading PDF).
- **Exam Countdown:** Exact dates or estimated windows.
- **Scholarships & Admissions:** Deadlines with editable document checklists.
- **Habits, Statistics & Quick Notes:** Offline daily habit tracking, summaries, and notes.
- **Dual AD / BS Dates:** English AD dates with optional offline Nepali Bikram Sambat (BS) dates (`2000–2090 BS`; years `2091–2100 BS` pending official Panchang verification).
- **Backup & Restore:** Export and import a validated JSON snapshot of all local data.
- **Optional Cloud Sync:** Sign in with Google to sync study data across devices via Firebase Firestore.

## Tech stack
- **Frontend:** Plain HTML, CSS, and JavaScript ES modules (no build step, no bundler, no npm runtime dependencies).
- **Local storage:** IndexedDB (`src/js/core/storage.js`) with versioned migrations and an in-memory adapter for Node.js tests.
- **Offline shell:** Service Worker (`sw.js`) and Web App Manifest (`manifest.webmanifest`).
- **Audio & visuals:** Web Audio API synthesis (offline calm sounds) and inline SVG (forest island, attendance ring, marks charts, icons).
- **Optional lazy-loaded libraries (CDN):**
  - **Firebase `13.5.1`** (`firebase-app.js`, `firebase-auth.js`, `firebase-firestore.js`) for optional Google Sign-In and Firestore cloud sync.
  - **Tesseract.js v5** for optional on-device syllabus photo OCR.
- **Testing:** Built-in Node.js test runner (`node --test src/tests/*.test.js`).

## How cloud sync works
Cloud sync is optional and lives in `src/js/core/cloud-sync.js`. If you never sign in, Lakshya stays 100% local and never contacts Firebase.

- **Sign-in:** Open **Settings → Cloud sync & account** and click **Sign in with Google**. Uses popup sign-in with an automatic redirect fallback on mobile PWAs where popups are blocked.
- **Offline-first:** Firebase CDN modules are loaded dynamically only when online, so the app always boots and works offline. When offline, changes save immediately to IndexedDB and sync when you reconnect.
- **Data stored:** All 17 JSON stores are synced per user to Firestore at `users/{uid}/sync/state` with a 1.8-second debounce after edits.
- **Local-only files:** Uploaded `pastPapers` PDFs and images stay local on each device to stay within Firestore's 1 MB document limit.
- **Service Worker safety:** `sw.js` skips cross-origin requests and explicitly bypasses `/__/` Firebase Auth helper paths so the sign-in flow is never broken by caching.

## Run locally
Because Lakshya uses plain ES modules with no build step, serve the folder over HTTP:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

### Run unit tests
```bash
node --test src/tests/*.test.js
```

## Deploy to GitHub Pages
1. Push this repository to GitHub with the default branch set to `main`.
2. Open **Settings → Pages**.
3. Under **Build and deployment**, select **GitHub Actions**.
4. The workflow in `.github/workflows/deploy.yml` deploys automatically on every push to `main` (tests run via `.github/workflows/test.yml`).

### Enabling Firebase cloud sync on your deployment
If you deploy a fork or custom domain with your own Firebase project:
1. In the Firebase Console, open **Build → Authentication → Sign-in method**, enable **Google**, choose a support email, and save.
2. Under **Authentication → Settings → Authorized domains**, add your GitHub Pages domain (for example, `nibeshgartaula.github.io`, without `https://` or any repo path).
3. Under **Build → Firestore Database**, create a database in production mode.
4. Under **Firestore Database → Rules**, restrict access per user:
   ```text
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{userId}/{document=**} {
         allow read, write: if request.auth != null && request.auth.uid == userId;
       }
     }
   }
   ```

## Install on a phone
- **Android (Chrome):** Open the deployed link, tap the menu (⋮), and choose **Add to Home screen** or **Install app**.
- **iPhone (Safari):** Open the deployed link, tap the **Share** button, and choose **Add to Home Screen**.

*Note: Browsers limit background reminders and stop timers/audio when the screen is locked. Installing Lakshya to the home screen improves reliability, and the timer recalculates elapsed time from its saved start timestamp.*

## Backup and restore
Open **Settings → Backup & restore** to export your data as a single `.json` file. To restore, choose **Import backup** and select that file. Lakshya validates the file and asks for confirmation before replacing existing device data.

## Credits and licences
- Code: [MIT License](LICENSE) — Copyright (c) 2026 Nibesh Gartaula.
- Calm ambient audio: synthesized offline via the browser Web Audio API (no third-party audio files bundled).
- Syllabus photo OCR (optional): lazy-loads Tesseract.js v5 from CDN only when used.
- Cloud sync (optional): uses Firebase `13.5.1` CDN modular ES imports.
- Icons: original inline SVG icons (`assets/icons/icon-192.svg`, `assets/icons/icon-512.svg`).
- Fonts: system UI font stack (no external font downloads).
- Offline Nepali BS calendar lookup table (`src/js/core/dates.js`): 2000–2090 BS open Nepali calendar table (years 2091–2100 BS pending official verification).
- Grading scales (`data/grading-scales.json`): verified official sources linked inside the file for NEB/SEE, TU FoM, CBSE Class 10 (legacy CCE), and UGC 10-point CBCS; Purbanchal University remains `verified: false` pending an official university document.

## Note on past papers
No copyrighted past question papers are included in this repository. Students add their own images and PDFs locally on their devices.
