const CACHE_NAME = "lakshya-shell-v0.1.2";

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
  "./src/js/core/notifications.js",
  "./src/js/core/backup.js",
  "./src/js/core/ui.js",
  "./src/js/features/dashboard.js",
  "./src/js/features/subjects.js",
  "./src/js/features/timetable.js",
  "./src/js/features/attendance.js",
  "./src/js/features/assignments.js",
  "./src/js/features/syllabus.js",
  "./src/js/features/focus.js",
  "./src/js/features/heatmap.js",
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
  if (url.origin !== self.location.origin) return;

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
