import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import {
  AC_RULE_VERSION,
  makeAnswerCoverageSlotKey,
  type AnswerCoverageAssessment,
  type AnswerCoverageEvaluator,
  type RntcFunctionalRoleCode,
} from "../types/answerCoverage";
import {
  normalizeSecondaryDirections,
  resolveStrictReadOnlyFunctionalRole,
} from "./answerCoverageValidation";
import { isNonQuestionedOrSpareSlot } from "./answerCoverageJsonParser";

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

/** 依原始觀測題組動態產生 AC Draft 0.1 JSON 模板（不預設 AI 評估結果，預帶核對欄位） */
export function buildGroupAnswerCoverageJsonTemplate(
  groupRecords: ReadonlyArray<ParsedTarotRecord>,
) {
  return {
    schemaVersion: 1 as const,
    app: "tarot2026" as const,
    exportType: "answer_coverage_assessments" as const,
    ruleVersion: AC_RULE_VERSION,
    assessments: groupRecords.map((rec) => {
      const isArchived = Boolean(rec.archiveSetId);
      const isOpen = rec.recordType === "open_observation" || !rec.questionText.trim();
      const isSpare = !isOpen && isNonQuestionedOrSpareSlot(rec);
      const isNonApplicable = isOpen || isSpare;
      const roleResolution = isNonApplicable
        ? { role: "UNSPECIFIED" as RntcFunctionalRoleCode }
        : resolveStrictReadOnlyFunctionalRole({
            questionText: rec.questionText,
            isOpenObservation: false,
            storedFunctionalRole: rec.functionalRole,
          });
      const recPrimary = rec.primaryResearchDirection ?? null;
      const recSecondary = normalizeSecondaryDirections(recPrimary, rec.secondaryResearchDirections);
      const hasRecDirection = Boolean(recPrimary) || recSecondary.length > 0;
      const recCodingSource = hasRecDirection
        ? (isArchived ? ("POST_HOC" as const) : (rec.researchDirectionCodingSource ?? null))
        : null;
      return {
        observationId: rec.observationCode ?? rec.groupId,
        recordId: rec.id,
        groupId: rec.groupId,
        questionOrder: rec.questionOrder,
        expectedCardName: rec.normalizedCardName || rec.cardName,
        expectedOrientation: rec.orientation,
        archiveSetId: rec.archiveSetId ?? null,
        functionalRole: roleResolution.role,
        postHocFunctionalRole: null,
        primaryResearchDirection: recPrimary,
        secondaryResearchDirections: recSecondary,
        researchDirectionCodingSource: recCodingSource,
        coverageCode: isNonApplicable ? "AC-X" : "",
        answeredContent: "",
        unansweredContent: "",
        limitationReasonCodes: [] as string[],
        rationale: isOpen
          ? "無題觀測不適用有題回答涵蓋評估（AC-X）。"
          : isSpare
            ? "未指定用途之備用牌不適用一般有題回答涵蓋評估（AC-X）。"
            : "",
        verificationContent: "",
        handlingRecommendation: "",
        reviewStatus: "INITIAL" as const,
        assessmentStage: isArchived ? ("POST_HOC" as const) : ("STANDARD_NEW_OBSERVATION" as const),
        evaluator: "",
        evaluatorModelLabel: "",
        ruleVersion: AC_RULE_VERSION,
      };
    }),
  };
}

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
