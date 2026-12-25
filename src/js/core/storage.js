/**
 * Local-first IndexedDB storage wrapper with versioned schema & safe migrations.
 * Never deletes existing student data during upgrades.
 * Includes an in-memory adapter for automated unit tests running in Node.js.
 */

export const DB_NAME = "lakshya-db";
export const DB_VERSION = 2;

export const STORE_NAMES = [
  "settings",
  "subjects",
  "backSubjects",
  "timetable",
  "attendance",
  "assignments",
  "syllabus",
  "extraTopics",
  "focusSessions",
  "studyMinutesByDay",
  "flashcardDecks",
  "importantQuestions",
  "marks",
  "exams",
  "scholarships",
  "habits",
  "notes",
  "pastPapers",
  "todoItems",
  "todoSources",
];

/**
 * Versioned migration hooks. Add a new entry when bumping DB_VERSION.
 */
export const MIGRATIONS = {
  1: (db) => {
    for (const storeName of STORE_NAMES) {
      if (!db.objectStoreNames.contains(storeName)) {
        db.createObjectStore(storeName, { keyPath: "id" });
      }
    }
  },
  2: (db) => {
    for (const storeName of ["todoItems", "todoSources"]) {
      if (!db.objectStoreNames.contains(storeName)) {
        db.createObjectStore(storeName, { keyPath: "id" });
      }
    }
  },
};

export function generateId(prefix = "id") {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Open the IndexedDB database with safe versioned migrations.
 */
export function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      const oldVersion = event.oldVersion || 0;
      for (let v = oldVersion + 1; v <= DB_VERSION; v += 1) {
        if (typeof MIGRATIONS[v] === "function") {
          MIGRATIONS[v](db);
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open IndexedDB."));
  });
}

function createIndexedDbAdapter() {
  let dbPromise = null;
  const getDb = () => {
    if (!dbPromise) dbPromise = openDatabase();
    return dbPromise;
  };

  function runTx(storeName, mode, operation) {
    return getDb().then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(storeName, mode);
          const store = tx.objectStore(storeName);
          let request;
          try {
            request = operation(store);
          } catch (err) {
            reject(err);
            return;
          }
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        })
    );
  }

  return {
    type: "indexeddb",
    get: (storeName, id) => runTx(storeName, "readonly", (s) => s.get(id)),
    getAll: (storeName) => runTx(storeName, "readonly", (s) => s.getAll()),
    async put(storeName, record) {
      const res = await runTx(storeName, "readwrite", (s) => s.put(record));
      notifyStorageChange(storeName, "put");
      return res;
    },
    async delete(storeName, id) {
      const res = await runTx(storeName, "readwrite", (s) => s.delete(id));
      notifyStorageChange(storeName, "delete");
      return res;
    },
    async clear(storeName) {
      const res = await runTx(storeName, "readwrite", (s) => s.clear());
      notifyStorageChange(storeName, "clear");
      return res;
    },
    async exportAll() {
      const result = {};
      for (const name of STORE_NAMES) {
        result[name] = await this.getAll(name);
      }
      return result;
    },
    async replaceAll(data) {
      const db = await getDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAMES, "readwrite");
        tx.oncomplete = () => {
          notifyStorageChange("*", "replaceAll");
          resolve();
        };
        tx.onerror = () => reject(tx.error || new Error("Failed to restore data."));
        for (const name of STORE_NAMES) {
          const store = tx.objectStore(name);
          store.clear();
          const records = Array.isArray(data[name]) ? data[name] : [];
          for (const rec of records) {
            if (rec && typeof rec === "object" && rec.id !== undefined) {
              store.put(rec);
            }
          }
        }
      });
    },
  };
}

/**
 * In-memory adapter matching the IndexedDB API (used for unit tests or restricted contexts).
 */
export function createMemoryAdapter(initialData = {}) {
  const stores = new Map();
  for (const name of STORE_NAMES) {
    const map = new Map();
    const rows = Array.isArray(initialData[name]) ? initialData[name] : [];
    for (const row of rows) {
      if (row && typeof row === "object" && row.id !== undefined) {
        map.set(row.id, structuredClone(row));
      }
    }
    stores.set(name, map);
  }

  function ensureStore(name) {
    if (!stores.has(name)) {
      throw new Error(`Unknown store: ${name}`);
    }
    return stores.get(name);
  }

  return {
    type: "memory",
    async get(storeName, id) {
      const val = ensureStore(storeName).get(id);
      return val ? structuredClone(val) : undefined;
    },
    async getAll(storeName) {
      return [...ensureStore(storeName).values()].map((item) => structuredClone(item));
    },
    async put(storeName, record) {
      if (!record || record.id === undefined) {
        throw new Error("Record must include an id.");
      }
      ensureStore(storeName).set(record.id, structuredClone(record));
      return record.id;
    },
    async delete(storeName, id) {
      ensureStore(storeName).delete(id);
    },
    async clear(storeName) {
      ensureStore(storeName).clear();
    },
    async exportAll() {
      const result = {};
      for (const name of STORE_NAMES) {
        result[name] = await this.getAll(name);
      }
      return result;
    },
    async replaceAll(data) {
      for (const name of STORE_NAMES) {
        const map = ensureStore(name);
        map.clear();
        const records = Array.isArray(data[name]) ? data[name] : [];
        for (const rec of records) {
          if (rec && typeof rec === "object" && rec.id !== undefined) {
            map.set(rec.id, structuredClone(rec));
          }
        }
      }
    },
  };
}

let activeStorage = null;

export function getStorage() {
  if (activeStorage) return activeStorage;
  if (typeof indexedDB !== "undefined") {
    activeStorage = createIndexedDbAdapter();
  } else {
    activeStorage = createMemoryAdapter();
  }
  return activeStorage;
}

export function setStorageAdapter(adapter) {
  activeStorage = adapter;
}

/**
 * Default settings record stored under id: "app".
 */
export const DEFAULT_ENABLED_FEATURES = {
  timetable: true,
  attendance: true,
  assignments: true,
  syllabus: true,
  heatmap: true,
  flashcards: true,
  importantQuestions: true,
  marks: true,
  pastPapers: true,
  gpa: true,
  exams: true,
  scholarships: true,
  habits: true,
  todos: true,
  stats: true,
  backExams: true,
};

export const DEFAULT_SETTINGS = {
  id: "app",
  theme: "light",
  showNepaliDate: false,
  reduceMotion: false,
  studyWindowStart: "18:00",
  studyWindowEnd: "22:00",
  notificationsEnabled: false,
  backExamsEnabled: false,
  attendanceMode: "subject",
  semesterLengthMonths: 6,
  lastBackupAt: null,
  backupReminderDays: 21,
  version: "0.1.0",
  subjectTreeMap: {},
  showExtraInOverall: false,
  enabledFeatures: { ...DEFAULT_ENABLED_FEATURES },
  autoRefreshMode: "default", // "default" (hidden 2-day), "off", or "month"
};

const storageChangeListeners = new Set();

export function onStorageChange(listener) {
  storageChangeListeners.add(listener);
  return () => storageChangeListeners.delete(listener);
}

function notifyStorageChange(storeName, action) {
  for (const fn of storageChangeListeners) {
    try {
      fn(storeName, action);
    } catch {
      // Ignore listener errors
    }
  }
}

export async function getSettings(storage = getStorage()) {
  const saved = await storage.get("settings", "app");
  return { ...DEFAULT_SETTINGS, ...(saved || {}), id: "app" };
}

export async function saveSettings(patch, storage = getStorage()) {
  const current = await getSettings(storage);
  const next = { ...current, ...patch, id: "app" };
  await storage.put("settings", next);
  return next;
}
