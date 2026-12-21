import {
  collection,
  doc,
  getDocs,
  setDoc,
  type Firestore,
} from "firebase/firestore";
import { getAllowedUid, isAllowedUid } from "../../auth/authAccess";
import { getFirebaseAuth } from "../../../lib/firebase";
import { getFirestoreDatabase } from "../../../lib/firestore";
import type { SelfReflectionSupplement } from "../types/selfReflection";
import {
  FIRESTORE_QUOTA_EXCEEDED_MESSAGE,
  isQuotaExceededError,
} from "../../answerCoverage/storage/answerCoverageCloudSync";
import {
  listSelfReflectionSupplements,
  replaceLocalSelfReflectionsFromCloudMerge,
} from "./selfReflectionStorage";

export type SelfReflectionCloudSyncStatus =
  | { status: "synced"; pulled: number; pushed: number; total: number }
  | { status: "rules_required" }
  | { status: "unavailable"; message: string };

function getAuthorizedUid(): string | null {
  try {
    const uid = getFirebaseAuth().currentUser?.uid;
    if (!uid || !isAllowedUid(uid, getAllowedUid())) return null;
    return uid;
  } catch {
    return null;
  }
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function isPermissionDeniedError(reason: unknown): boolean {
  const code = typeof reason === "object" && reason !== null && "code" in reason
    ? String((reason as { code?: unknown }).code ?? "")
    : "";
  return code === "permission-denied" || code.includes("permission-denied");
}

function isValidCloudSupplement(data: unknown): data is SelfReflectionSupplement {
  if (!data || typeof data !== "object") return false;
  const obj = data as Partial<SelfReflectionSupplement>;
  return (
    obj.schemaVersion === 1
    && typeof obj.supplementId === "string"
    && obj.supplementId.trim().length > 0
    && typeof obj.relatedObservationId === "string"
    && typeof obj.recordType === "string"
  );
}

/**
 * Pure idempotent Append-Only merge between local and cloud self-reflection / reality supplements:
 * - Deduplicates by exact `supplementId` and by `contentFingerprint`
 */
export function mergeSelfReflectionSupplements(
  localItems: ReadonlyArray<SelfReflectionSupplement>,
  cloudItems: ReadonlyArray<SelfReflectionSupplement>,
): {
  merged: SelfReflectionSupplement[];
  localOnlyToPush: SelfReflectionSupplement[];
  addedFromCloud: number;
} {
  const byId = new Map<string, SelfReflectionSupplement>();
  const seenFp = new Set<string>();

  for (const item of cloudItems) {
    if (!isValidCloudSupplement(item)) continue;
    if (!byId.has(item.supplementId)) {
      byId.set(item.supplementId, item);
      if (item.contentFingerprint) seenFp.add(item.contentFingerprint);
    }
  }

  const localOnlyToPush: SelfReflectionSupplement[] = [];
  for (const item of localItems) {
    if (!isValidCloudSupplement(item)) continue;
    if (byId.has(item.supplementId)) continue;
    if (item.contentFingerprint && seenFp.has(item.contentFingerprint)) continue;
    byId.set(item.supplementId, item);
    if (item.contentFingerprint) seenFp.add(item.contentFingerprint);
    localOnlyToPush.push(item);
  }

  const localIds = new Set(localItems.map((i) => i.supplementId));
  const localFps = new Set(localItems.map((i) => i.contentFingerprint).filter(Boolean));
  let addedFromCloud = 0;
  for (const item of cloudItems) {
    if (!isValidCloudSupplement(item)) continue;
    if (!localIds.has(item.supplementId) && !(item.contentFingerprint && localFps.has(item.contentFingerprint))) {
      addedFromCloud += 1;
    }
  }

  const merged = [...byId.values()].sort(
    (a, b) => b.assessmentDate.localeCompare(a.assessmentDate) || b.createdAt.localeCompare(a.createdAt),
  );

  return { merged, localOnlyToPush, addedFromCloud };
}

export async function pushSelfReflectionSupplementToCloud(
  supplement: SelfReflectionSupplement,
  dbOverride?: Firestore,
): Promise<boolean> {
  const uid = getAuthorizedUid();
  if (!uid) return false;
  try {
    const db = dbOverride ?? getFirestoreDatabase();
    const docRef = doc(db, "users", uid, "selfReflectionSupplements", supplement.supplementId);
    await setDoc(docRef, stripUndefinedDeep(supplement));
    return true;
  } catch (reason) {
    if (!isPermissionDeniedError(reason)) {
      console.warn("補充檢核雲端寫入暫時失敗（已保留於本機待下次同步）：", reason);
    }
    return false;
  }
}

export const SELF_REFLECTION_SYNC_COOLDOWN_MS = 30 * 60 * 1000;

let inFlightSync: Promise<SelfReflectionCloudSyncStatus> | null = null;

function selfReflectionSyncKey(uid: string): string {
  return `tarot2026_self_reflection_synced_at_v1_${uid}`;
}

function readLastSelfReflectionSyncMs(uid: string): number {
  try {
    const raw = window.localStorage?.getItem(selfReflectionSyncKey(uid));
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeLastSelfReflectionSyncMs(uid: string, ts: number): void {
  try {
    window.localStorage?.setItem(selfReflectionSyncKey(uid), String(ts));
  } catch {
    // Ignore localStorage restrictions.
  }
}

export async function syncSelfReflectionsWithCloud(
  dbOverride?: Firestore,
  options?: { force?: boolean },
): Promise<SelfReflectionCloudSyncStatus> {
  if (inFlightSync) return inFlightSync;

  const uid = getAuthorizedUid();
  if (!uid) return { status: "unavailable", message: "尚未登入授權帳號。" };

  // OPT-03: 30-min localStorage cooldown to avoid full collection scan on every login/refresh
  if (!dbOverride && !options?.force) {
    const lastMs = readLastSelfReflectionSyncMs(uid);
    const localItems = listSelfReflectionSupplements();
    if (lastMs > 0 && Date.now() - lastMs < SELF_REFLECTION_SYNC_COOLDOWN_MS) {
      return {
        status: "synced",
        pulled: 0,
        pushed: 0,
        total: localItems.length,
      };
    }
  }

  const task = (async (): Promise<SelfReflectionCloudSyncStatus> => {
    try {
      const db = dbOverride ?? getFirestoreDatabase();
      const colRef = collection(db, "users", uid, "selfReflectionSupplements");
      const snap = await getDocs(colRef);
      const cloudItems: SelfReflectionSupplement[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data();
        if (isValidCloudSupplement(data)) {
          cloudItems.push(data);
        }
      });

      const localItems = listSelfReflectionSupplements();
      const { merged, localOnlyToPush, addedFromCloud } = mergeSelfReflectionSupplements(localItems, cloudItems);

      if (addedFromCloud > 0 || merged.length !== localItems.length) {
        replaceLocalSelfReflectionsFromCloudMerge(merged);
      }

      let pushed = 0;
      for (const item of localOnlyToPush) {
        const ok = await pushSelfReflectionSupplementToCloud(item, db);
        if (ok) pushed += 1;
      }

      if (!dbOverride) {
        writeLastSelfReflectionSyncMs(uid, Date.now());
      }

      return {
        status: "synced",
        pulled: addedFromCloud,
        pushed,
        total: merged.length,
      };
    } catch (reason) {
      if (isPermissionDeniedError(reason)) {
        return { status: "rules_required" };
      }
      if (isQuotaExceededError(reason)) {
        return { status: "unavailable", message: FIRESTORE_QUOTA_EXCEEDED_MESSAGE };
      }
      return {
        status: "unavailable",
        message: reason instanceof Error ? reason.message : "補充檢核雲端同步失敗。",
      };
    }
  })();

  inFlightSync = task.finally(() => {
    inFlightSync = null;
  });
  return inFlightSync;
}
