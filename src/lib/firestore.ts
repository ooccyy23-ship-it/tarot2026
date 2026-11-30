import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";
import { getFirebaseApp } from "./firebase";

let cachedFirestore: Firestore | null = null;

export function getFirestoreDatabase(): Firestore {
  if (cachedFirestore) return cachedFirestore;
  const app = getFirebaseApp();
  try {
    cachedFirestore = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    // Fallback if Firestore was already initialized or IndexedDB is restricted (e.g. private browsing).
    cachedFirestore = getFirestore(app);
  }
  return cachedFirestore;
}
