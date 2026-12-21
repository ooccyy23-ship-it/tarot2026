import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  setDoc,
  where,
  type Firestore,
} from "firebase/firestore";
import { getAllowedUid, isAllowedUid } from "../../auth/authAccess";
import { getFirebaseAuth } from "../../../lib/firebase";
import { getFirestoreDatabase } from "../../../lib/firestore";
import {
  makeAcSlotHeadKey,
  makeAnswerCoverageEvaluatorSlotKey,
  type AcAdoptionDecision,
  type AcSlotHead,
  type AnswerCoverageAssessment,
  type ValidateAcRevisionLinkInputV12,
} from "../types/answerCoverage";
import { diffFullPersistedFields } from "../logic/answerCoverageValidation";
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

export const FIRESTORE_QUOTA_EXCEEDED_MESSAGE =
  "Firebase 免費方案今日雲端讀寫額度已達上限（每日台灣時間 16:00 自動重置），您的資料完全安全，請於重置後再試。";

export function isQuotaExceededError(reason: unknown): boolean {
  const code = typeof reason === "object" && reason !== null && "code" in reason
    ? String((reason as { code?: unknown }).code ?? "").toLowerCase()
    : "";
  const msg = reason instanceof Error
    ? reason.message.toLowerCase()
    : typeof reason === "string"
      ? reason.toLowerCase()
      : "";
  return (
    code.includes("resource-exhausted")
    || code.includes("quota")
    || msg.includes("quota exceeded")
    || msg.includes("resource-exhausted")
  );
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

export type TransactionalAcWriteResult =
  | { status: "committed"; assessment: AnswerCoverageAssessment; head: AcSlotHead }
  | { status: "exact_resend_skipped"; assessment: AnswerCoverageAssessment }
  | { status: "head_uninitialized_blocked"; message: string }
  | { status: "conflict_blocked"; message: string }
  | { status: "unavailable"; message: string };

export async function fetchAcSlotHead(
  archiveSetId: string | null | undefined,
  recordId: string,
  evaluator: AnswerCoverageAssessment["evaluator"],
  dbOverride?: Firestore,
): Promise<AcSlotHead | null> {
  const uid = getAuthorizedUid();
  if (!uid) return null;
  const db = dbOverride ?? getFirestoreDatabase();
  const headKey = makeAcSlotHeadKey(archiveSetId, recordId, evaluator);
  const snap = await getDoc(doc(db, "users", uid, "acSlotHeads", headKey));
  return snap.exists() ? (snap.data() as AcSlotHead) : null;
}

/**
 * P4-R03 / Addendum TASK-05：所有正式新建／修訂 AC 寫入均須經此單一 Firestore 交易路徑。
 * - 禁止客戶端透過 restore_historical 繞過版本頭與併發檢核。
 * - 缺 head 時先核對雲端是否已有遺留文件，有則回傳 head_uninitialized_blocked。
 * - 檢核 expectedHeadSeq / expectedTipIds、INITIAL 空鏈、REVISED 父版必為現行 activeTip、
 *   revisionNumber 遞增、既存 assessmentId 全欄位判重。
 * - 僅於雲端交易成功後才更新本地正式快取。
 */
export async function commitAnswerCoverageTransactional(input: {
  assessment: AnswerCoverageAssessment;
  linkInput: Extract<ValidateAcRevisionLinkInputV12, { mode: "create_or_revise" }>;
  dbOverride?: Firestore;
}): Promise<TransactionalAcWriteResult> {
  const uid = getAuthorizedUid();
  if (!uid) return { status: "unavailable", message: "尚未登入授權帳號，已暫存待雲端確認，不寫入本地正式鏈。" };

  const db = input.dbOverride ?? getFirestoreDatabase();
  const { assessment, linkInput } = input;
  const headKey = makeAcSlotHeadKey(assessment.archiveSetId, assessment.recordId, assessment.evaluator);
  const headRef = doc(db, "users", uid, "acSlotHeads", headKey);
  const acRef = doc(db, "users", uid, "answerCoverageAssessments", assessment.assessmentId);

  try {
    const slotLegacySnap = await getDocs(query(
      collection(db, "users", uid, "answerCoverageAssessments"),
      where("recordId", "==", assessment.recordId),
      where("evaluator", "==", assessment.evaluator),
    ));
    const legacyInScope = slotLegacySnap.docs
      .map((d) => d.data() as AnswerCoverageAssessment)
      .filter((d) => (d.archiveSetId ?? null) === (assessment.archiveSetId ?? null));

    const txResult = await runTransaction(db, async (tx): Promise<TransactionalAcWriteResult> => {
    const existingAcSnap = await tx.get(acRef);
    if (existingAcSnap.exists()) {
      const existingAc = existingAcSnap.data() as AnswerCoverageAssessment;
      const diff = diffFullPersistedFields(existingAc, assessment as unknown as Record<string, unknown>);
      if (diff.status === "exact_resend_skipped") {
        return { status: "exact_resend_skipped", assessment: existingAc };
      }
      return {
        status: "conflict_blocked",
        message: `既有 assessmentId（${assessment.assessmentId}）欄位狀態為 ${diff.status}（差異：${diff.differingKeys.join(",") || diff.missingKeys.join(",")}），已阻擋寫入。`,
      };
    }

    const headSnap = await tx.get(headRef);
    const currentHead = headSnap.exists() ? (headSnap.data() as AcSlotHead) : null;

    if (!currentHead && legacyInScope.length > 0) {
      return {
        status: "head_uninitialized_blocked",
        message: `槽位 ${headKey} 已有 ${legacyInScope.length} 筆歷史 AC 但尚未初始化 acSlotHeads，禁止當成空鏈寫入。`,
      };
    }

    const serverSeq = currentHead?.versionSeq ?? 0;
    const serverTips = [...(currentHead?.activeTipIds ?? [])].sort();
    const expectedTips = [...linkInput.expectedTipIds].sort();
    if (serverSeq !== linkInput.expectedHeadSeq || JSON.stringify(serverTips) !== JSON.stringify(expectedTips)) {
      return {
        status: "conflict_blocked",
        message: `偵測到併發版本衝突（預期 headSeq=${linkInput.expectedHeadSeq}，雲端 headSeq=${serverSeq}），請重新載入最新分支狀態。`,
      };
    }

    if (assessment.isInitialAssessment) {
      if (serverTips.length !== 0 || assessment.revisionNumber !== 1 || assessment.supersedesAssessmentId !== null) {
        return { status: "conflict_blocked", message: "INITIAL 評估必須建立於空鏈且 revisionNumber=1、supersedesAssessmentId=null。" };
      }
    } else {
      const parentId = assessment.supersedesAssessmentId;
      if (!parentId || !serverTips.includes(parentId)) {
        return {
          status: "conflict_blocked",
          message: `REVISED 父版本（${parentId ?? "null"}）必須是雲端現行 activeTipIds 之一。`,
        };
      }
      const parentRef = doc(db, "users", uid, "answerCoverageAssessments", parentId);
      const parentSnap = await tx.get(parentRef);
      if (!parentSnap.exists()) {
        return { status: "conflict_blocked", message: `找不到父版本文件 ${parentId}。` };
      }
      const parent = parentSnap.data() as AnswerCoverageAssessment;
      if (
        parent.recordId !== assessment.recordId
        || (parent.archiveSetId ?? null) !== (assessment.archiveSetId ?? null)
        || parent.evaluator !== assessment.evaluator
        || assessment.revisionNumber !== parent.revisionNumber + 1
      ) {
        return { status: "conflict_blocked", message: "父版本與目標槽位、封存範圍、評估者或版號不相容。" };
      }
    }

    const nextTipSet = new Set(serverTips);
    if (assessment.supersedesAssessmentId) nextTipSet.delete(assessment.supersedesAssessmentId);
    nextTipSet.add(assessment.assessmentId);
    const nextTipIds = [...nextTipSet].sort();
    const supersededAdopted = Boolean(
      currentHead?.adoptedAssessmentId && assessment.supersedesAssessmentId === currentHead.adoptedAssessmentId,
    );
    const nextHead: AcSlotHead = {
      headKey,
      schemaVersion: 1,
      recordId: assessment.recordId,
      groupId: assessment.groupId,
      archiveSetId: assessment.archiveSetId ?? null,
      evaluator: assessment.evaluator,
      activeTipIds: nextTipIds,
      versionSeq: serverSeq + 1,
      activeAdoptionDecisionId: currentHead?.activeAdoptionDecisionId ?? null,
      adoptedAssessmentId: currentHead?.adoptedAssessmentId ?? null,
      adoptedHasSuccessorRevision: currentHead?.adoptedHasSuccessorRevision || supersededAdopted,
      lastMutationKind: "AC_APPEND",
      lastAppendedAssessmentId: assessment.assessmentId,
      lastDecisionId: null,
      updatedAt: new Date().toISOString(),
    };

    tx.set(acRef, stripUndefinedDeep(assessment));
    tx.set(headRef, stripUndefinedDeep(nextHead));
    return { status: "committed", assessment, head: nextHead };
  });

    if (txResult.status === "committed") {
      const localItems = listAnswerCoverageAssessments();
      const merged = [...localItems, txResult.assessment];
      replaceLocalAnswerCoverageFromCloudMerge(merged);
      if (!input.dbOverride) {
        writeAcSyncMeta(uid, {
          lastSyncedAtMs: Date.now(),
          maxCreatedAtIso: computeMaxAcCreatedAtIso(merged, readAcSyncMeta(uid)?.maxCreatedAtIso ?? ""),
        });
      }
    }
    return txResult;
  } catch (reason) {
    if (isQuotaExceededError(reason)) {
      return { status: "unavailable", message: FIRESTORE_QUOTA_EXCEEDED_MESSAGE };
    }
    throw reason;
  }
}

/** P4-R03 / P4-R11：原子提交 AC 採用／撤銷決議，同步更新 acSlotHeads 與 governanceOperationLogs */
export async function commitAcAdoptionDecisionTransactional(input: {
  decision: AcAdoptionDecision;
  expectedHeadSeq: number;
  batchId: string;
  actor: string;
  dbOverride?: Firestore;
}): Promise<{ committed: boolean; message?: string }> {
  const uid = getAuthorizedUid();
  if (!uid) return { committed: false, message: "尚未登入授權帳號。" };
  const db = input.dbOverride ?? getFirestoreDatabase();
  const { decision } = input;
  const headKey = makeAcSlotHeadKey(decision.archiveSetId, decision.recordId, decision.evaluator);
  const headRef = doc(db, "users", uid, "acSlotHeads", headKey);
  const decRef = doc(db, "users", uid, "acAdoptionDecisions", decision.decisionId);
  const logId = `log_${decision.decisionId}`;
  const logRef = doc(db, "users", uid, "governanceOperationLogs", logId);

  return runTransaction(db, async (tx) => {
    const headSnap = await tx.get(headRef);
    if (!headSnap.exists()) return { committed: false, message: "尚未初始化 acSlotHeads，無法提交採用決議。" };
    const head = headSnap.data() as AcSlotHead;
    if (head.versionSeq !== input.expectedHeadSeq) {
      return { committed: false, message: "槽位版本頭已變更，請重新整理後再決議。" };
    }
    if (decision.decisionAction === "ADOPT") {
      if (!decision.adoptedAssessmentId || !head.activeTipIds.includes(decision.adoptedAssessmentId)) {
        return { committed: false, message: "欲採用之版本不在現行 activeTipIds 中。" };
      }
    } else if (!decision.supersedesDecisionId || head.activeAdoptionDecisionId !== decision.supersedesDecisionId) {
      return { committed: false, message: "REVOKE 目標決議與現行生效決議不符。" };
    }

    const nextHead: AcSlotHead = {
      ...head,
      versionSeq: head.versionSeq + 1,
      activeAdoptionDecisionId: decision.decisionAction === "ADOPT" ? decision.decisionId : null,
      adoptedAssessmentId: decision.decisionAction === "ADOPT" ? decision.adoptedAssessmentId : null,
      adoptedHasSuccessorRevision: false,
      lastMutationKind: "ADOPTION_DECISION",
      lastAppendedAssessmentId: null,
      lastDecisionId: decision.decisionId,
      updatedAt: new Date().toISOString(),
    };
    tx.set(decRef, stripUndefinedDeep(decision));
    tx.set(headRef, stripUndefinedDeep(nextHead));
    tx.set(logRef, {
      logId,
      schemaVersion: 1,
      operationType: decision.decisionAction === "ADOPT" ? "AC_ADOPTION_ADOPT" : "AC_ADOPTION_REVOKE",
      batchId: input.batchId,
      actor: input.actor,
      affectedIds: [decision.decisionId, decision.recordId],
      summary: `${decision.decisionAction} ${decision.recordId} (${decision.evaluator})`,
      createdAt: new Date().toISOString(),
    });
    return { committed: true };
  });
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

export const AC_SYNC_COOLDOWN_MS = 30 * 60 * 1000;
const AC_CLOCK_SKEW_BUFFER_MS = 60 * 1000;

export type AcSyncMeta = {
  lastSyncedAtMs: number;
  maxCreatedAtIso: string;
};

let inFlightSync: Promise<AcCloudSyncStatus> | null = null;

function acSyncMetaKey(uid: string): string {
  return `tarot2026_ac_cloud_sync_meta_v2_${uid}`;
}

export function readAcSyncMeta(uid: string): AcSyncMeta | null {
  try {
    const raw = window.localStorage?.getItem(acSyncMetaKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AcSyncMeta>;
    if (typeof parsed.lastSyncedAtMs !== "number" || typeof parsed.maxCreatedAtIso !== "string") {
      return null;
    }
    return {
      lastSyncedAtMs: parsed.lastSyncedAtMs,
      maxCreatedAtIso: parsed.maxCreatedAtIso,
    };
  } catch {
    return null;
  }
}

function writeAcSyncMeta(uid: string, meta: AcSyncMeta): void {
  try {
    window.localStorage?.setItem(acSyncMetaKey(uid), JSON.stringify(meta));
  } catch {
    // Ignore localStorage restrictions.
  }
}

function computeMaxAcCreatedAtIso(
  items: ReadonlyArray<AnswerCoverageAssessment>,
  fallback = "",
): string {
  let maxIso = fallback;
  for (const item of items) {
    if (typeof item.createdAt === "string" && item.createdAt > maxIso) {
      maxIso = item.createdAt;
    }
  }
  return maxIso;
}

function subtractClockSkew(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(Math.max(0, ms - AC_CLOCK_SKEW_BUFFER_MS)).toISOString();
}

export async function syncAnswerCoverageWithCloud(
  dbOverride?: Firestore,
  options?: { force?: boolean },
): Promise<AcCloudSyncStatus> {
  if (inFlightSync) return inFlightSync;

  const uid = getAuthorizedUid();
  if (!uid) return { status: "unavailable", message: "尚未登入授權帳號。" };

  const localItemsBefore = listAnswerCoverageAssessments();
  const prevMeta = !dbOverride ? readAcSyncMeta(uid) : null;

  // OPT-02: Cross-tab / PWA-restart 30-min cooldown stored in localStorage (0 Reads)
  if (
    !dbOverride
    && !options?.force
    && prevMeta
    && localItemsBefore.length > 0
    && Date.now() - prevMeta.lastSyncedAtMs < AC_SYNC_COOLDOWN_MS
  ) {
    return {
      status: "synced",
      pulled: 0,
      pushed: 0,
      total: localItemsBefore.length,
    };
  }

  const task = (async (): Promise<AcCloudSyncStatus> => {
    try {
      const db = dbOverride ?? getFirestoreDatabase();
      const colRef = collection(db, "users", uid, "answerCoverageAssessments");

      let snap;
      const canIncremental =
        !options?.force
        && Boolean(prevMeta?.maxCreatedAtIso)
        && localItemsBefore.length > 0;

      if (canIncremental && prevMeta) {
        try {
          const sinceIso = subtractClockSkew(prevMeta.maxCreatedAtIso);
          snap = await getDocs(query(colRef, where("createdAt", ">", sinceIso)));
        } catch {
          // Safe fallback to full collection read on any incremental query issue
          snap = await getDocs(colRef);
        }
      } else {
        snap = await getDocs(colRef);
      }

      const cloudItems: AnswerCoverageAssessment[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data();
        if (isValidCloudAssessment(data)) {
          cloudItems.push(data);
        }
      });

      const localItems = listAnswerCoverageAssessments();
      const { merged, addedFromCloud } = mergeAnswerCoverageAssessments(localItems, cloudItems);

      if (addedFromCloud > 0 || merged.length !== localItems.length) {
        replaceLocalAnswerCoverageFromCloudMerge(merged);
      }

      if (!dbOverride) {
        writeAcSyncMeta(uid, {
          lastSyncedAtMs: Date.now(),
          maxCreatedAtIso: computeMaxAcCreatedAtIso(merged, prevMeta?.maxCreatedAtIso ?? ""),
        });
      }

      return {
        status: "synced",
        pulled: addedFromCloud,
        pushed: 0,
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
        message: reason instanceof Error ? reason.message : "AC 雲端同步失敗。",
      };
    }
  })();

  inFlightSync = task.finally(() => {
    inFlightSync = null;
  });
  return inFlightSync;
}
