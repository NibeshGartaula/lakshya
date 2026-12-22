/**
 * Optional Firebase Google Sign-In & per-user Firestore cloud sync.
 * - Uses official Firebase CDN modular ES imports (no npm / no build step).
 * - Lazy-loads Firebase only when online/needed so the app always boots offline.
 * - Keeps IndexedDB as the primary instant local store.
 * - Syncs all JSON-safe stores to `users/{uid}/sync/state` in Firestore.
 *   (Binary `pastPapers` files stay on-device to respect Firestore's 1 MB document limit.)
 */

import { STORE_NAMES, getStorage, onStorageChange } from "./storage.js";

export const FIREBASE_VERSION = "13.5.1";

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDFPdRZZruGRvcCWDmbtnWcCk2zc9hL-X4",
  authDomain: "lakshya-bacb9.firebaseapp.com",
  projectId: "lakshya-bacb9",
  storageBucket: "lakshya-bacb9.firebasestorage.app",
  messagingSenderId: "3631910726",
  appId: "1:3631910726:web:c378f19efa7ace182f1f47",
};

// Exclude pastPapers because uploaded PDFs/images are large binary blobs
export const SYNC_STORE_NAMES = STORE_NAMES.filter((name) => name !== "pastPapers");

const LAST_SYNC_STORAGE_KEY = "lakshya_last_cloud_sync_iso";
const PUSH_DEBOUNCE_MS = 1800;

let firebaseInitPromise = null;
let firebaseModules = null;
let authInstance = null;
let dbInstance = null;
let currentUser = null;
let syncStatus = "idle"; // idle | signed-out | offline | syncing | synced | error
let statusMessage = "Not signed in. Your data stays on this device.";
let lastSyncedAt = readLocalSyncTimestamp();
let pushTimer = null;
let isApplyingRemote = false;
let changeUnsubscribe = null;

const stateListeners = new Set();

function readLocalSyncTimestamp() {
  try {
    return localStorage.getItem(LAST_SYNC_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

function writeLocalSyncTimestamp(iso) {
  lastSyncedAt = iso;
  try {
    if (iso) {
      localStorage.setItem(LAST_SYNC_STORAGE_KEY, iso);
    } else {
      localStorage.removeItem(LAST_SYNC_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function emitState() {
  const snapshot = getCloudSyncState();
  for (const fn of stateListeners) {
    try {
      fn(snapshot);
    } catch {
      // Ignore listener errors
    }
  }
}

export function getCloudSyncState() {
  return {
    user: currentUser
      ? {
          uid: currentUser.uid,
          email: currentUser.email || "",
          displayName: currentUser.displayName || currentUser.email || "Student",
        }
      : null,
    status: syncStatus,
    message: statusMessage,
    lastSyncedAt,
    online: typeof navigator === "undefined" ? true : navigator.onLine !== false,
  };
}

export function subscribeCloudSync(listener) {
  stateListeners.add(listener);
  return () => stateListeners.delete(listener);
}

function setStatus(status, message) {
  syncStatus = status;
  statusMessage = message;
  emitState();
}

function sanitizeForFirestore(value) {
  // Strip undefined values and non-JSON-serializable entries safely
  return JSON.parse(JSON.stringify(value));
}

async function buildSyncPayload(storage = getStorage()) {
  const data = {};
  for (const name of SYNC_STORE_NAMES) {
    const rows = await storage.getAll(name);
    data[name] = sanitizeForFirestore(Array.isArray(rows) ? rows : []);
  }
  const nowIso = new Date().toISOString();
  return {
    app: "lakshya",
    schemaVersion: 1,
    updatedAtIso: nowIso,
    data,
  };
}

function hasAnyStudyRecords(data) {
  if (!data || typeof data !== "object") return false;
  return SYNC_STORE_NAMES.some(
    (name) => name !== "settings" && Array.isArray(data[name]) && data[name].length > 0
  );
}

async function applyRemoteDataLocally(remoteData, remoteUpdatedAtIso) {
  const storage = getStorage();
  const localPastPapers = await storage.getAll("pastPapers");
  const merged = {};
  for (const name of STORE_NAMES) {
    if (name === "pastPapers") {
      merged[name] = localPastPapers;
    } else {
      merged[name] = Array.isArray(remoteData?.[name]) ? remoteData[name] : [];
    }
  }
  isApplyingRemote = true;
  try {
    await storage.replaceAll(merged);
  } finally {
    isApplyingRemote = false;
  }
  writeLocalSyncTimestamp(remoteUpdatedAtIso || new Date().toISOString());
}

async function ensureFirebase() {
  if (firebaseModules && authInstance && dbInstance) {
    return { ...firebaseModules, auth: authInstance, db: dbInstance };
  }
  if (firebaseInitPromise) return firebaseInitPromise;

  firebaseInitPromise = (async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      throw new Error("You are offline. Connect to the internet to use Google Sign-In and cloud sync.");
    }

    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
    const [appMod, authMod, fsMod] = await Promise.all([
      import(`${base}/firebase-app.js`),
      import(`${base}/firebase-auth.js`),
      import(`${base}/firebase-firestore.js`),
    ]);

    const app = appMod.getApps?.().length
      ? appMod.getApp()
      : appMod.initializeApp(FIREBASE_CONFIG);

    const auth = authMod.getAuth(app);

    let db;
    try {
      db = fsMod.initializeFirestore(app, {
        localCache: fsMod.persistentLocalCache({
          tabManager: fsMod.persistentMultipleTabManager(),
        }),
      });
    } catch {
      db = fsMod.getFirestore(app);
    }

    firebaseModules = { appMod, authMod, fsMod };
    authInstance = auth;
    dbInstance = db;

    // Handle redirect sign-in results if a popup fallback happened
    try {
      await authMod.getRedirectResult(auth);
    } catch {
      // Ignore redirect errors when no redirect occurred
    }

    authMod.onAuthStateChanged(auth, async (user) => {
      currentUser = user || null;
      if (!currentUser) {
        setStatus("signed-out", "Not signed in. Your data stays on this device.");
        return;
      }
      setStatus("syncing", `Signed in as ${currentUser.email || currentUser.displayName}. Syncing...`);
      await syncWithCloud();
    });

    return { appMod, authMod, fsMod, auth, db };
  })().catch((err) => {
    firebaseInitPromise = null;
    throw err;
  });

  return firebaseInitPromise;
}

export async function initCloudSync() {
  if (!changeUnsubscribe) {
    changeUnsubscribe = onStorageChange((storeName) => {
      if (isApplyingRemote || storeName === "pastPapers" || !currentUser) return;
      scheduleCloudPush();
    });
  }

  if (typeof window !== "undefined") {
    window.addEventListener("online", () => {
      if (currentUser) {
        syncWithCloud();
      } else {
        emitState();
      }
    });
    window.addEventListener("offline", () => {
      if (currentUser) {
        setStatus("offline", "Offline — changes saved locally and will sync when back online.");
      } else {
        emitState();
      }
    });
  }

  // Only pre-connect when online so offline boot never stalls or throws
  if (typeof navigator === "undefined" || navigator.onLine !== false) {
    ensureFirebase().catch(() => {
      // Stay silent on boot if CDN is unreachable
    });
  }
}

export function scheduleCloudPush() {
  if (!currentUser) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    pushLocalToCloud().catch(() => {
      // Error status is already emitted inside pushLocalToCloud
    });
  }, PUSH_DEBOUNCE_MS);
}

export async function pushLocalToCloud() {
  if (!currentUser) return { ok: false, reason: "signed-out" };
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setStatus("offline", "Offline — changes saved locally and will sync when back online.");
    return { ok: false, reason: "offline" };
  }

  try {
    const { fsMod, db } = await ensureFirebase();
    setStatus("syncing", "Saving your study data to the cloud...");
    const payload = await buildSyncPayload();
    const ref = fsMod.doc(db, "users", currentUser.uid, "sync", "state");
    await fsMod.setDoc(ref, {
      ...payload,
      updatedAt: fsMod.serverTimestamp(),
    });
    writeLocalSyncTimestamp(payload.updatedAtIso);
    setStatus("synced", `Synced with cloud (${formatShortTime(payload.updatedAtIso)}).`);
    return { ok: true, updatedAtIso: payload.updatedAtIso };
  } catch (err) {
    setStatus("error", err?.message || "Could not sync to cloud. Data is still safe on this device.");
    return { ok: false, error: err?.message };
  }
}

export async function syncWithCloud({ onDataPulled } = {}) {
  if (!currentUser) return { ok: false, reason: "signed-out" };
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setStatus("offline", "Offline — changes saved locally and will sync when back online.");
    return { ok: false, reason: "offline" };
  }

  try {
    const { fsMod, db } = await ensureFirebase();
    setStatus("syncing", "Checking cloud data...");
    const ref = fsMod.doc(db, "users", currentUser.uid, "sync", "state");
    const snap = await fsMod.getDoc(ref);
    const localExport = await buildSyncPayload();
    const localHasData = hasAnyStudyRecords(localExport.data);

    if (snap.exists()) {
      const remote = snap.data();
      const remoteIso = remote?.updatedAtIso || null;
      const remoteMs = remoteIso ? Date.parse(remoteIso) : 0;
      const lastSyncMs = lastSyncedAt ? Date.parse(lastSyncedAt) : 0;

      if (!localHasData || (remoteMs > lastSyncMs && remote?.data)) {
        await applyRemoteDataLocally(remote.data, remoteIso);
        setStatus("synced", `Restored cloud data (${formatShortTime(remoteIso)}).`);
        if (typeof onDataPulled === "function") onDataPulled();
        return { ok: true, direction: "pulled", updatedAtIso: remoteIso };
      }
    }

    // Either no cloud data exists yet, or local device has newer changes
    return await pushLocalToCloud();
  } catch (err) {
    setStatus("error", err?.message || "Cloud sync failed. Your local data is untouched.");
    return { ok: false, error: err?.message };
  }
}

export async function signInWithGoogle() {
  const { authMod, auth } = await ensureFirebase();
  const provider = new authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  try {
    const cred = await authMod.signInWithPopup(auth, provider);
    currentUser = cred.user;
    return currentUser;
  } catch (err) {
    const code = err?.code || "";
    if (
      code === "auth/popup-blocked" ||
      code === "auth/operation-not-supported-in-environment"
    ) {
      await authMod.signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

export async function signOutFromCloud() {
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
  const { authMod, auth } = await ensureFirebase();
  await authMod.signOut(auth);
  currentUser = null;
  setStatus("signed-out", "Signed out. Your local data is still on this device.");
}

function formatShortTime(iso) {
  if (!iso) return "just now";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
