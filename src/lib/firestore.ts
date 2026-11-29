import { getFirestore, type Firestore } from "firebase/firestore";
import { getFirebaseApp } from "./firebase";

export function getFirestoreDatabase(): Firestore {
  return getFirestore(getFirebaseApp());
}
