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

const AC_STORAGE_KEY = "tarot2026:answer-coverage-assessments:v1";
export const AC_ASSESSMENTS_CHANGED_EVENT = "tarot:ac-assessments-changed";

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
  if (!canUseLocalStorage()) return;
  window.localStorage.setItem(AC_STORAGE_KEY, JSON.stringify(items));
  window.dispatchEvent(new CustomEvent(AC_ASSESSMENTS_CHANGED_EVENT));
}

function generateAssessmentId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `aca_${ts}_${rand}`;
}

export function listAnswerCoverageAssessments(): AnswerCoverageAssessment[] {
  return readRawList()
    .map((item) => ({
      ...item,
      limitationReasonCodes: [...item.limitationReasonCodes],
      secondaryResearchDirections: [...(item.secondaryResearchDirections ?? [])],
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.revisionNumber - b.revisionNumber);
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
  const limitationReasonCodes = normalizeReasonCodes(draft.limitationReasonCodes ?? []);
  const primaryResearchDirection = draft.primaryResearchDirection ?? null;
  const secondaryResearchDirections = normalizeSecondaryDirections(
    primaryResearchDirection,
    draft.secondaryResearchDirections,
  );
  const researchDirectionCodingSource =
    primaryResearchDirection || secondaryResearchDirections.length > 0
      ? (draft.researchDirectionCodingSource ?? (archiveSetId ? "POST_HOC" : "PRE_REGISTERED"))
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

  const resolvedReviewStatus =
    draft.reviewStatus && !(isInitial && draft.reviewStatus === "REVISED")
      ? draft.reviewStatus
      : isInitial
        ? "INITIAL"
        : "REVISED";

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
    revisionNumber: latestPrev ? maxRevisionInChain + 1 : 1,
    isInitialAssessment: isInitial,
    supersedesAssessmentId: latestPrev ? latestPrev.assessmentId : null,
    revisionNote: !isInitial ? (draft.revisionNote?.trim() || undefined) : undefined,
    contentFingerprint,
    assessedAt: draft.assessedAt?.trim() || nowIso,
    createdAt: nowIso,
  };

  writeRawList([...existingAll, nextAssessment]);
  void import("./answerCoverageCloudSync")
    .then((module) => module.pushAnswerCoverageAssessmentToCloud(nextAssessment))
    .catch(() => undefined);
  return {
    status: isInitial ? "created_initial" : "appended_revision",
    assessment: nextAssessment,
  };
}

/** 供 Firestore 雙向雲端同步合併結果回寫本機快取（嚴格維持 Append-Only 集合聯集） */
export function replaceLocalAnswerCoverageFromCloudMerge(merged: AnswerCoverageAssessment[]): void {
  writeRawList(merged);
}

/** 僅供單元測試重置本機 AC 儲存，生產 UI 不暴露刪除功能以維持 Append-Only 治理 */
export function resetLocalAnswerCoverageForTests(): void {
  if (!canUseLocalStorage()) return;
  window.localStorage.removeItem(AC_STORAGE_KEY);
}
