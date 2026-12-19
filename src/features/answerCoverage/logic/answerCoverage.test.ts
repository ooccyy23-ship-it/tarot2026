import { beforeEach, describe, expect, it } from "vitest";
import { loadRngAuditSummary } from "../../draw/storage/rngAuditStorage";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import { inspectTarotBackupJson } from "../../records/logic/inspectBackupJson";
import { createTarotBackupPayload, serializeTarotBackupJson } from "../../records/logic/tarotRecordBackup";
import { AC_RULE_VERSION, RNTC_RESEARCH_DIRECTIONS } from "../types/answerCoverage";
import {
  buildAcSlotEvaluatorMap,
  calculateAnswerCoverageSummary,
  compareDualAiInitialAssessments,
  formatAcPercentage,
  summarizeGroupAcStatus,
} from "./answerCoverageMetrics";
import {
  buildAcDashboardReport,
  DEFAULT_AC_DASHBOARD_FILTERS,
} from "./answerCoverageDashboard";
import {
  buildGroupAnswerCoverageJsonTemplate,
  commitAnswerCoverageJsonImport,
  previewAnswerCoverageJsonImport,
} from "./answerCoverageJson";
import {
  resolveReadOnlyFunctionalRole,
  resolveStrictReadOnlyFunctionalRole,
  validateAnswerCoverageDraft,
} from "./answerCoverageValidation";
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

    // P4-R07 / Addendum TASK-06：無 ID 重送若缺少版本治理鍵，一律標記待人工核對（不靜默自動略過亦不追加修訂）
    const preview2 = previewAnswerCoverageJsonImport(jsonText, [rec]);
    expect(preview2.crossSnapshotAnomalies.length).toBeGreaterThanOrEqual(1);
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

  it("verifies expectedCardName and expectedOrientation, blocks entire batch on mismatch, and warns on legacy JSON", () => {
    const rec1 = makeRecord({ id: "REC-01", questionOrder: 1, cardName: "星幣皇后", normalizedCardName: "星幣皇后", orientation: "upright", orientationLabel: "正位" });
    const rec2 = makeRecord({ id: "REC-02", questionOrder: 2, cardName: "星幣10", normalizedCardName: "星幣10", orientation: "reversed", orientationLabel: "逆位" });

    // Normalized alias ("錢幣皇后" -> "星幣皇后") and formal/Chinese orientation pass cleanly with 0 warnings
    const validBatch = previewAnswerCoverageJsonImport(JSON.stringify([
      {
        groupId: rec1.groupId,
        questionOrder: 1,
        expectedCardName: "錢幣皇后",
        expectedOrientation: "upright",
        functionalRole: "STATE",
        coverageCode: "AC-F",
        answeredContent: "完整回應",
        unansweredContent: "",
        limitationReasonCodes: [],
        rationale: "核對一致",
        evaluator: "chatgpt",
      },
      {
        groupId: rec2.groupId,
        questionOrder: 2,
        expectedCardName: "星幣10",
        expectedOrientation: "逆位",
        functionalRole: "STATE",
        coverageCode: "AC-P",
        answeredContent: "部分",
        unansweredContent: "缺少對象",
        limitationReasonCodes: ["AR04"],
        rationale: "核對一致",
        evaluator: "chatgpt",
      },
    ]), [rec1, rec2]);
    expect(validBatch.hasBlockingErrors).toBe(false);
    expect(validBatch.unverifiedCardCount).toBe(0);
    expect(validBatch.counts.newInitial).toBe(2);

    // Mismatch on Q2 blocks the ENTIRE batch (even Q1 must not be committed!)
    const mismatchedBatch = previewAnswerCoverageJsonImport(JSON.stringify([
      {
        groupId: rec1.groupId,
        questionOrder: 1,
        expectedCardName: "星幣皇后",
        expectedOrientation: "upright",
        functionalRole: "STATE",
        coverageCode: "AC-F",
        answeredContent: "完整",
        unansweredContent: "",
        limitationReasonCodes: [],
        rationale: "第一題正確",
        evaluator: "chatgpt",
      },
      {
        groupId: rec2.groupId,
        questionOrder: 2,
        expectedCardName: "聖杯10",
        expectedOrientation: "upright",
        functionalRole: "STATE",
        coverageCode: "AC-F",
        answeredContent: "完整",
        unansweredContent: "",
        limitationReasonCodes: [],
        rationale: "第二題看錯牌名與正逆位",
        evaluator: "chatgpt",
      },
    ]), [rec1, rec2]);
    expect(mismatchedBatch.hasBlockingErrors).toBe(true);
    expect(mismatchedBatch.counts.errors).toBe(1);
    expect(mismatchedBatch.items[1].errors.some((e) => e.includes("牌卡核對不符"))).toBe(true);
    expect(mismatchedBatch.items[1].errors.some((e) => e.includes("正逆位核對不符"))).toBe(true);
    const blockedResult = commitAnswerCoverageJsonImport(mismatchedBatch);
    expect(blockedResult.blocked).toBe(true);
    expect(blockedResult.createdInitial).toBe(0);
    expect(listAnswerCoverageAssessments()).toHaveLength(0);

    // Legacy JSON without expectedCardName / expectedOrientation remains compatible with warning
    const legacyBatch = previewAnswerCoverageJsonImport(JSON.stringify([
      {
        groupId: rec1.groupId,
        questionOrder: 1,
        functionalRole: "STATE",
        coverageCode: "AC-F",
        answeredContent: "完整",
        unansweredContent: "",
        limitationReasonCodes: [],
        rationale: "舊版格式",
        evaluator: "chatgpt",
      },
    ]), [rec1]);
    expect(legacyBatch.hasBlockingErrors).toBe(false);
    expect(legacyBatch.unverifiedCardCount).toBe(1);
    expect(legacyBatch.items[0].warnings.some((w) => w.includes("尚未進行原始牌卡與正逆位核對"))).toBe(true);
  });

  it("supports observationId fallback matching and blocks groupId/observationId or archive/main conflicts", () => {
    const mainRec = makeRecord({ id: "REC-MAIN-1", groupId: "GRP-20261206-0731", observationCode: "OBS-0731", questionOrder: 1 });
    const archRec = makeRecord({ id: "REC-ARC-1", groupId: "GRP-20261206-0731", observationCode: "OBS-0731", questionOrder: 1, archiveSetId: "archive_p1" });

    // Fallback via observationId when groupId is omitted
    const fallbackPreview = previewAnswerCoverageJsonImport(JSON.stringify([
      {
        observationId: "OBS-0731",
        questionOrder: 1,
        expectedCardName: "星幣皇后",
        expectedOrientation: "upright",
        coverageCode: "AC-F",
        answeredContent: "完整",
        unansweredContent: "",
        limitationReasonCodes: [],
        rationale: "以 observationId 唯一比對",
        evaluator: "chatgpt",
      },
    ]), [mainRec]);
    expect(fallbackPreview.hasBlockingErrors).toBe(false);
    expect(fallbackPreview.items[0].draft?.groupId).toBe("GRP-20261206-0731");
    expect(fallbackPreview.items[0].draft?.recordId).toBe("REC-MAIN-1");

    // Conflict between groupId and observationId is blocked
    const conflictPreview = previewAnswerCoverageJsonImport(JSON.stringify([
      {
        groupId: "GRP-20261206-0731",
        observationId: "OBS-OTHER",
        questionOrder: 1,
        expectedCardName: "星幣皇后",
        expectedOrientation: "upright",
        coverageCode: "AC-F",
        answeredContent: "完整",
        unansweredContent: "",
        limitationReasonCodes: [],
        rationale: "群組與觀測編號衝突",
        evaluator: "chatgpt",
      },
    ]), [mainRec]);
    expect(conflictPreview.hasBlockingErrors).toBe(true);
    expect(conflictPreview.items[0].errors.some((e) => e.includes("指向不同原始觀測群組"))).toBe(true);

    // Conflict between main and historical archive is blocked when archiveSetId is omitted
    const archiveConflict = previewAnswerCoverageJsonImport(JSON.stringify([
      {
        groupId: "GRP-20261206-0731",
        questionOrder: 1,
        expectedCardName: "星幣皇后",
        expectedOrientation: "upright",
        coverageCode: "AC-F",
        answeredContent: "完整",
        unansweredContent: "",
        limitationReasonCodes: [],
        rationale: "現行與封存衝突",
        evaluator: "chatgpt",
      },
    ]), [mainRec, archRec]);
    expect(archiveConflict.hasBlockingErrors).toBe(true);
    expect(archiveConflict.items[0].errors.some((e) => e.includes("現行資料與歷史封存資料存在相同觀測編號衝突"))).toBe(true);
  });

  it("allows direct AI-generated AC JSON import without exporting template when card name and orientation match", () => {
    const dbRec1 = makeRecord({
      id: "firestore-doc-abc1",
      groupId: "firestore-grp-xyz",
      observationCode: "GRP-20261208-2048",
      questionOrder: 1,
      cardName: "寶劍騎士",
      normalizedCardName: "寶劍騎士",
      orientation: "upright",
      orientationLabel: "正位",
    });
    const dbRec2 = makeRecord({
      id: "firestore-doc-abc2",
      groupId: "firestore-grp-xyz",
      observationCode: "GRP-20261208-2048",
      questionOrder: 2,
      cardName: "權杖皇后",
      normalizedCardName: "權杖皇后",
      orientation: "reversed",
      orientationLabel: "逆位",
    });

    const directAiJson = JSON.stringify({
      schemaVersion: 1,
      app: "tarot2026",
      exportType: "answer_coverage_assessments",
      ruleVersion: "AC-0.1-draft",
      assessments: [
        {
          observationId: "GRP-20261208-2048",
          recordId: "GRP-20261208-2048-01",
          groupId: "GRP-20261208-2048",
          questionOrder: 1,
          expectedCardName: "寶劍騎士",
          expectedOrientation: "upright",
          archiveSetId: null,
          functionalRole: "STATE",
          coverageCode: "AC-F",
          answeredContent: "直接面對問題與認知釐清。",
          unansweredContent: "具體道歉形式。",
          limitationReasonCodes: [],
          rationale: "涵蓋原題核心修復需求。",
          evaluator: "ChatGPT",
          evaluatorModelLabel: "GPT-6.2",
        },
        {
          observationId: "GRP-20261208-2048",
          recordId: "GRP-20261208-2048-02",
          groupId: "GRP-20261208-2048",
          questionOrder: 2,
          expectedCardName: "權杖皇后",
          expectedOrientation: "reversed",
          archiveSetId: null,
          functionalRole: "STATE",
          coverageCode: "AC-F",
          answeredContent: "重新建立自信與主體位置。",
          unansweredContent: "第三方實際經驗。",
          limitationReasonCodes: [],
          rationale: "涵蓋原題限定象徵。",
          evaluator: "ChatGPT",
          evaluatorModelLabel: "GPT-6.2",
        },
      ],
    });

    const preview = previewAnswerCoverageJsonImport(directAiJson, [dbRec1, dbRec2]);
    expect(preview.hasBlockingErrors).toBe(false);
    expect(preview.counts.newInitial).toBe(2);
    expect(preview.items[0].draft?.recordId).toBe("firestore-doc-abc1");
    expect(preview.items[0].draft?.groupId).toBe("firestore-grp-xyz");
    expect(preview.items[1].draft?.recordId).toBe("firestore-doc-abc2");
  });

  it("inherits top-level evaluator, researchDirection, and stage fields for compact 3-card AC JSON", () => {
    const threeSpread = [
      makeRecord({ id: "R-2129-1", groupId: "GRP-20261208-2129", questionOrder: 1, cardName: "聖杯9", normalizedCardName: "聖杯9", orientation: "upright", orientationLabel: "正位", questionText: "現況（STATE）｜情感需求？" }),
      makeRecord({ id: "R-2129-2", groupId: "GRP-20261208-2129", questionOrder: 2, cardName: "皇后", normalizedCardName: "皇后", orientation: "reversed", orientationLabel: "逆位", questionText: "角色（STATE）｜滋養結構？" }),
      makeRecord({ id: "R-2129-3", groupId: "GRP-20261208-2129", questionOrder: 3, cardName: "寶劍8", normalizedCardName: "寶劍8", orientation: "reversed", orientationLabel: "逆位", questionText: "行動（ACTION）｜自主行動？" }),
    ];

    const compactThreeJson = JSON.stringify({
      observationId: null,
      observationDate: "2026-12-08",
      researchDirection: "D04",
      researchDirectionCodingSource: "PRE_REGISTERED",
      assessmentStage: "STANDARD_NEW_OBSERVATION",
      evaluator: "ChatGPT",
      evaluatorModelLabel: "GPT-6.2",
      ruleVersion: "AC-0.1-draft",
      reviewStatus: "INITIAL",
      assessments: [
        {
          questionOrder: 1,
          expectedCardName: "聖杯9",
          expectedOrientation: "upright",
          functionalRole: "STATE",
          coverageCode: "AC-P",
          answeredContent: "情感需求象徵角色。",
          unansweredContent: "實際互動責任。",
          limitationReasonCodes: ["AR08"],
          rationale: "未充分涵蓋雙方互動角色。",
        },
        {
          questionOrder: 2,
          expectedCardName: "皇后",
          expectedOrientation: "reversed",
          functionalRole: "STATE",
          coverageCode: "AC-P",
          answeredContent: "滋養失衡結構。",
          unansweredContent: "責任分配。",
          limitationReasonCodes: ["AR04", "AR07"],
          rationale: "無法區分主體與對象。",
        },
        {
          questionOrder: 3,
          expectedCardName: "寶劍8",
          expectedOrientation: "reversed",
          functionalRole: "ACTION",
          coverageCode: "AC-N",
          answeredContent: "解除限制廣義象徵。",
          unansweredContent: "具體自主行動。",
          limitationReasonCodes: ["AR05", "AR08"],
          rationale: "ACTION 固定候選構念空缺。",
        },
      ],
    });

    const preview = previewAnswerCoverageJsonImport(compactThreeJson, threeSpread);
    expect(preview.hasBlockingErrors).toBe(false);
    expect(preview.counts.newInitial).toBe(3);
    expect(preview.items[0].draft).toMatchObject({
      recordId: "R-2129-1",
      groupId: "GRP-20261208-2129",
      evaluator: "chatgpt",
      evaluatorModelLabel: "GPT-6.2",
      primaryResearchDirection: "D04",
      coverageCode: "AC-P",
    });
    expect(preview.items[2].draft?.recordId).toBe("R-2129-3");
  });

  it("builds dynamic 3-card/5-card JSON templates with expectedCardName/expectedOrientation and no preset AI judgments", () => {
    const threeSpread = [
      makeRecord({ id: "R1", questionOrder: 1, questionText: "現況（STATE）｜目前互動如何？", cardName: "聖杯4", normalizedCardName: "聖杯4", orientation: "upright", orientationLabel: "正位" }),
      makeRecord({ id: "R2", questionOrder: 2, questionText: "阻力（OBSTACLE）｜主要阻力為何？", cardName: "星幣10", normalizedCardName: "星幣10", orientation: "reversed", orientationLabel: "逆位" }),
      makeRecord({ id: "R3", questionOrder: 3, questionText: "備用牌：未指定用途", cardName: "聖杯6", normalizedCardName: "聖杯6", orientation: "upright", orientationLabel: "正位" }),
    ];
    const tpl = buildGroupAnswerCoverageJsonTemplate(threeSpread);
    expect(tpl.assessments).toHaveLength(3);
    expect(tpl.assessments[0]).toMatchObject({
      questionOrder: 1,
      expectedCardName: "聖杯4",
      expectedOrientation: "upright",
      functionalRole: "STATE",
      primaryResearchDirection: null,
      coverageCode: "",
      limitationReasonCodes: [],
      rationale: "",
      evaluator: "",
    });
    expect(tpl.assessments[1]).toMatchObject({
      questionOrder: 2,
      expectedCardName: "星幣10",
      expectedOrientation: "reversed",
      functionalRole: "OBSTACLE",
      coverageCode: "",
      limitationReasonCodes: [],
    });
    // Spare card follows AC-X governance automatically
    expect(tpl.assessments[2]).toMatchObject({
      questionOrder: 3,
      expectedCardName: "聖杯6",
      expectedOrientation: "upright",
      functionalRole: "UNSPECIFIED",
      coverageCode: "AC-X",
      limitationReasonCodes: [],
    });
  });

  it("enforces strict read-only functionalRole resolution (no Chinese keyword inference, explicit conflict blocking, UNSPECIFIED != AC-X)", () => {
    // 1. Full-width and half-width explicit bracket tags resolve strictly
    expect(resolveReadOnlyFunctionalRole("家庭角色（STATE）｜互動如何？")).toBe("STATE");
    expect(resolveReadOnlyFunctionalRole("自主落實(VERIFY)｜如何辨識？")).toBe("VERIFY");

    // 2. Chinese prefix WITHOUT explicit bracket tag MUST return UNSPECIFIED (no keyword inference!)
    expect(resolveReadOnlyFunctionalRole("自主選擇｜小峰是否能自行決定？")).toBe("UNSPECIFIED");
    expect(resolveReadOnlyFunctionalRole("界線建立｜需要什麼條件？")).toBe("UNSPECIFIED");
    expect(resolveReadOnlyFunctionalRole("深層擔憂｜內心在擔心什麼？")).toBe("UNSPECIFIED");

    // 3. Conflict between stored record functionalRole and explicit bracket tag is reported and blocks import
    const conflictRec = makeRecord({
      id: "REC-CONFLICT",
      groupId: "GRP-CONFLICT",
      questionOrder: 1,
      functionalRole: "OBSTACLE",
      questionText: "自主選擇（STATE）｜目前狀態？",
    });
    const resolution = resolveStrictReadOnlyFunctionalRole({
      questionText: conflictRec.questionText,
      storedFunctionalRole: conflictRec.functionalRole,
    });
    expect(resolution.source).toBe("conflict");
    expect(resolution.role).toBe("UNSPECIFIED");

    const blockedPreview = previewAnswerCoverageJsonImport(JSON.stringify([
      {
        groupId: conflictRec.groupId,
        questionOrder: 1,
        expectedCardName: conflictRec.normalizedCardName,
        expectedOrientation: conflictRec.orientation,
        coverageCode: "AC-F",
        answeredContent: "完整",
        unansweredContent: "",
        limitationReasonCodes: [],
        rationale: "測試衝突阻擋",
        evaluator: "chatgpt",
      },
    ]), [conflictRec]);
    expect(blockedPreview.hasBlockingErrors).toBe(true);
    expect(blockedPreview.items[0].errors.some((e) => e.includes("衝突"))).toBe(true);

    // 4. UNSPECIFIED functionalRole on a normal questioned card MUST NOT become AC-X
    const unlabelledQuestionRec = makeRecord({
      id: "REC-UNSPEC",
      groupId: "GRP-UNSPEC",
      questionOrder: 5,
      questionText: "自主落實｜這張牌呈現什麼現象？",
    });
    const tpl = buildGroupAnswerCoverageJsonTemplate([unlabelledQuestionRec]);
    expect(tpl.assessments[0]).toMatchObject({
      recordId: "REC-UNSPEC",
      functionalRole: "UNSPECIFIED",
      coverageCode: "",
      limitationReasonCodes: [],
      primaryResearchDirection: null,
      secondaryResearchDirections: [],
      researchDirectionCodingSource: null,
    });
  });

  it("propagates pre-registered research directions into AC JSON template without fabricating PRE_REGISTERED when unset", () => {
    const preRegisteredRec = makeRecord({
      id: "REC-PRE-1",
      groupId: "GRP-PRE",
      questionOrder: 1,
      primaryResearchDirection: "D10",
      secondaryResearchDirections: ["D06", "D10", "D06"],
      researchDirectionCodingSource: "PRE_REGISTERED",
    });
    const unsetRec = makeRecord({
      id: "REC-UNSET-1",
      groupId: "GRP-UNSET",
      questionOrder: 1,
    });

    const preTpl = buildGroupAnswerCoverageJsonTemplate([preRegisteredRec]);
    expect(preTpl.assessments[0]).toMatchObject({
      recordId: "REC-PRE-1",
      expectedCardName: "星幣皇后",
      expectedOrientation: "upright",
      primaryResearchDirection: "D10",
      secondaryResearchDirections: ["D06"],
      researchDirectionCodingSource: "PRE_REGISTERED",
    });

    const unsetTpl = buildGroupAnswerCoverageJsonTemplate([unsetRec]);
    expect(unsetTpl.assessments[0]).toMatchObject({
      primaryResearchDirection: null,
      secondaryResearchDirections: [],
      researchDirectionCodingSource: null,
    });
  });

  it("summarizes per-group AC completion status for records list badges (unassessed / partial / complete / dual-AI / open)", () => {
    const slots = [
      makeRecord({ id: "G-1-01", groupId: "G-1", questionOrder: 1 }),
      makeRecord({ id: "G-1-02", groupId: "G-1", questionOrder: 2 }),
      makeRecord({ id: "G-1-03", groupId: "G-1", questionOrder: 3 }),
    ];

    expect(summarizeGroupAcStatus(slots, buildAcSlotEvaluatorMap([]))).toMatchObject({
      status: "unassessed",
      label: "未評估 AC",
    });

    appendAnswerCoverageAssessment({
      observationId: "G-1",
      recordId: "G-1-01",
      groupId: "G-1",
      questionOrder: 1,
      functionalRole: "STATE",
      coverageCode: "AC-F",
      answeredContent: "完整",
      unansweredContent: "",
      limitationReasonCodes: [],
      rationale: "第1題完成",
      evaluator: "chatgpt",
    });
    expect(summarizeGroupAcStatus(slots, buildAcSlotEvaluatorMap(listAnswerCoverageAssessments()))).toMatchObject({
      status: "partial",
      label: "AC 進行中 1/3",
    });

    for (const order of [2, 3]) {
      appendAnswerCoverageAssessment({
        observationId: "G-1",
        recordId: `G-1-0${order}`,
        groupId: "G-1",
        questionOrder: order,
        functionalRole: "STATE",
        coverageCode: "AC-F",
        answeredContent: "完整",
        unansweredContent: "",
        limitationReasonCodes: [],
        rationale: `第${order}題完成`,
        evaluator: "chatgpt",
      });
    }
    expect(summarizeGroupAcStatus(slots, buildAcSlotEvaluatorMap(listAnswerCoverageAssessments()))).toMatchObject({
      status: "complete",
      isDualAiComplete: false,
      label: "✓ 已完成 AC 3/3",
    });

    // Adding Gemini assessments on all 3 slots upgrades label to dual-AI complete
    for (const order of [1, 2, 3]) {
      appendAnswerCoverageAssessment({
        observationId: "G-1",
        recordId: `G-1-0${order}`,
        groupId: "G-1",
        questionOrder: order,
        functionalRole: "STATE",
        coverageCode: "AC-F",
        answeredContent: "完整",
        unansweredContent: "",
        limitationReasonCodes: [],
        rationale: `Gemini 第${order}題完成`,
        evaluator: "gemini",
      });
    }
    expect(summarizeGroupAcStatus(slots, buildAcSlotEvaluatorMap(listAnswerCoverageAssessments()))).toMatchObject({
      status: "complete",
      isDualAiComplete: true,
      label: "✓ AC 雙評 3/3",
    });

    const openSlots = [makeRecord({ id: "OPEN-1", groupId: "OPEN", recordType: "open_observation", questionText: "" })];
    expect(summarizeGroupAcStatus(openSlots, buildAcSlotEvaluatorMap([]))).toMatchObject({
      status: "na",
      label: "AC 不適用",
    });
  });

  it("builds AC Phase 2 dashboard report with filters, dimensional breakdowns, AR ranking, and dual-AI comparison", () => {
    const rec1 = makeRecord({
      id: "D-1",
      groupId: "GRP-D",
      questionOrder: 1,
      questionText: "家庭角色（STATE）｜互動如何？",
      orientation: "upright",
      orientationLabel: "正位",
      primaryResearchDirection: "D10",
      secondaryResearchDirections: ["D06"],
      drawMethod: "公平日期時間五序號抽牌",
    });
    const rec2 = makeRecord({
      id: "D-2",
      groupId: "GRP-D",
      questionOrder: 2,
      questionText: "外部阻力（OBSTACLE）｜主要阻力？",
      orientation: "reversed",
      orientationLabel: "逆位",
      primaryResearchDirection: "D10",
      secondaryResearchDirections: [],
      drawMethod: "公平日期時間五序號抽牌",
    });
    const rec3 = makeRecord({
      id: "D-3",
      groupId: "GRP-D",
      questionOrder: 3,
      questionText: "自主落實（VERIFY）｜如何辨識？",
      orientation: "upright",
      orientationLabel: "正位",
      drawMethod: "公平日期時間五序號抽牌",
    });

    appendAnswerCoverageAssessment({
      observationId: "GRP-D",
      recordId: "D-1",
      groupId: "GRP-D",
      questionOrder: 1,
      functionalRole: "STATE",
      primaryResearchDirection: "D10",
      secondaryResearchDirections: ["D06"],
      researchDirectionCodingSource: "PRE_REGISTERED",
      coverageCode: "AC-F",
      answeredContent: "完整",
      unansweredContent: "",
      limitationReasonCodes: [],
      rationale: "完整回答",
      evaluator: "chatgpt",
    });
    appendAnswerCoverageAssessment({
      observationId: "GRP-D",
      recordId: "D-2",
      groupId: "GRP-D",
      questionOrder: 2,
      functionalRole: "OBSTACLE",
      primaryResearchDirection: "D10",
      researchDirectionCodingSource: "PRE_REGISTERED",
      coverageCode: "AC-P",
      answeredContent: "部分",
      unansweredContent: "缺對象",
      limitationReasonCodes: ["AR04", "AR07"],
      rationale: "部分回答",
      evaluator: "chatgpt",
    });
    appendAnswerCoverageAssessment({
      observationId: "GRP-D",
      recordId: "D-2",
      groupId: "GRP-D",
      questionOrder: 2,
      functionalRole: "OBSTACLE",
      primaryResearchDirection: "D10",
      researchDirectionCodingSource: "PRE_REGISTERED",
      coverageCode: "AC-F",
      answeredContent: "完整",
      unansweredContent: "",
      limitationReasonCodes: [],
      rationale: "Gemini 首評完整",
      evaluator: "gemini",
    });

    const report = buildAcDashboardReport({
      records: [rec1, rec2, rec3],
      assessments: listAnswerCoverageAssessments(),
      filters: DEFAULT_AC_DASHBOARD_FILTERS,
    });

    expect(report.summary.nTotal).toBe(3);
    expect(report.summary.nEval).toBe(2);
    expect(report.summary.nValid).toBe(2);
    expect(report.summary.unassessedCount).toBe(1);
    expect(report.summary.fullCoverageRatePct).toBe(50);
    expect(report.reasonRanking.map((r) => r.code)).toEqual(["AR04", "AR07"]);
    expect(report.byFunctionalRole).toHaveLength(3);
    expect(report.dualAi.sharedSlotCount).toBe(1);
    expect(report.dualAi.exactMatchCount).toBe(0);
    expect(report.dualAi.divergentRows[0]).toMatchObject({
      groupId: "GRP-D",
      questionOrder: 2,
      chatgptCode: "AC-P",
      geminiCode: "AC-F",
    });

    // Filtering by functionalRole narrows denominator strictly
    const verifyOnly = buildAcDashboardReport({
      records: [rec1, rec2, rec3],
      assessments: listAnswerCoverageAssessments(),
      filters: { ...DEFAULT_AC_DASHBOARD_FILTERS, functionalRole: "VERIFY" },
    });
    expect(verifyOnly.summary.nTotal).toBe(1);
    expect(verifyOnly.summary.nValid).toBe(0);
    expect(verifyOnly.summary.fullCoverageRatePct).toBeNull();
  });

  it("inherits 12-dimension classification from original records, normalizes aliases, warns when missing, and supports multi-group AC JSON import", () => {
    const recWithDir = makeRecord({
      id: "GRP-A-01",
      groupId: "GRP-A",
      questionOrder: 1,
      primaryResearchDirection: "D03",
      secondaryResearchDirections: ["D04", "D08"],
      researchDirectionCodingSource: "PRE_REGISTERED",
    });
    const recWithoutDir = makeRecord({
      id: "GRP-B-01",
      groupId: "GRP-B",
      questionOrder: 1,
      primaryResearchDirection: null,
      secondaryResearchDirections: [],
      researchDirectionCodingSource: null,
    });
    const recAlias = makeRecord({
      id: "GRP-C-01",
      groupId: "GRP-C",
      questionOrder: 1,
      primaryResearchDirection: null,
      secondaryResearchDirections: [],
      researchDirectionCodingSource: null,
    });

    const multiGroupJson = JSON.stringify({
      schemaVersion: 1,
      app: "tarot2026",
      exportType: "answer_coverage_assessments",
      assessments: [
        {
          // Omitted directions -> should inherit D03 + [D04, D08] from recWithDir
          groupId: "GRP-A",
          recordId: "GRP-A-01",
          questionOrder: 1,
          archiveSetId: null,
          functionalRole: "STATE",
          coverageCode: "AC-F",
          answeredContent: "完整",
          unansweredContent: "",
          limitationReasonCodes: [],
          rationale: "繼承原題組面向",
          evaluator: "chatgpt",
        },
        {
          // Both JSON and record lack directions -> non-blocking warning & missingDirectionCount=1
          groupId: "GRP-B",
          recordId: "GRP-B-01",
          questionOrder: 1,
          archiveSetId: null,
          functionalRole: "STATE",
          coverageCode: "AC-P",
          answeredContent: "部分",
          unansweredContent: "缺方向",
          limitationReasonCodes: ["AR07"],
          rationale: "缺少12大面向",
          evaluator: "chatgpt",
        },
        {
          // Labeled & lowercase direction aliases should normalize cleanly
          groupId: "GRP-C",
          recordId: "GRP-C-01",
          questionOrder: 1,
          archiveSetId: null,
          functionalRole: "STATE",
          primaryDirection: "d04 關係循環機制",
          secondaryDirections: [" d02 ", "D09｜長期伴侶與承諾"],
          researchDirectionCodingSource: "post_hoc",
          coverageCode: "AC-F",
          answeredContent: "完整",
          unansweredContent: "",
          limitationReasonCodes: [],
          rationale: "別名與大小寫正規化",
          evaluator: "chatgpt",
        },
      ],
    });

    const preview = previewAnswerCoverageJsonImport(multiGroupJson, [recWithDir, recWithoutDir, recAlias]);
    expect(preview.hasBlockingErrors).toBe(false);
    expect(preview.counts.newInitial).toBe(3);
    expect(preview.inheritedDirectionCount).toBe(1);
    expect(preview.missingDirectionCount).toBe(1);
    expect(preview.items[0].draft).toMatchObject({
      primaryResearchDirection: "D03",
      secondaryResearchDirections: ["D04", "D08"],
      researchDirectionCodingSource: "PRE_REGISTERED",
    });
    expect(preview.items[0].resolvedSummary).toContain("D03+D04/D08");
    expect(preview.items[1].warnings.some((w) => w.includes("未填寫十二大研究面向"))).toBe(true);
    expect(preview.items[1].resolvedSummary).toContain("未填12面向");
    expect(preview.items[2].draft).toMatchObject({
      primaryResearchDirection: "D04",
      secondaryResearchDirections: ["D02", "D09"],
      researchDirectionCodingSource: "POST_HOC",
    });

    // Invalid direction code must still be blocked
    const invalidDirPreview = previewAnswerCoverageJsonImport(JSON.stringify([
      {
        groupId: "GRP-B",
        questionOrder: 1,
        primaryResearchDirection: "D99",
        coverageCode: "AC-F",
        answeredContent: "完整",
        unansweredContent: "",
        limitationReasonCodes: [],
        rationale: "無效面向代碼",
        evaluator: "chatgpt",
      },
    ]), [recWithoutDir]);
    expect(invalidDirPreview.hasBlockingErrors).toBe(true);
    expect(invalidDirPreview.items[0].errors.some((e) => e.includes("無效的主要研究面向代碼"))).toBe(true);
  });

  it("preserves AC-derived 12-dimension classification across evaluators in dashboard breakdown", () => {
    const rec = makeRecord({
      id: "GRP-CROSS-01",
      groupId: "GRP-CROSS",
      questionOrder: 1,
      primaryResearchDirection: null,
      secondaryResearchDirections: [],
    });

    appendAnswerCoverageAssessment({
      observationId: "GRP-CROSS",
      recordId: "GRP-CROSS-01",
      groupId: "GRP-CROSS",
      questionOrder: 1,
      functionalRole: "STATE",
      primaryResearchDirection: "D09",
      secondaryResearchDirections: ["D06"],
      researchDirectionCodingSource: "POST_HOC",
      coverageCode: "AC-F",
      answeredContent: "完整",
      unansweredContent: "",
      limitationReasonCodes: [],
      rationale: "ChatGPT 標記 D09",
      evaluator: "chatgpt",
    });

    // Switching evaluator to gemini (who hasn't assessed yet) should still classify slot under D09/D06 instead of UNCLASSIFIED
    const geminiView = buildAcDashboardReport({
      records: [rec],
      assessments: listAnswerCoverageAssessments(),
      filters: { ...DEFAULT_AC_DASHBOARD_FILTERS, evaluator: "gemini" },
    });
    expect(geminiView.byResearchDirection.some((row) => row.key === "D09")).toBe(true);
    expect(geminiView.byResearchDirection.some((row) => row.key === "D06")).toBe(true);
    expect(geminiView.byResearchDirection.some((row) => row.key === "UNCLASSIFIED")).toBe(false);
  });

  it("normalizes combined evaluator labels (e.g. 'ChatGPT GPT-6.2') and questionOrder/card aliases on single-group direct import", () => {
    const rec1 = makeRecord({
      id: "GRP-20261213-2326-01",
      groupId: "GRP-20261213-2326",
      questionOrder: 1,
      cardName: "權杖1",
      normalizedCardName: "權杖1",
      orientation: "upright",
      orientationLabel: "正位",
    });
    const rec2 = makeRecord({
      id: "GRP-20261213-2326-02",
      groupId: "GRP-20261213-2326",
      questionOrder: 2,
      cardName: "寶劍侍者",
      normalizedCardName: "寶劍侍者",
      orientation: "reversed",
      orientationLabel: "逆位",
    });

    const preview = previewAnswerCoverageJsonImport(JSON.stringify({
      observationId: "OBS-20261213-2326",
      evaluator: "ChatGPT GPT-6.2",
      primaryResearchDirection: "D01",
      secondaryResearchDirections: ["D03", "D09", "D11"],
      researchDirectionCodingSource: "PRE_REGISTERED",
      assessments: [
        {
          position: "Q1",
          cardName: "權杖1",
          orientation: "正位",
          coverageCode: "AC-P",
          answered: "部分回答",
          unanswered: "互動細節",
          limitationReasonCodes: ["AR04"],
          rationale: "部分涵蓋",
          verification: "實際行為紀錄",
          recommendation: "保留競爭情境",
        },
        {
          cardName: "寶劍侍者",
          orientation: "reversed",
          coverageCode: "AC-F",
          answeredContent: "完整回答",
          unansweredContent: "",
          limitationReasonCodes: [],
          rationale: "完整涵蓋",
        },
      ],
    }), [rec1, rec2]);

    expect(preview.hasBlockingErrors).toBe(false);
    expect(preview.counts.newInitial).toBe(2);
    expect(preview.items[0].draft?.recordId).toBe("GRP-20261213-2326-01");
    expect(preview.items[0].draft?.evaluator).toBe("chatgpt");
    expect(preview.items[0].draft?.evaluatorModelLabel).toBe("GPT-6.2");
    expect(preview.items[0].draft?.answeredContent).toBe("部分回答");
    expect(preview.items[0].draft?.unansweredContent).toBe("互動細節");
    expect(preview.items[0].draft?.verificationContent).toBe("實際行為紀錄");
    expect(preview.items[0].draft?.handlingRecommendation).toBe("保留競爭情境");
    expect(preview.items[1].draft?.recordId).toBe("GRP-20261213-2326-02");
    expect(preview.items[1].draft?.questionOrder).toBe(2);
  });
});
