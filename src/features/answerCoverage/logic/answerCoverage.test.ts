import { beforeEach, describe, expect, it } from "vitest";
import { loadRngAuditSummary } from "../../draw/storage/rngAuditStorage";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import { inspectTarotBackupJson } from "../../records/logic/inspectBackupJson";
import { createTarotBackupPayload, serializeTarotBackupJson } from "../../records/logic/tarotRecordBackup";
import { AC_RULE_VERSION, RNTC_RESEARCH_DIRECTIONS } from "../types/answerCoverage";
import {
  calculateAnswerCoverageSummary,
  compareDualAiInitialAssessments,
  formatAcPercentage,
} from "./answerCoverageMetrics";
import {
  commitAnswerCoverageJsonImport,
  previewAnswerCoverageJsonImport,
} from "./answerCoverageJson";
import { validateAnswerCoverageDraft } from "./answerCoverageValidation";
import {
  appendAnswerCoverageAssessment,
  listAnswerCoverageAssessments,
  resetLocalAnswerCoverageForTests,
} from "../storage/answerCoverageStorage";

function makeRecord(overrides?: Partial<ParsedTarotRecord>): ParsedTarotRecord {
  return {
    id: "REC-01",
    groupId: "GRP-20261205-1253",
    observationDate: "2026-12-05",
    observationTime: "12:53",
    observationDateTime: "2026-12-05 12:53",
    groupTitle: "測試題組",
    recordType: "questioned",
    questionOrder: 1,
    questionText: "個人獨特性（STATE）｜從小峰的視角進行象徵性觀測，呈現什麼特質？",
    cardName: "星幣皇后",
    normalizedCardName: "星幣皇后",
    arcanaType: "minor",
    suit: "pentacles",
    rank: "皇后",
    orientation: "upright",
    orientationLabel: "正位",
    createdAt: "2026-12-05T04:53:00.000Z",
    ...overrides,
  };
}

describe("AC Draft 0.1 Phase 1 governance, storage, import/export, and denominator metrics", () => {
  beforeEach(() => {
    resetLocalAnswerCoverageForTests();
  });

  it("defines the exact 12 research directions from RNTC P3 V1.0", () => {
    expect(RNTC_RESEARCH_DIRECTIONS).toHaveLength(12);
    expect(RNTC_RESEARCH_DIRECTIONS[0].label).toBe("01 情感本質");
    expect(RNTC_RESEARCH_DIRECTIONS[11].label).toBe("12 關係的不可替代性");
  });

  it("enforces AR linkage rules (AC-P/N/U require >=1 AR; AC-F/X disallow AR; rationale always required)", () => {
    const missingAr = validateAnswerCoverageDraft({
      observationId: "GRP-1",
      recordId: "REC-01",
      groupId: "GRP-1",
      questionOrder: 1,
      functionalRole: "STATE",
      coverageCode: "AC-P",
      answeredContent: "已回應部分",
      unansweredContent: "未回應對象區辨",
      limitationReasonCodes: [],
      rationale: "僅涵蓋部分面向",
      evaluator: "chatgpt",
    });
    expect(missingAr.valid).toBe(false);
    expect(missingAr.errors.some((e) => e.includes("至少須勾選 1 項限制原因代碼"))).toBe(true);

    const arOnFull = validateAnswerCoverageDraft({
      observationId: "GRP-1",
      recordId: "REC-01",
      groupId: "GRP-1",
      questionOrder: 1,
      functionalRole: "STATE",
      coverageCode: "AC-F",
      answeredContent: "已完整回應",
      unansweredContent: "",
      limitationReasonCodes: ["AR01"],
      rationale: "已涵蓋核心要求",
      evaluator: "chatgpt",
    });
    expect(arOnFull.valid).toBe(false);
    expect(arOnFull.errors.some((e) => e.includes("原則上不填寫限制原因代碼"))).toBe(true);

    const validFull = validateAnswerCoverageDraft({
      observationId: "GRP-1",
      recordId: "REC-01",
      groupId: "GRP-1",
      questionOrder: 1,
      functionalRole: "STATE",
      coverageCode: "AC-F",
      answeredContent: "已完整回應象徵層面",
      unansweredContent: "",
      limitationReasonCodes: [],
      rationale: "合法象徵解讀完整涵蓋原題位核心，惟仍限於 S0 象徵描述。",
      evaluator: "chatgpt",
    });
    expect(validFull.valid).toBe(true);
  });

  it("enforces POST_HOC for historical archive sets without degrading normal new observations", () => {
    const invalidArchived = validateAnswerCoverageDraft({
      observationId: "ARC-1",
      recordId: "REC-ARC-1",
      groupId: "ARC-1",
      questionOrder: 1,
      archiveSetId: "archive_p1_planb",
      functionalRole: "UNSPECIFIED",
      coverageCode: "AC-P",
      answeredContent: "部分",
      unansweredContent: "缺具體條件",
      limitationReasonCodes: ["AR09"],
      rationale: "歷史資料補評",
      assessmentStage: "STANDARD_NEW_OBSERVATION",
      evaluator: "gemini",
    });
    expect(invalidArchived.valid).toBe(false);

    const validNew = appendAnswerCoverageAssessment({
      observationId: "GRP-20261205-1253",
      recordId: "REC-01",
      groupId: "GRP-20261205-1253",
      questionOrder: 1,
      functionalRole: "STATE",
      coverageCode: "AC-P",
      answeredContent: "描述承載與穩定價值",
      unansweredContent: "無法確認是否等同伴侶選擇",
      limitationReasonCodes: ["AR07"],
      rationale: "僅見象徵承載，保留競爭情境分歧。",
      originalRegistrationQualification: "PRE_REGISTERED",
      assessmentStage: "STANDARD_NEW_OBSERVATION",
      evaluator: "chatgpt",
    });
    expect(validNew.status).toBe("created_initial");
    expect(validNew.assessment.assessmentStage).toBe("STANDARD_NEW_OBSERVATION");
    expect(validNew.assessment.originalRegistrationQualification).toBe("PRE_REGISTERED");
  });

  it("separates ChatGPT & Gemini initial assessments, appends revisions without overwriting v1, and stays idempotent", () => {
    const baseDraft = {
      observationId: "GRP-20261205-1253",
      recordId: "REC-01",
      groupId: "GRP-20261205-1253",
      questionOrder: 1,
      functionalRole: "STATE" as const,
      coverageCode: "AC-P" as const,
      answeredContent: "象徵特質",
      unansweredContent: "無法區辨現實選擇",
      limitationReasonCodes: ["AR07" as const],
      rationale: "首次判定理由",
      evaluator: "chatgpt" as const,
    };

    const first = appendAnswerCoverageAssessment(baseDraft);
    expect(first.status).toBe("created_initial");
    expect(first.assessment.revisionNumber).toBe(1);
    expect(first.assessment.isInitialAssessment).toBe(true);

    // Repeating identical content must be idempotent (no v2 created!)
    const dup = appendAnswerCoverageAssessment(baseDraft);
    expect(dup.status).toBe("duplicate_skipped");
    expect(listAnswerCoverageAssessments()).toHaveLength(1);

    // Gemini's first assessment is completely separate (also v1!)
    const gemFirst = appendAnswerCoverageAssessment({
      ...baseDraft,
      evaluator: "gemini",
      coverageCode: "AC-N",
      limitationReasonCodes: ["AR04", "AR07"],
      rationale: "Gemini 首評認為無法辨識主體與競爭情境。",
    });
    expect(gemFirst.status).toBe("created_initial");
    expect(gemFirst.assessment.revisionNumber).toBe(1);
    expect(gemFirst.assessment.isInitialAssessment).toBe(true);

    // Appending a revision for ChatGPT keeps v1 untouched and links supersedesAssessmentId
    const rev = appendAnswerCoverageAssessment({
      ...baseDraft,
      coverageCode: "AC-F",
      limitationReasonCodes: [],
      rationale: "經複核確認題目僅限象徵描述，已完整回應。",
      revisionNote: "依複核調整涵蓋等級",
    });
    expect(rev.status).toBe("appended_revision");
    expect(rev.assessment.revisionNumber).toBe(2);
    expect(rev.assessment.isInitialAssessment).toBe(false);
    expect(rev.assessment.supersedesAssessmentId).toBe(first.assessment.assessmentId);

    const all = listAnswerCoverageAssessments();
    expect(all).toHaveLength(3);
    expect(all.find((item) => item.assessmentId === first.assessment.assessmentId)?.coverageCode).toBe("AC-P");
  });

  it("computes N_total, N_eval, N_valid, AC-F/N_valid (null -> 不適用), avoids double counting, and compares dual-AI initials", () => {
    const targetSlots = [
      { recordId: "REC-01", archiveSetId: null },
      { recordId: "REC-02", archiveSetId: null },
      { recordId: "REC-03", archiveSetId: null },
    ];

    // Before any valid AC-F/P/N assessment, AC-F / N_valid must be null -> "不適用", NOT 0%
    appendAnswerCoverageAssessment({
      observationId: "G1",
      recordId: "REC-01",
      groupId: "G1",
      questionOrder: 1,
      functionalRole: "UNSPECIFIED",
      coverageCode: "AC-X",
      answeredContent: "",
      unansweredContent: "",
      limitationReasonCodes: [],
      rationale: "無題觀測不適用",
      evaluator: "chatgpt",
    });
    const zeroValidSummary = calculateAnswerCoverageSummary({
      targetSlots,
      assessments: listAnswerCoverageAssessments(),
      evaluator: "chatgpt",
      versionMode: "initial",
    });
    expect(zeroValidSummary.nTotal).toBe(3);
    expect(zeroValidSummary.nEval).toBe(1);
    expect(zeroValidSummary.nValid).toBe(0);
    expect(zeroValidSummary.unassessedCount).toBe(2);
    expect(zeroValidSummary.counts["AC-N"]).toBe(0);
    expect(zeroValidSummary.fullCoverageRatePct).toBeNull();
    expect(formatAcPercentage(zeroValidSummary.fullCoverageRatePct)).toBe("不適用");

    // Add REC-02 initial (AC-F) + revision (AC-P) for ChatGPT, and initial (AC-P) for Gemini
    appendAnswerCoverageAssessment({
      observationId: "G1",
      recordId: "REC-02",
      groupId: "G1",
      questionOrder: 2,
      functionalRole: "STATE",
      coverageCode: "AC-F",
      answeredContent: "完整",
      unansweredContent: "",
      limitationReasonCodes: [],
      rationale: "首評完整",
      evaluator: "chatgpt",
    });
    appendAnswerCoverageAssessment({
      observationId: "G1",
      recordId: "REC-02",
      groupId: "G1",
      questionOrder: 2,
      functionalRole: "STATE",
      coverageCode: "AC-P",
      answeredContent: "部分",
      unansweredContent: "缺界線",
      limitationReasonCodes: ["AR01"],
      rationale: "修訂為部分",
      evaluator: "chatgpt",
    });
    appendAnswerCoverageAssessment({
      observationId: "G1",
      recordId: "REC-02",
      groupId: "G1",
      questionOrder: 2,
      functionalRole: "STATE",
      coverageCode: "AC-P",
      answeredContent: "部分",
      unansweredContent: "缺界線",
      limitationReasonCodes: ["AR01"],
      rationale: "Gemini 首評部分",
      evaluator: "gemini",
    });

    const all = listAnswerCoverageAssessments();
    const gptInitial = calculateAnswerCoverageSummary({
      targetSlots,
      assessments: all,
      evaluator: "chatgpt",
      versionMode: "initial",
    });
    expect(gptInitial.nEval).toBe(2); // REC-01 & REC-02 only — never double-counts v1+v2!
    expect(gptInitial.nValid).toBe(1);
    expect(gptInitial.fullCoverageRatePct).toBe(100);

    const gptLatest = calculateAnswerCoverageSummary({
      targetSlots,
      assessments: all,
      evaluator: "chatgpt",
      versionMode: "latest",
    });
    expect(gptLatest.nEval).toBe(2);
    expect(gptLatest.nValid).toBe(1);
    expect(gptLatest.fullCoverageRatePct).toBe(0);

    const dual = compareDualAiInitialAssessments(all);
    expect(dual.sharedSlotCount).toBe(1);
    expect(dual.exactMatchCount).toBe(0);
    expect(dual.divergentSlots).toHaveLength(1);
  });

  it("supports idempotent batch JSON import with read-only functionalRole protection and backup compatibility", () => {
    const rec = makeRecord();
    const jsonText = JSON.stringify([
      {
        groupId: rec.groupId,
        questionOrder: 1,
        functionalRole: "ACTION", // Intentionally mismatched against locked STATE in questionText
        coverageCode: "AC-P",
        answeredContent: "已回答象徵特質",
        unansweredContent: "未回答現實意願",
        limitationReasonCodes: ["AR03", "AR07"],
        rationale: "受限於外部事實不可驗證",
        evaluator: "chatgpt",
        ruleVersion: AC_RULE_VERSION,
      },
    ]);

    const preview1 = previewAnswerCoverageJsonImport(jsonText, [rec]);
    expect(preview1.validJson).toBe(true);
    expect(preview1.counts.newInitial).toBe(1);
    expect(preview1.items[0].draft?.functionalRole).toBe("STATE"); // Read-only locked role preserved!
    expect(preview1.items[0].warnings.some((w) => w.includes("保留原始功能位 STATE"))).toBe(true);

    const res1 = commitAnswerCoverageJsonImport(preview1);
    expect(res1.createdInitial).toBe(1);

    // Re-importing the exact same JSON is idempotent
    const preview2 = previewAnswerCoverageJsonImport(jsonText, [rec]);
    expect(preview2.counts.duplicateSkipped).toBe(1);
    expect(preview2.counts.appendRevision).toBe(0);

    // Backup payload remains schemaVersion=1 and backward-compatible
    const payload = createTarotBackupPayload({
      groups: [],
      records: [rec],
      localRngAudit: loadRngAuditSummary(),
      answerCoverageAssessments: listAnswerCoverageAssessments(),
    });
    const inspected = inspectTarotBackupJson(serializeTarotBackupJson(payload));
    expect(inspected.valid).toBe(true);
    expect(inspected.schemaVersion).toBe(1);
    expect(inspected.answerCoverageCount).toBe(1);
  });
});
