const CACHE_NAME = "lakshya-shell-v1.4.0";

const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./assets/icons/icon-192.svg",
  "./assets/icons/icon-512.svg",
  "./src/css/tokens.css",
  "./src/css/base.css",
  "./src/css/layout.css",
  "./src/css/components.css",
  "./src/js/app.js",
  "./src/js/core/dates.js",
  "./src/js/core/storage.js",
  "./src/js/core/subjects.js",
  "./src/js/core/app-time-tracker.js",
  "./src/js/core/refresh.js",
  "./src/js/core/notifications.js",
  "./src/js/core/backup.js",
  "./src/js/core/cloud-sync.js",
  "./src/js/core/forest-svg.js",
  "./src/js/core/ui.js",
  "./src/js/parsers/flashcards-parser.js",
  "./src/js/parsers/important-questions-parser.js",
  "./src/js/features/dashboard.js",
  "./src/js/features/subjects.js",
  "./src/js/features/timetable.js",
  "./src/js/features/attendance.js",
  "./src/js/features/assignments.js",
  "./src/js/features/syllabus.js",
  "./src/js/features/focus.js",
  "./src/js/features/heatmap.js",
  "./src/js/features/flashcards.js",
  "./src/js/features/important-questions.js",
  "./src/js/features/marks.js",
  "./src/js/features/past-papers.js",
  "./src/js/features/gpa.js",
  "./src/js/features/exams.js",
  "./src/js/features/scholarships.js",
  "./src/js/features/habits.js",
  "./src/js/features/todos.js",
  "./src/js/features/stats-notes.js",
  "./src/js/features/back-exams.js",
  "./data/grading-scales.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Never intercept cross-origin requests (Firebase Auth, Firestore, CDNs)
  if (url.origin !== self.location.origin) return;
  // Never intercept Firebase Auth helper paths (redirect handler, iframe)
  if (url.pathname.startsWith("/__/")) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match("./index.html"));
    })
  );
});
