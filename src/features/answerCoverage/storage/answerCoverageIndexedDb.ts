import type { AnswerCoverageAssessment } from "../types/answerCoverage";

const DB_NAME = "tarot2026_ac_store_v1";
const DB_VERSION = 1;
const STORE_NAME = "assessments";

let openDbPromise: Promise<IDBDatabase> | null = null;

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== "undefined" && indexedDB !== null;
}

function openAcDatabase(): Promise<IDBDatabase> {
  if (!isIndexedDbAvailable()) {
    return Promise.reject(new Error("IndexedDB unavailable"));
  }
  if (openDbPromise) return openDbPromise;

  openDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "assessmentId" });
          store.createIndex("by_recordId", "recordId", { unique: false });
          store.createIndex("by_createdAt", "createdAt", { unique: false });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          openDbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        openDbPromise = null;
        reject(request.error ?? new Error("Failed to open AC IndexedDB"));
      };
      request.onblocked = () => {
        openDbPromise = null;
        reject(new Error("AC IndexedDB open blocked"));
      };
    } catch (reason) {
      openDbPromise = null;
      reject(reason);
    }
  });

  return openDbPromise;
}

export async function readAllAssessmentsFromIdb(): Promise<AnswerCoverageAssessment[] | null> {
  if (!isIndexedDbAvailable()) return null;
  try {
    const db = await openAcDatabase();
    return await new Promise<AnswerCoverageAssessment[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as AnswerCoverageAssessment[]) : [];
        resolve(rows);
      };
      req.onerror = () => reject(req.error ?? new Error("Failed to read AC IndexedDB"));
    });
  } catch {
    return null;
  }
}

export async function replaceAllAssessmentsInIdb(
  items: ReadonlyArray<AnswerCoverageAssessment>,
): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  try {
    const db = await openAcDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      for (const item of items) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to write AC IndexedDB"));
      tx.onabort = () => reject(tx.error ?? new Error("AC IndexedDB transaction aborted"));
    });
    return true;
  } catch {
    return false;
  }
}

export async function clearAssessmentsInIdbForTests(): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openAcDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore test cleanup errors.
  }
}
