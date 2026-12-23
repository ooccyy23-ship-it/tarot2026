import type { Firestore } from "firebase/firestore";
import {
  AC_RULE_VERSION,
  makeAnswerCoverageEvaluatorSlotKey,
  type AnswerCoverageAssessment,
  type AnswerCoverageDraftInput,
  type AnswerCoverageEvaluator,
} from "../types/answerCoverage";
import {
  buildAnswerCoverageContentFingerprint,
  normalizeReasonCodes,
  normalizeSecondaryDirections,
  validateAnswerCoverageDraft,
} from "../logic/answerCoverageValidation";
import { buildAcBranchGraph } from "../logic/answerCoverageMetrics";
import {
  clearAssessmentsInIdbForTests,
  isIndexedDbAvailable,
  readAllAssessmentsFromIdb,
  replaceAllAssessmentsInIdb,
} from "./answerCoverageIndexedDb";

const AC_STORAGE_KEY = "tarot2026:answer-coverage-assessments:v1";
const AC_IDB_MIGRATED_KEY = "tarot2026:ac-idb-migrated:v1";
const AC_PENDING_QUEUE_STORAGE_KEY = "tarot2026:answer-coverage-pending-queue:v1";
const AC_BROADCAST_CHANNEL_NAME = "tarot2026_ac_sync";
export const AC_ASSESSMENTS_CHANGED_EVENT = "tarot:ac-assessments-changed";
export const AC_PENDING_QUEUE_CHANGED_EVENT = "tarot:ac-pending-queue-changed";
export const STORAGE_QUOTA_WARNING_EVENT = "tarot:storage-quota-warning";

// SYS-01 + SYS-06: Module-level memory cache + IndexedDB Write-Through + BroadcastChannel sync
let cachedRawJson: string | null = null;
let cachedSortedAssessments: AnswerCoverageAssessment[] | null = null;
let idbHydrated = false;
let storageListenerBound = false;
let broadcastChannel: BroadcastChannel | null = null;

export function invalidateAnswerCoverageMemoryCache(): void {
  cachedRawJson = null;
  cachedSortedAssessments = null;
}

export function isAnswerCoverageIdbActive(): boolean {
  return idbHydrated;
}

function sortAssessments(items: ReadonlyArray<AnswerCoverageAssessment>): AnswerCoverageAssessment[] {
  return [...items].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.revisionNumber - b.revisionNumber,
  );
}

function ensureBroadcastChannel(): void {
  if (broadcastChannel || typeof BroadcastChannel === "undefined") return;
  try {
    broadcastChannel = new BroadcastChannel(AC_BROADCAST_CHANNEL_NAME);
    broadcastChannel.onmessage = (event) => {
      if (event.data?.type === "ac_updated") {
        void hydrateAnswerCoverageStore();
      }
    };
  } catch {
    broadcastChannel = null;
  }
}

function notifyOtherTabsAcUpdated(): void {
  ensureBroadcastChannel();
  try {
    broadcastChannel?.postMessage({ type: "ac_updated" });
  } catch {
    // Ignore BroadcastChannel errors.
  }
}

/**
 * SYS-06: 應用啟動預熱 IndexedDB 並自動平滑遷移既有 localStorage 資料（無損聯集合併）。
 * 若環境不支援 IndexedDB（無痕模式／jsdom），無縫降級回 localStorage + 記憶體快取。
 */
export async function hydrateAnswerCoverageStore(): Promise<AnswerCoverageAssessment[]> {
  ensureStorageListener();
  ensureBroadcastChannel();
  const localItems = readRawList();

  if (!isIndexedDbAvailable()) {
    idbHydrated = false;
    cachedSortedAssessments = sortAssessments(localItems);
    return listAnswerCoverageAssessments();
  }

  const idbItems = await readAllAssessmentsFromIdb();
  if (idbItems === null) {
    idbHydrated = false;
    cachedSortedAssessments = sortAssessments(localItems);
    return listAnswerCoverageAssessments();
  }

  // Lossless union merge by assessmentId (protects against any pre-migration local writes)
  const byId = new Map<string, AnswerCoverageAssessment>();
  for (const item of localItems) byId.set(item.assessmentId, item);
  for (const item of idbItems) byId.set(item.assessmentId, item);
  const merged = sortAssessments([...byId.values()]);

  const alreadyMigrated = canUseLocalStorage() && window.localStorage.getItem(AC_IDB_MIGRATED_KEY) === "1";
  if ((!alreadyMigrated && merged.length > 0) || merged.length > idbItems.length) {
    const wrote = await replaceAllAssessmentsInIdb(merged);
    if (wrote && canUseLocalStorage()) {
      try {
        window.localStorage.setItem(AC_IDB_MIGRATED_KEY, "1");
      } catch {
        // Ignore quota error for tiny migration flag.
      }
    }
  }

  idbHydrated = true;
  cachedSortedAssessments = merged;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(AC_ASSESSMENTS_CHANGED_EVENT));
  }
  return listAnswerCoverageAssessments();
}

function isQuotaExceededError(reason: unknown): boolean {
  if (!reason || typeof reason !== "object") return false;
  const err = reason as { name?: unknown; code?: unknown };
  return err.name === "QuotaExceededError"
    || err.name === "NS_ERROR_DOM_QUOTA_REACHED"
    || err.code === 22
    || err.code === 1014;
}

function dispatchQuotaWarning(context: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(STORAGE_QUOTA_WARNING_EVENT, {
    detail: {
      context,
      message: `瀏覽器本機儲存空間已滿（${context}），請儘快於「抽牌資料庫 → 匯出完整 JSON 備份」保存資料並清理瀏覽器暫存。`,
    },
  }));
}

function ensureStorageListener(): void {
  if (storageListenerBound || typeof window === "undefined") return;
  storageListenerBound = true;
  window.addEventListener("storage", (event) => {
    if (event.key === AC_STORAGE_KEY || event.key === null) {
      invalidateAnswerCoverageMemoryCache();
      window.dispatchEvent(new CustomEvent(AC_ASSESSMENTS_CHANGED_EVENT));
    }
    if (event.key === AC_PENDING_QUEUE_STORAGE_KEY || event.key === null) {
      window.dispatchEvent(new CustomEvent(AC_PENDING_QUEUE_CHANGED_EVENT));
    }
  });
}

function writePendingQueue(entries: PendingAnswerCoverageEntry[]): void {
  if (!canUseLocalStorage()) return;
  try {
    window.localStorage.setItem(AC_PENDING_QUEUE_STORAGE_KEY, JSON.stringify(entries));
  } catch (reason) {
    if (isQuotaExceededError(reason)) {
      dispatchQuotaWarning("AC 離線佇列");
      return;
    }
    throw reason;
  }
  window.dispatchEvent(new CustomEvent(AC_PENDING_QUEUE_CHANGED_EVENT));
}

export type PendingAnswerCoverageEntry = {
  queuedAt: string;
  reason: string;
  assessment: AnswerCoverageAssessment;
};

export type GovernedAppendOutcome =
  | { status: "committed"; assessment: AnswerCoverageAssessment }
  | { status: "exact_resend_skipped"; assessment: AnswerCoverageAssessment }
  | { status: "queued_offline_pending"; assessment: AnswerCoverageAssessment; message: string }
  | { status: "conflict_blocked"; message: string }
  | { status: "head_uninitialized_blocked"; message: string };

export function listPendingAnswerCoverageQueue(): PendingAnswerCoverageEntry[] {
  if (!canUseLocalStorage()) return [];
  try {
    const raw = window.localStorage.getItem(AC_PENDING_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingAnswerCoverageEntry[]) : [];
  } catch {
    return [];
  }
}

export function enqueuePendingAnswerCoverage(assessment: AnswerCoverageAssessment, reason: string): void {
  if (!canUseLocalStorage()) return;
  const current = listPendingAnswerCoverageQueue();
  if (current.some((entry) => entry.assessment.assessmentId === assessment.assessmentId)) return;
  writePendingQueue([...current, { queuedAt: new Date().toISOString(), reason, assessment }]);
}

export function removePendingAnswerCoverageById(assessmentId: string): void {
  if (!canUseLocalStorage()) return;
  const current = listPendingAnswerCoverageQueue();
  const next = current.filter((entry) => entry.assessment.assessmentId !== assessmentId);
  if (next.length !== current.length) {
    writePendingQueue(next);
  }
}

export type FlushPendingQueueSummary = {
  total: number;
  committed: number;
  skipped: number;
  blocked: number;
  unavailable: number;
};

export async function flushPendingAnswerCoverageQueue(
  dbOverride?: Firestore,
): Promise<FlushPendingQueueSummary> {
  const queue = listPendingAnswerCoverageQueue();
  const summary: FlushPendingQueueSummary = {
    total: queue.length,
    committed: 0,
    skipped: 0,
    blocked: 0,
    unavailable: 0,
  };
  if (queue.length === 0) return summary;

  const cloudMod = await import("./answerCoverageCloudSync");
  const remaining: PendingAnswerCoverageEntry[] = [];
  const committedItems: AnswerCoverageAssessment[] = [];

  for (const entry of queue) {
    const candidate = entry.assessment;
    let head;
    try {
      head = await cloudMod.fetchAcSlotHead(
        candidate.archiveSetId ?? null,
        candidate.recordId,
        candidate.evaluator,
        dbOverride,
      );
    } catch (reason) {
      summary.unavailable += 1;
      remaining.push({
        ...entry,
        reason: reason instanceof Error ? reason.message : "無法連線雲端讀取槽位版本頭。",
      });
      continue;
    }

    try {
      const txResult = await cloudMod.commitAnswerCoverageTransactional({
        assessment: candidate,
        linkInput: {
          mode: "create_or_revise",
          expectedHeadSeq: head?.versionSeq ?? 0,
          expectedTipIds: head?.activeTipIds ?? [],
        },
        dbOverride,
      });
      if (txResult.status === "committed") {
        summary.committed += 1;
        committedItems.push(txResult.assessment);
      } else if (txResult.status === "exact_resend_skipped") {
        summary.skipped += 1;
        committedItems.push(txResult.assessment);
      } else if (txResult.status === "unavailable") {
        summary.unavailable += 1;
        remaining.push({ ...entry, reason: txResult.message });
      } else {
        summary.blocked += 1;
        remaining.push({ ...entry, reason: txResult.message });
      }
    } catch (reason) {
      summary.blocked += 1;
      remaining.push({
        ...entry,
        reason: reason instanceof Error ? reason.message : "雲端交易補送失敗。",
      });
    }
  }

  writePendingQueue(remaining);

  if (committedItems.length > 0) {
    const currentLocal = readRawList();
    const byId = new Map<string, AnswerCoverageAssessment>();
    for (const item of currentLocal) byId.set(item.assessmentId, item);
    for (const item of committedItems) byId.set(item.assessmentId, item);
    writeRawList([...byId.values()]);
  }

  return summary;
}

export type AppendAssessmentOutcome =
  | { status: "created_initial"; assessment: AnswerCoverageAssessment }
  | { status: "appended_revision"; assessment: AnswerCoverageAssessment }
  | { status: "duplicate_skipped"; assessment: AnswerCoverageAssessment };

function canUseLocalStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function readRawList(): AnswerCoverageAssessment[] {
  if (!canUseLocalStorage()) return [];
  try {
    const raw = window.localStorage.getItem(AC_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AnswerCoverageAssessment[]) : [];
  } catch {
    return [];
  }
}

function writeRawList(items: AnswerCoverageAssessment[]): void {
  ensureStorageListener();
  ensureBroadcastChannel();
  const sorted = sortAssessments(items);
  cachedSortedAssessments = sorted;

  // SYS-06: Write-Through to IndexedDB when available (no 5 MB limit)
  if (isIndexedDbAvailable()) {
    void replaceAllAssessmentsInIdb(sorted).then((ok) => {
      if (ok) {
        idbHydrated = true;
        notifyOtherTabsAcUpdated();
      }
    });
  }

  if (canUseLocalStorage()) {
    const serialized = JSON.stringify(sorted);
    try {
      window.localStorage.setItem(AC_STORAGE_KEY, serialized);
      cachedRawJson = serialized;
    } catch (reason) {
      if (isQuotaExceededError(reason)) {
        // If IndexedDB is active, data is already safely persisted in IDB; only warn if fallback-only
        if (!idbHydrated) {
          dispatchQuotaWarning("AC 評估本機快取");
        }
      } else {
        throw reason;
      }
    }
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(AC_ASSESSMENTS_CHANGED_EVENT));
  }
}

function generateAssessmentId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `aca_${ts}_${rand}`;
}

export function listAnswerCoverageAssessments(): AnswerCoverageAssessment[] {
  ensureStorageListener();

  // SYS-06: When IndexedDB is hydrated, memory cache is authoritative (O(1), synchronous)
  if (idbHydrated && cachedSortedAssessments !== null) {
    return cachedSortedAssessments.map((item) => ({
      ...item,
      limitationReasonCodes: [...item.limitationReasonCodes],
      secondaryResearchDirections: [...(item.secondaryResearchDirections ?? [])],
    }));
  }

  if (!canUseLocalStorage()) return [];
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(AC_STORAGE_KEY);
  } catch {
    return [];
  }
  if (!raw) {
    cachedRawJson = null;
    cachedSortedAssessments = [];
    return [];
  }
  if (raw !== cachedRawJson || cachedSortedAssessments === null) {
    try {
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? (parsed as AnswerCoverageAssessment[]) : [];
      cachedRawJson = raw;
      cachedSortedAssessments = sortAssessments(list);
    } catch {
      cachedRawJson = null;
      cachedSortedAssessments = [];
      return [];
    }
  }
  return cachedSortedAssessments.map((item) => ({
    ...item,
    limitationReasonCodes: [...item.limitationReasonCodes],
    secondaryResearchDirections: [...(item.secondaryResearchDirections ?? [])],
  }));
}

export function listAssessmentsForRecord(
  recordId: string,
  archiveSetId: string | null = null,
): AnswerCoverageAssessment[] {
  const normalizedArchive = archiveSetId ?? null;
  return listAnswerCoverageAssessments().filter(
    (item) => item.recordId === recordId && (item.archiveSetId ?? null) === normalizedArchive,
  );
}

export function listAssessmentsForGroup(
  groupId: string,
  archiveSetId?: string | null,
): AnswerCoverageAssessment[] {
  return listAnswerCoverageAssessments().filter((item) => {
    if (item.groupId !== groupId) return false;
    if (archiveSetId !== undefined && (item.archiveSetId ?? null) !== (archiveSetId ?? null)) return false;
    return true;
  });
}

export function getEvaluatorChainForSlot(
  allAssessments: ReadonlyArray<AnswerCoverageAssessment>,
  recordId: string,
  archiveSetId: string | null,
  evaluator: AnswerCoverageEvaluator,
): AnswerCoverageAssessment[] {
  const targetKey = makeAnswerCoverageEvaluatorSlotKey(recordId, archiveSetId, evaluator);
  return allAssessments
    .filter(
      (item) =>
        makeAnswerCoverageEvaluatorSlotKey(item.recordId, item.archiveSetId, item.evaluator) === targetKey,
    )
    .sort((a, b) => (a.revisionNumber - b.revisionNumber) || a.createdAt.localeCompare(b.createdAt));
}

/**
 * 獨立追加式保存（Append-Only）：
 * 1. 嚴格驗證所有 AC Draft 0.1 欄位與 AR 連動規則。
 * 2. 冪等保護：若相同 (recordId, archiveSetId, evaluator) 已存在完全相同 contentFingerprint 或 assessmentId，
 *    直接回傳 duplicate_skipped，絕不產生無意義的修訂版本。
 * 3. 首評保護：若尚未有同評估者紀錄，建立 revisionNumber=1 / isInitialAssessment=true；
 *    若已有紀錄，追加建立 revisionNumber+1 / supersedesAssessmentId=prev.assessmentId，不覆寫首次評估。
 */
export function appendAnswerCoverageAssessment(
  draft: AnswerCoverageDraftInput,
): AppendAssessmentOutcome {
  const validation = validateAnswerCoverageDraft(draft);
  if (!validation.valid) {
    throw new Error(validation.errors[0] ?? "AC 評估欄位驗證失敗。");
  }

  const archiveSetId = draft.archiveSetId ?? null;
  const isHistoricalRestore = draft.writeMode === "restore_historical";
  const limitationReasonCodes = normalizeReasonCodes(draft.limitationReasonCodes ?? []);
  const primaryResearchDirection = draft.primaryResearchDirection ?? null;
  const secondaryResearchDirections = isHistoricalRestore
    ? [...(draft.secondaryResearchDirections ?? [])]
    : normalizeSecondaryDirections(primaryResearchDirection, draft.secondaryResearchDirections);
  // P1 / P4-R05：禁止自動預設 PRE_REGISTERED 或 POST_HOC
  const researchDirectionCodingSource =
    primaryResearchDirection || secondaryResearchDirections.length > 0
      ? (draft.researchDirectionCodingSource ?? null)
      : null;

  const originalRegistrationQualification =
    draft.originalRegistrationQualification ?? (draft.functionalRole !== "UNSPECIFIED" ? "PRE_REGISTERED" : "UNKNOWN");
  const assessmentStage =
    draft.assessmentStage ?? (archiveSetId ? "POST_HOC" : "STANDARD_NEW_OBSERVATION");
  const ruleVersion = draft.ruleVersion?.trim() || AC_RULE_VERSION;

  const existingAll = readRawList();
  const chain = getEvaluatorChainForSlot(existingAll, draft.recordId, archiveSetId, draft.evaluator);
  const isInitial = chain.length === 0;
  let latestPrev = chain.length > 0 ? chain[chain.length - 1] : null;
  if (draft.supersedesAssessmentId?.trim()) {
    const requestedPrevId = draft.supersedesAssessmentId.trim();
    const explicitPrev = chain.find((item) => item.assessmentId === requestedPrevId);
    if (!explicitPrev) {
      throw new Error(`指定的前一版本評估 ID（${requestedPrevId}）不存在於該題位評估鏈中。`);
    }
    const alreadySupersededBy = chain.find((item) => item.supersedesAssessmentId === requestedPrevId);
    if (alreadySupersededBy) {
      return { status: "duplicate_skipped", assessment: alreadySupersededBy };
    }
    latestPrev = explicitPrev;
  }
  const maxRevisionInChain = chain.reduce((max, item) => Math.max(max, item.revisionNumber), 0);

  // P0 / P4-R06：新建評估嚴格阻擋「已有父版本卻帶入 reviewStatus = INITIAL」
  if (!isInitial && draft.reviewStatus === "INITIAL" && !isHistoricalRestore) {
    throw new Error("[P0阻擋] 此牌位已有既有評估版本，不得以 reviewStatus = INITIAL 追加為新版本。");
  }
  const resolvedReviewStatus = isHistoricalRestore && draft.reviewStatus
    ? draft.reviewStatus
    : (isInitial ? "INITIAL" : "REVISED");

  const contentFingerprint = buildAnswerCoverageContentFingerprint({
    recordId: draft.recordId,
    archiveSetId,
    evaluator: draft.evaluator,
    functionalRole: draft.functionalRole,
    postHocFunctionalRole: draft.postHocFunctionalRole ?? null,
    primaryResearchDirection,
    secondaryResearchDirections,
    researchDirectionCodingSource,
    coverageCode: draft.coverageCode,
    answeredContent: draft.answeredContent ?? "",
    unansweredContent: draft.unansweredContent ?? "",
    limitationReasonCodes,
    rationale: draft.rationale,
    verificationContent: draft.verificationContent ?? "",
    handlingRecommendation: draft.handlingRecommendation ?? "",
    reviewStatus: resolvedReviewStatus,
    originalRegistrationQualification,
    assessmentStage,
    ruleVersion,
  });

  // Idempotency check: same assessmentId OR identical contentFingerprint in this evaluator's chain
  const exactIdMatch = draft.assessmentId
    ? existingAll.find((item) => item.assessmentId === draft.assessmentId)
    : undefined;
  if (exactIdMatch) {
    return { status: "duplicate_skipped", assessment: exactIdMatch };
  }

  const sameContentMatch = chain.find((item) => item.contentFingerprint === contentFingerprint);
  if (sameContentMatch) {
    return { status: "duplicate_skipped", assessment: sameContentMatch };
  }

  const nowIso = new Date().toISOString();
  const nextAssessment: AnswerCoverageAssessment = {
    assessmentId: draft.assessmentId?.trim() || generateAssessmentId(),
    schemaVersion: 1,
    observationId: draft.observationId.trim(),
    recordId: draft.recordId.trim(),
    groupId: draft.groupId.trim(),
    questionOrder: draft.questionOrder,
    archiveSetId,
    drawFormulaSnapshot: draft.drawFormulaSnapshot,
    functionalRole: draft.functionalRole,
    postHocFunctionalRole: draft.postHocFunctionalRole ?? null,
    primaryResearchDirection,
    secondaryResearchDirections,
    researchDirectionCodingSource,
    coverageCode: draft.coverageCode,
    answeredContent: (draft.answeredContent ?? "").trim(),
    unansweredContent: (draft.unansweredContent ?? "").trim(),
    limitationReasonCodes,
    rationale: draft.rationale.trim(),
    verificationContent: (draft.verificationContent ?? "").trim(),
    handlingRecommendation: (draft.handlingRecommendation ?? "").trim(),
    reviewStatus: resolvedReviewStatus,
    originalRegistrationQualification,
    assessmentStage,
    evaluator: draft.evaluator,
    evaluatorModelLabel: draft.evaluatorModelLabel?.trim() || undefined,
    ruleVersion,
    revisionNumber: latestPrev ? latestPrev.revisionNumber + 1 : 1,
    isInitialAssessment: isInitial,
    supersedesAssessmentId: latestPrev ? latestPrev.assessmentId : null,
    revisionNote: !isInitial ? (draft.revisionNote?.trim() || undefined) : undefined,
    ...(draft.crossAiReviewConfirmation ? { crossAiReviewConfirmation: draft.crossAiReviewConfirmation } : {}),
    contentFingerprint,
    assessedAt: draft.assessedAt?.trim() || nowIso,
    createdAt: nowIso,
  };

  writeRawList([...existingAll, nextAssessment]);
  // FIX-01：正式雲端寫入須經 appendAnswerCoverageAssessmentWithGovernance() 交易路徑；
  // 本同步函式僅供離線單元測試與本機預演，不再背景推送或靜默忽略錯誤。
  return {
    status: isInitial ? "created_initial" : "appended_revision",
    assessment: nextAssessment,
  };
}

/**
 * FIX-01：正式 AC 交易寫入入口
 * - 先執行雲端交易，僅於 committed 時才更新正式本地 AC 鏈。
 * - unavailable（離線／未登入）僅寫入獨立待提交佇列（AC_PENDING_QUEUE_STORAGE_KEY），絕不污染正式鏈。
 * - conflict_blocked / head_uninitialized_blocked 明確回傳錯誤，絕不靜默吞錯或顯示成功。
 */
export async function appendAnswerCoverageAssessmentWithGovernance(
  draft: AnswerCoverageDraftInput,
  dbOverride?: Firestore,
): Promise<GovernedAppendOutcome> {
  const validation = validateAnswerCoverageDraft(draft);
  if (!validation.valid) {
    return { status: "conflict_blocked", message: validation.errors[0] ?? "AC 評估欄位驗證失敗。" };
  }

  const archiveSetId = draft.archiveSetId ?? null;
  const isHistoricalRestore = draft.writeMode === "restore_historical";
  const limitationReasonCodes = normalizeReasonCodes(draft.limitationReasonCodes ?? []);
  const primaryResearchDirection = draft.primaryResearchDirection ?? null;
  const secondaryResearchDirections = isHistoricalRestore
    ? [...(draft.secondaryResearchDirections ?? [])]
    : normalizeSecondaryDirections(primaryResearchDirection, draft.secondaryResearchDirections);
  const researchDirectionCodingSource =
    primaryResearchDirection || secondaryResearchDirections.length > 0
      ? (draft.researchDirectionCodingSource ?? null)
      : null;
  const originalRegistrationQualification =
    draft.originalRegistrationQualification ?? (draft.functionalRole !== "UNSPECIFIED" ? "PRE_REGISTERED" : "UNKNOWN");
  const assessmentStage =
    draft.assessmentStage ?? (archiveSetId ? "POST_HOC" : "STANDARD_NEW_OBSERVATION");
  const ruleVersion = draft.ruleVersion?.trim() || AC_RULE_VERSION;

  const existingAll = readRawList();
  const chain = getEvaluatorChainForSlot(existingAll, draft.recordId, archiveSetId, draft.evaluator);
  const isInitial = chain.length === 0;
  // V1.2 修正 01：依合法版本圖與活躍末端（tips）判斷父版本，嚴禁以 chain[chain.length - 1] 或最高版號自動選取平行父版本
  const graph = buildAcBranchGraph(chain);
  if (!isInitial && (graph.hasCycle || graph.hasBrokenAncestor || graph.hasDuplicateIds || graph.hasCrossSlotItems || graph.tips.length === 0)) {
    return {
      status: "conflict_blocked",
      message: "目標槽位版本圖存在循環、孤兒、重複 ID 或無有效末端異常，已阻擋修訂。",
    };
  }
  const activeTipIds = new Set(graph.tips.map((t) => t.assessmentId));
  let latestPrev: AnswerCoverageAssessment | null = null;
  if (draft.supersedesAssessmentId?.trim()) {
    const requestedPrevId = draft.supersedesAssessmentId.trim();
    const explicitPrev = graph.nodesById.get(requestedPrevId);
    if (!explicitPrev) {
      return { status: "conflict_blocked", message: `指定的前一版本評估 ID（${requestedPrevId}）不存在於該題位評估鏈中。` };
    }
    if (!activeTipIds.has(requestedPrevId)) {
      return { status: "conflict_blocked", message: `指定的前一版本（${requestedPrevId}）已非現行活躍末端，禁止分叉或重複取代。` };
    }
    latestPrev = explicitPrev;
  } else if (!isInitial) {
    if (graph.tips.length > 1) {
      return {
        status: "conflict_blocked",
        message: `此題位存在 ${graph.tips.length} 個未決平行末端（${graph.tips.map((t) => t.assessmentId).join(", ")}），未明確指定合法父版本前禁止修訂；系統禁止依陣列順序、時間或最高版號自動選取。`,
      };
    }
    latestPrev = graph.tips[0];
  }
  if (!isInitial && draft.reviewStatus === "INITIAL" && !isHistoricalRestore) {
    return { status: "conflict_blocked", message: "[P0阻擋] 此牌位已有既有評估版本，不得以 reviewStatus = INITIAL 追加為新版本。" };
  }
  const resolvedReviewStatus = isHistoricalRestore && draft.reviewStatus
    ? draft.reviewStatus
    : (isInitial ? "INITIAL" : "REVISED");

  const contentFingerprint = buildAnswerCoverageContentFingerprint({
    recordId: draft.recordId,
    archiveSetId,
    evaluator: draft.evaluator,
    functionalRole: draft.functionalRole,
    postHocFunctionalRole: draft.postHocFunctionalRole ?? null,
    primaryResearchDirection,
    secondaryResearchDirections,
    researchDirectionCodingSource,
    coverageCode: draft.coverageCode,
    answeredContent: draft.answeredContent ?? "",
    unansweredContent: draft.unansweredContent ?? "",
    limitationReasonCodes,
    rationale: draft.rationale,
    verificationContent: draft.verificationContent ?? "",
    handlingRecommendation: draft.handlingRecommendation ?? "",
    reviewStatus: resolvedReviewStatus,
    originalRegistrationQualification,
    assessmentStage,
    ruleVersion,
  });

  const nowIso = new Date().toISOString();
  const candidate: AnswerCoverageAssessment = {
    assessmentId: draft.assessmentId?.trim() || generateAssessmentId(),
    schemaVersion: 1,
    observationId: draft.observationId.trim(),
    recordId: draft.recordId.trim(),
    groupId: draft.groupId.trim(),
    questionOrder: draft.questionOrder,
    archiveSetId,
    drawFormulaSnapshot: draft.drawFormulaSnapshot,
    functionalRole: draft.functionalRole,
    postHocFunctionalRole: draft.postHocFunctionalRole ?? null,
    primaryResearchDirection,
    secondaryResearchDirections,
    researchDirectionCodingSource,
    coverageCode: draft.coverageCode,
    answeredContent: (draft.answeredContent ?? "").trim(),
    unansweredContent: (draft.unansweredContent ?? "").trim(),
    limitationReasonCodes,
    rationale: draft.rationale.trim(),
    verificationContent: (draft.verificationContent ?? "").trim(),
    handlingRecommendation: (draft.handlingRecommendation ?? "").trim(),
    reviewStatus: resolvedReviewStatus,
    originalRegistrationQualification,
    assessmentStage,
    evaluator: draft.evaluator,
    evaluatorModelLabel: draft.evaluatorModelLabel?.trim() || undefined,
    ruleVersion,
    revisionNumber: latestPrev ? latestPrev.revisionNumber + 1 : 1,
    isInitialAssessment: isInitial,
    supersedesAssessmentId: latestPrev ? latestPrev.assessmentId : null,
    revisionNote: !isInitial ? (draft.revisionNote?.trim() || undefined) : undefined,
    ...(draft.crossAiReviewConfirmation ? { crossAiReviewConfirmation: draft.crossAiReviewConfirmation } : {}),
    contentFingerprint,
    assessedAt: draft.assessedAt?.trim() || nowIso,
    createdAt: nowIso,
  };

  const cloudMod = await import("./answerCoverageCloudSync");
  let head;
  try {
    head = await cloudMod.fetchAcSlotHead(archiveSetId, candidate.recordId, candidate.evaluator, dbOverride);
  } catch (reason) {
    const msg = reason instanceof Error ? reason.message : "無法連線雲端讀取槽位版本頭，已暫存至離線待提交佇列。";
    enqueuePendingAnswerCoverage(candidate, msg);
    return { status: "queued_offline_pending", assessment: candidate, message: msg };
  }

  let txResult;
  try {
    txResult = await cloudMod.commitAnswerCoverageTransactional({
      assessment: candidate,
      linkInput: {
        mode: "create_or_revise",
        expectedHeadSeq: head?.versionSeq ?? 0,
        expectedTipIds: head?.activeTipIds ?? [],
      },
      dbOverride,
    });
  } catch (reason) {
    const msg = reason instanceof Error ? reason.message : "雲端交易提交失敗，已中止寫入（未異動正式本地鏈）。";
    return { status: "conflict_blocked", message: msg };
  }

  if (txResult.status === "committed") return { status: "committed", assessment: txResult.assessment };
  if (txResult.status === "exact_resend_skipped") return { status: "exact_resend_skipped", assessment: txResult.assessment };
  if (txResult.status === "unavailable") {
    enqueuePendingAnswerCoverage(candidate, txResult.message);
    return { status: "queued_offline_pending", assessment: candidate, message: txResult.message };
  }
  if (txResult.status === "head_uninitialized_blocked") return { status: "head_uninitialized_blocked", message: txResult.message };
  return { status: "conflict_blocked", message: txResult.message };
}

/** 供 Firestore 雙向雲端同步合併結果回寫本機快取（嚴格維持 Append-Only 集合聯集） */
export function replaceLocalAnswerCoverageFromCloudMerge(merged: AnswerCoverageAssessment[]): void {
  writeRawList(merged);
}

/** 僅供單元測試重置本機 AC 儲存，生產 UI 不暴露刪除功能以維持 Append-Only 治理 */
export function resetLocalAnswerCoverageForTests(): void {
  idbHydrated = false;
  invalidateAnswerCoverageMemoryCache();
  void clearAssessmentsInIdbForTests();
  if (!canUseLocalStorage()) return;
  window.localStorage.removeItem(AC_STORAGE_KEY);
  window.localStorage.removeItem(AC_IDB_MIGRATED_KEY);
  window.localStorage.removeItem(AC_PENDING_QUEUE_STORAGE_KEY);
}
