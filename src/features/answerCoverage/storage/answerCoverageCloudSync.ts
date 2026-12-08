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
import {
  makeAnswerCoverageEvaluatorSlotKey,
  type AnswerCoverageAssessment,
} from "../types/answerCoverage";
import {
  listAnswerCoverageAssessments,
  replaceLocalAnswerCoverageFromCloudMerge,
} from "./answerCoverageStorage";

export type AcCloudSyncStatus =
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

function isValidCloudAssessment(data: unknown): data is AnswerCoverageAssessment {
  if (!data || typeof data !== "object") return false;
  const obj = data as Partial<AnswerCoverageAssessment>;
  return (
    obj.schemaVersion === 1
    && typeof obj.assessmentId === "string"
    && obj.assessmentId.trim().length > 0
    && typeof obj.recordId === "string"
    && typeof obj.groupId === "string"
    && typeof obj.coverageCode === "string"
    && typeof obj.evaluator === "string"
  );
}

/**
 * Pure idempotent Append-Only merge between local and cloud AC assessments:
 * - Deduplicates by exact `assessmentId`
 * - Deduplicates identical content within the same `(recordId, archiveSetId, evaluator)` slot by `contentFingerprint`
 * - Preserves cloud-canonical item on duplicate so both devices converge to the same IDs
 */
export function mergeAnswerCoverageAssessments(
  localItems: ReadonlyArray<AnswerCoverageAssessment>,
  cloudItems: ReadonlyArray<AnswerCoverageAssessment>,
): {
  merged: AnswerCoverageAssessment[];
  localOnlyToPush: AnswerCoverageAssessment[];
  addedFromCloud: number;
} {
  const byId = new Map<string, AnswerCoverageAssessment>();
  const seenSlotFp = new Set<string>();
  const cloudIds = new Set<string>();

  const slotFpKey = (item: AnswerCoverageAssessment): string =>
    `${makeAnswerCoverageEvaluatorSlotKey(item.recordId, item.archiveSetId, item.evaluator)}::${item.contentFingerprint}`;

  for (const item of cloudItems) {
    if (!isValidCloudAssessment(item)) continue;
    cloudIds.add(item.assessmentId);
    if (!byId.has(item.assessmentId)) {
      byId.set(item.assessmentId, item);
      seenSlotFp.add(slotFpKey(item));
    }
  }

  const localOnlyToPush: AnswerCoverageAssessment[] = [];
  for (const item of localItems) {
    if (!isValidCloudAssessment(item)) continue;
    if (byId.has(item.assessmentId)) continue;
    const fpKey = slotFpKey(item);
    if (seenSlotFp.has(fpKey)) continue;
    byId.set(item.assessmentId, item);
    seenSlotFp.add(fpKey);
    localOnlyToPush.push(item);
  }

  const localIdSet = new Set(localItems.map((i) => i.assessmentId));
  const localFpSet = new Set(localItems.map((i) => slotFpKey(i)));
  let addedFromCloud = 0;
  for (const item of cloudItems) {
    if (!isValidCloudAssessment(item)) continue;
    if (!localIdSet.has(item.assessmentId) && !localFpSet.has(slotFpKey(item))) {
      addedFromCloud += 1;
    }
  }

  const merged = [...byId.values()].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.assessmentId.localeCompare(b.assessmentId),
  );

  return { merged, localOnlyToPush, addedFromCloud };
}

export async function pushAnswerCoverageAssessmentToCloud(
  assessment: AnswerCoverageAssessment,
  dbOverride?: Firestore,
): Promise<boolean> {
  const uid = getAuthorizedUid();
  if (!uid) return false;
  try {
    const db = dbOverride ?? getFirestoreDatabase();
    const docRef = doc(db, "users", uid, "answerCoverageAssessments", assessment.assessmentId);
    await setDoc(docRef, stripUndefinedDeep(assessment));
    return true;
  } catch (reason) {
    if (!isPermissionDeniedError(reason)) {
      console.warn("AC 雲端寫入暫時失敗（已保留於本機待下次同步）：", reason);
    }
    return false;
  }
}

let inFlightSync: Promise<AcCloudSyncStatus> | null = null;

export async function syncAnswerCoverageWithCloud(dbOverride?: Firestore): Promise<AcCloudSyncStatus> {
  if (inFlightSync) return inFlightSync;

  const task = (async (): Promise<AcCloudSyncStatus> => {
    const uid = getAuthorizedUid();
    if (!uid) return { status: "unavailable", message: "尚未登入授權帳號。" };

    try {
      const db = dbOverride ?? getFirestoreDatabase();
      const colRef = collection(db, "users", uid, "answerCoverageAssessments");
      const snap = await getDocs(colRef);
      const cloudItems: AnswerCoverageAssessment[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data();
        if (isValidCloudAssessment(data)) {
          cloudItems.push(data);
        }
      });

      const localItems = listAnswerCoverageAssessments();
      const { merged, localOnlyToPush, addedFromCloud } = mergeAnswerCoverageAssessments(localItems, cloudItems);

      if (addedFromCloud > 0 || merged.length !== localItems.length) {
        replaceLocalAnswerCoverageFromCloudMerge(merged);
      }

      let pushed = 0;
      for (const item of localOnlyToPush) {
        const ok = await pushAnswerCoverageAssessmentToCloud(item, db);
        if (ok) pushed += 1;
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
      return {
        status: "unavailable",
        message: reason instanceof Error ? reason.message : "AC 雲端同步失敗。",
      };
    }
  })();

  inFlightSync = task.finally(() => {
    inFlightSync = null;
  });
  return inFlightSync;
}
