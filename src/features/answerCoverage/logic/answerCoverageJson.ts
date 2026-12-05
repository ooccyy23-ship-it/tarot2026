import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import {
  AC_RULE_VERSION,
  makeAnswerCoverageSlotKey,
  type AnswerCoverageAssessment,
  type AnswerCoverageDraftInput,
  type AnswerCoverageEvaluator,
  type RntcFunctionalRoleCode,
} from "../types/answerCoverage";
import {
  buildAnswerCoverageContentFingerprint,
  normalizeReasonCodes,
  normalizeSecondaryDirections,
  resolveReadOnlyFunctionalRole,
  validateAnswerCoverageDraft,
} from "./answerCoverageValidation";
import {
  appendAnswerCoverageAssessment,
  getEvaluatorChainForSlot,
  listAnswerCoverageAssessments,
} from "../storage/answerCoverageStorage";

export type AnswerCoverageExportPayload = {
  schemaVersion: 1;
  app: "tarot2026";
  exportType: "answer_coverage_assessments";
  ruleVersion: string;
  exportedAt: string;
  summary: {
    assessmentCount: number;
    uniqueSlotCount: number;
    evaluators: AnswerCoverageEvaluator[];
  };
  assessments: AnswerCoverageAssessment[];
};

export type AcImportPreviewItemStatus =
  | "new_initial"
  | "append_revision"
  | "duplicate_skipped"
  | "error";

export type AcImportPreviewItem = {
  index: number;
  status: AcImportPreviewItemStatus;
  draft: AnswerCoverageDraftInput | null;
  errors: string[];
  warnings: string[];
  resolvedSummary: string;
};

export type AcImportPreviewResult = {
  validJson: boolean;
  fatalError?: string;
  items: AcImportPreviewItem[];
  counts: {
    newInitial: number;
    appendRevision: number;
    duplicateSkipped: number;
    errors: number;
  };
};

export function createAnswerCoverageExportPayload(
  assessments: ReadonlyArray<AnswerCoverageAssessment>,
): AnswerCoverageExportPayload {
  const uniqueSlots = new Set(
    assessments.map((item) => makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId)),
  );
  const evaluators = [...new Set(assessments.map((item) => item.evaluator))] as AnswerCoverageEvaluator[];
  return {
    schemaVersion: 1,
    app: "tarot2026",
    exportType: "answer_coverage_assessments",
    ruleVersion: AC_RULE_VERSION,
    exportedAt: new Date().toISOString(),
    summary: {
      assessmentCount: assessments.length,
      uniqueSlotCount: uniqueSlots.size,
      evaluators,
    },
    assessments: [...assessments],
  };
}

export function answerCoverageJsonFilename(scopeTag = "all", date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const safeTag = scopeTag.replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 32) || "all";
  return `tarot-ac-assessments-${safeTag}-${yyyy}${mm}${dd}.json`;
}

export function downloadAnswerCoverageJson(
  assessments: ReadonlyArray<AnswerCoverageAssessment>,
  scopeTag = "all",
): AnswerCoverageExportPayload {
  const payload = createAnswerCoverageExportPayload(assessments);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = answerCoverageJsonFilename(scopeTag);
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return payload;
}

/**
 * 預覽並驗證 AC JSON 批次匯入：
 * - 支援 `{ assessments: [...] }` 封裝格式或直接貼上 JSON 陣列 `[...]`
 * - 若提供 contextRecords，會以 recordId 或 (groupId + questionOrder) 核對原始觀測並鎖定唯讀原始 functionalRole
 * - 偵測冪等重複紀錄（相同 assessmentId 或相同 contentFingerprint）避免產生無意義修訂版
 */
export function previewAnswerCoverageJsonImport(
  rawText: string,
  contextRecords: ReadonlyArray<ParsedTarotRecord> = [],
  existingAssessments: ReadonlyArray<AnswerCoverageAssessment> = listAnswerCoverageAssessments(),
): AcImportPreviewResult {
  const emptyCounts = { newInitial: 0, appendRevision: 0, duplicateSkipped: 0, errors: 0 };
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      validJson: false,
      fatalError: "JSON 語法解析失敗，請確認貼上內容為完整合法的 JSON。",
      items: [],
      counts: emptyCounts,
    };
  }

  let rawEntries: unknown[];
  if (Array.isArray(parsed)) {
    rawEntries = parsed;
  } else if (parsed && typeof parsed === "object" && Array.isArray((parsed as { assessments?: unknown }).assessments)) {
    rawEntries = (parsed as { assessments: unknown[] }).assessments;
  } else {
    return {
      validJson: false,
      fatalError: "JSON 格式需為評估陣列 `[...]` 或包含 `assessments` 陣列的物件。",
      items: [],
      counts: emptyCounts,
    };
  }

  if (rawEntries.length === 0) {
    return {
      validJson: false,
      fatalError: "匯入內容不包含任何評估筆數。",
      items: [],
      counts: emptyCounts,
    };
  }

  const recordById = new Map<string, ParsedTarotRecord>();
  const recordByGroupSlot = new Map<string, ParsedTarotRecord>();
  for (const rec of contextRecords) {
    recordById.set(rec.id, rec);
    const slotKey = `${rec.archiveSetId ?? "main"}::${rec.groupId}::${rec.questionOrder}`;
    recordByGroupSlot.set(slotKey, rec);
  }

  // Track batch-internal fingerprints to stay idempotent even if the same item appears twice in one file
  const simulatedExisting = [...existingAssessments];
  const items: AcImportPreviewItem[] = [];
  const counts = { ...emptyCounts };

  rawEntries.forEach((raw, index) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      counts.errors += 1;
      items.push({
        index,
        status: "error",
        draft: null,
        errors: [`第 ${index + 1} 筆不是有效的 JSON 物件。`],
        warnings: [],
        resolvedSummary: `第 ${index + 1} 筆（格式錯誤）`,
      });
      return;
    }

    const obj = raw as Record<string, unknown>;
    const rawArchiveSetId = typeof obj.archiveSetId === "string" && obj.archiveSetId.trim() ? obj.archiveSetId.trim() : null;
    const rawRecordId = typeof obj.recordId === "string" ? obj.recordId.trim() : "";
    const rawGroupId = typeof obj.groupId === "string" ? obj.groupId.trim() : "";
    const rawOrder = typeof obj.questionOrder === "number" ? obj.questionOrder : Number(obj.questionOrder);

    let matchedRecord: ParsedTarotRecord | undefined;
    if (rawRecordId && recordById.has(rawRecordId)) {
      matchedRecord = recordById.get(rawRecordId);
    } else if (rawGroupId && Number.isInteger(rawOrder)) {
      matchedRecord =
        recordByGroupSlot.get(`${rawArchiveSetId ?? "main"}::${rawGroupId}::${rawOrder}`)
        ?? contextRecords.find((rec) => rec.groupId === rawGroupId && rec.questionOrder === rawOrder);
    }

    const warnings: string[] = [];
    const resolvedRecordId = matchedRecord?.id ?? rawRecordId;
    const resolvedGroupId = matchedRecord?.groupId ?? rawGroupId;
    const resolvedOrder = matchedRecord?.questionOrder ?? rawOrder;
    const resolvedArchiveSetId = matchedRecord ? (matchedRecord.archiveSetId ?? null) : rawArchiveSetId;
    const resolvedObservationId =
      (typeof obj.observationId === "string" && obj.observationId.trim())
      || matchedRecord?.observationCode
      || resolvedGroupId;

    // 原始功能位唯讀核對：若可對應到原始題目，以原始題目解析結果為準，不允許覆寫
    let resolvedFunctionalRole: RntcFunctionalRoleCode =
      (typeof obj.functionalRole === "string" ? (obj.functionalRole.trim().toUpperCase() as RntcFunctionalRoleCode) : "UNSPECIFIED");
    if (matchedRecord) {
      const lockedRole = resolveReadOnlyFunctionalRole(
        matchedRecord.questionText,
        matchedRecord.recordType === "open_observation",
      );
      if (lockedRole !== "UNSPECIFIED" && resolvedFunctionalRole !== "UNSPECIFIED" && resolvedFunctionalRole !== lockedRole) {
        warnings.push(`匯入功能位（${resolvedFunctionalRole}）與原始鎖定功能位（${lockedRole}）不同，已依唯讀核對原則保留原始功能位 ${lockedRole}。`);
      }
      if (lockedRole !== "UNSPECIFIED") {
        resolvedFunctionalRole = lockedRole;
      }
    }

    const draft: AnswerCoverageDraftInput = {
      assessmentId: typeof obj.assessmentId === "string" && obj.assessmentId.trim() ? obj.assessmentId.trim() : undefined,
      observationId: resolvedObservationId,
      recordId: resolvedRecordId,
      groupId: resolvedGroupId,
      questionOrder: resolvedOrder,
      archiveSetId: resolvedArchiveSetId,
      drawFormulaSnapshot:
        obj.drawFormulaSnapshot === "plan_b" || obj.drawFormulaSnapshot === "plan_a" || obj.drawFormulaSnapshot === "unknown"
          ? obj.drawFormulaSnapshot
          : undefined,
      functionalRole: resolvedFunctionalRole,
      postHocFunctionalRole:
        typeof obj.postHocFunctionalRole === "string" && obj.postHocFunctionalRole.trim()
          ? (obj.postHocFunctionalRole.trim().toUpperCase() as Exclude<RntcFunctionalRoleCode, "UNSPECIFIED">)
          : null,
      primaryResearchDirection:
        typeof obj.primaryResearchDirection === "string" && obj.primaryResearchDirection.trim()
          ? (obj.primaryResearchDirection.trim().toUpperCase() as AnswerCoverageDraftInput["primaryResearchDirection"])
          : null,
      secondaryResearchDirections: Array.isArray(obj.secondaryResearchDirections)
        ? (obj.secondaryResearchDirections.filter((v): v is string => typeof v === "string") as AnswerCoverageDraftInput["secondaryResearchDirections"])
        : [],
      researchDirectionCodingSource:
        obj.researchDirectionCodingSource === "PRE_REGISTERED" || obj.researchDirectionCodingSource === "POST_HOC"
          ? obj.researchDirectionCodingSource
          : null,
      coverageCode: (typeof obj.coverageCode === "string" ? obj.coverageCode.trim().toUpperCase() : "") as AnswerCoverageDraftInput["coverageCode"],
      answeredContent: typeof obj.answeredContent === "string" ? obj.answeredContent : "",
      unansweredContent: typeof obj.unansweredContent === "string" ? obj.unansweredContent : "",
      limitationReasonCodes: Array.isArray(obj.limitationReasonCodes)
        ? (obj.limitationReasonCodes.filter((v): v is string => typeof v === "string").map((v) => v.trim().toUpperCase()) as AnswerCoverageDraftInput["limitationReasonCodes"])
        : [],
      rationale: typeof obj.rationale === "string" ? obj.rationale : "",
      verificationContent: typeof obj.verificationContent === "string" ? obj.verificationContent : "",
      handlingRecommendation: typeof obj.handlingRecommendation === "string" ? obj.handlingRecommendation : "",
      reviewStatus:
        typeof obj.reviewStatus === "string" && obj.reviewStatus.trim()
          ? (obj.reviewStatus.trim().toUpperCase() as AnswerCoverageDraftInput["reviewStatus"])
          : undefined,
      originalRegistrationQualification:
        obj.originalRegistrationQualification === "PRE_REGISTERED"
        || obj.originalRegistrationQualification === "POST_HOC"
        || obj.originalRegistrationQualification === "UNKNOWN"
          ? obj.originalRegistrationQualification
          : undefined,
      assessmentStage:
        obj.assessmentStage === "STANDARD_NEW_OBSERVATION" || obj.assessmentStage === "POST_HOC"
          ? obj.assessmentStage
          : (resolvedArchiveSetId ? "POST_HOC" : "STANDARD_NEW_OBSERVATION"),
      evaluator: (typeof obj.evaluator === "string" ? obj.evaluator.trim().toLowerCase() : "") as AnswerCoverageEvaluator,
      evaluatorModelLabel: typeof obj.evaluatorModelLabel === "string" ? obj.evaluatorModelLabel : undefined,
      ruleVersion: typeof obj.ruleVersion === "string" && obj.ruleVersion.trim() ? obj.ruleVersion.trim() : AC_RULE_VERSION,
      revisionNote: typeof obj.revisionNote === "string" ? obj.revisionNote : undefined,
      assessedAt: typeof obj.assessedAt === "string" ? obj.assessedAt : undefined,
    };

    const validation = validateAnswerCoverageDraft(draft);
    const mergedWarnings = [...warnings, ...validation.warnings];
    const summaryLabel = `${draft.groupId || "?"} Q${Number.isInteger(draft.questionOrder) ? draft.questionOrder : "?"} · ${draft.evaluator || "?"} · ${draft.coverageCode || "?"}`;

    if (!validation.valid) {
      counts.errors += 1;
      items.push({
        index,
        status: "error",
        draft,
        errors: validation.errors,
        warnings: mergedWarnings,
        resolvedSummary: summaryLabel,
      });
      return;
    }

    const chain = getEvaluatorChainForSlot(simulatedExisting, draft.recordId, resolvedArchiveSetId, draft.evaluator);
    const isInitial = chain.length === 0;
    const resolvedReviewStatus =
      draft.reviewStatus && !(isInitial && draft.reviewStatus === "REVISED")
        ? draft.reviewStatus
        : isInitial
          ? "INITIAL"
          : "REVISED";

    const normalizedPrimary = draft.primaryResearchDirection ?? null;
    const normalizedSecondary = normalizeSecondaryDirections(normalizedPrimary, draft.secondaryResearchDirections);
    const normalizedDirectionSource =
      normalizedPrimary || normalizedSecondary.length > 0
        ? (draft.researchDirectionCodingSource ?? (resolvedArchiveSetId ? "POST_HOC" : "PRE_REGISTERED"))
        : null;
    const normalizedOrigQual =
      draft.originalRegistrationQualification ?? (draft.functionalRole !== "UNSPECIFIED" ? "PRE_REGISTERED" : "UNKNOWN");
    const normalizedStage = draft.assessmentStage ?? (resolvedArchiveSetId ? "POST_HOC" : "STANDARD_NEW_OBSERVATION");

    const fp = buildAnswerCoverageContentFingerprint({
      recordId: draft.recordId,
      archiveSetId: resolvedArchiveSetId,
      evaluator: draft.evaluator,
      functionalRole: draft.functionalRole,
      postHocFunctionalRole: draft.postHocFunctionalRole ?? null,
      primaryResearchDirection: normalizedPrimary,
      secondaryResearchDirections: normalizedSecondary,
      researchDirectionCodingSource: normalizedDirectionSource,
      coverageCode: draft.coverageCode,
      answeredContent: draft.answeredContent ?? "",
      unansweredContent: draft.unansweredContent ?? "",
      limitationReasonCodes: normalizeReasonCodes(draft.limitationReasonCodes ?? []),
      rationale: draft.rationale,
      verificationContent: draft.verificationContent ?? "",
      handlingRecommendation: draft.handlingRecommendation ?? "",
      reviewStatus: resolvedReviewStatus,
      originalRegistrationQualification: normalizedOrigQual,
      assessmentStage: normalizedStage,
      ruleVersion: draft.ruleVersion ?? AC_RULE_VERSION,
    });

    const dupById = draft.assessmentId && simulatedExisting.some((item) => item.assessmentId === draft.assessmentId);
    const dupByFp = chain.some((item) => item.contentFingerprint === fp);

    if (dupById || dupByFp) {
      counts.duplicateSkipped += 1;
      items.push({
        index,
        status: "duplicate_skipped",
        draft,
        errors: [],
        warnings: mergedWarnings,
        resolvedSummary: `${summaryLabel}（相同內容，冪等略過）`,
      });
      return;
    }

    const status: AcImportPreviewItemStatus = isInitial ? "new_initial" : "append_revision";
    if (status === "new_initial") counts.newInitial += 1;
    else counts.appendRevision += 1;

    // Push synthetic entry into simulatedExisting so duplicate entries inside the same import file are caught
    simulatedExisting.push({
      assessmentId: draft.assessmentId ?? `sim_${index}`,
      schemaVersion: 1,
      observationId: draft.observationId,
      recordId: draft.recordId,
      groupId: draft.groupId,
      questionOrder: draft.questionOrder,
      archiveSetId: resolvedArchiveSetId,
      functionalRole: draft.functionalRole,
      postHocFunctionalRole: draft.postHocFunctionalRole ?? null,
      primaryResearchDirection: normalizedPrimary,
      secondaryResearchDirections: normalizedSecondary,
      researchDirectionCodingSource: normalizedDirectionSource,
      coverageCode: draft.coverageCode,
      answeredContent: draft.answeredContent,
      unansweredContent: draft.unansweredContent,
      limitationReasonCodes: normalizeReasonCodes(draft.limitationReasonCodes ?? []),
      rationale: draft.rationale,
      verificationContent: draft.verificationContent ?? "",
      handlingRecommendation: draft.handlingRecommendation ?? "",
      reviewStatus: resolvedReviewStatus,
      originalRegistrationQualification: normalizedOrigQual,
      assessmentStage: normalizedStage,
      evaluator: draft.evaluator,
      ruleVersion: draft.ruleVersion ?? AC_RULE_VERSION,
      revisionNumber: chain.length + 1,
      isInitialAssessment: isInitial,
      supersedesAssessmentId: chain.length > 0 ? chain[chain.length - 1].assessmentId : null,
      contentFingerprint: fp,
      assessedAt: draft.assessedAt ?? "",
      createdAt: "",
    });

    items.push({
      index,
      status,
      draft,
      errors: [],
      warnings: mergedWarnings,
      resolvedSummary: status === "new_initial" ? `${summaryLabel}（建立首評 v1）` : `${summaryLabel}（追加修訂 v${chain.length + 1}）`,
    });
  });

  return { validJson: true, items, counts };
}

export function commitAnswerCoverageJsonImport(preview: AcImportPreviewResult): {
  createdInitial: number;
  appendedRevision: number;
  duplicateSkipped: number;
} {
  let createdInitial = 0;
  let appendedRevision = 0;
  let duplicateSkipped = 0;

  for (const item of preview.items) {
    if (!item.draft || item.status === "error" || item.status === "duplicate_skipped") {
      if (item.status === "duplicate_skipped") duplicateSkipped += 1;
      continue;
    }
    const outcome = appendAnswerCoverageAssessment(item.draft);
    if (outcome.status === "created_initial") createdInitial += 1;
    else if (outcome.status === "appended_revision") appendedRevision += 1;
    else duplicateSkipped += 1;
  }

  return { createdInitial, appendedRevision, duplicateSkipped };
}
