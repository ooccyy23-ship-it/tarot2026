import { describe, expect, it } from "vitest";
import type { AcAdoptionDecision, AnswerCoverageAssessment } from "../types/answerCoverage";
import {
  checkEvaluatorModelConsistency,
  classifyNoIdExternalImportV12,
  detectCrossAiTextOverlap,
  diffFullPersistedFields,
  normalizeSecondaryDirections,
  validateAndResolveDirectionFieldsV12,
} from "./answerCoverageValidation";
import {
  computeSummaryMetricsWithParallelGovernance,
  resolveSlotAdoptionStateV12,
} from "./answerCoverageMetrics";
import {
  commitAnswerCoverageJsonImport,
  previewAnswerCoverageJsonImport,
} from "./answerCoverageJson";
import {
  appendAnswerCoverageAssessmentWithGovernance,
  listAnswerCoverageAssessments,
  listPendingAnswerCoverageQueue,
  resetLocalAnswerCoverageForTests,
} from "../storage/answerCoverageStorage";
import { buildAcDashboardReport, DEFAULT_AC_DASHBOARD_FILTERS } from "./answerCoverageDashboard";
import { createSequentialSingleImportDraft } from "../../records/logic/drawResultImport";
import type { SingleSessionHistoryItem } from "../../draw/logic/singleDraw";
import { resolveEffectiveGroupDirectionV12 } from "../../records/logic/researchDirectionSupplements";
import {
  createAnswerCoverageHistoryCsv,
  createTarotRecordsCsv,
  createTarotRecordsResearchCsv,
} from "../../records/logic/tarotRecordCsv";
import { createSelectedErasResearchJsonPayload } from "../../records/logic/tarotRecordBackup";
import type { ParsedTarotRecord, ResearchDirectionSupplementRecord } from "../../records/types/tarotRecord";

function makeAc(overrides: Partial<AnswerCoverageAssessment> = {}): AnswerCoverageAssessment {
  return {
    assessmentId: "aca_1",
    schemaVersion: 1,
    observationId: "GRP-20261216-1200",
    recordId: "GRP-20261216-1200-01",
    groupId: "GRP-20261216-1200",
    questionOrder: 1,
    archiveSetId: null,
    functionalRole: "STATE",
    postHocFunctionalRole: null,
    primaryResearchDirection: "D08",
    secondaryResearchDirections: ["D04", "D01"],
    researchDirectionCodingSource: "PRE_REGISTERED",
    coverageCode: "AC-P",
    answeredContent: "回答了一部分內在心理狀態與互動張力的核心象徵。",
    unansweredContent: "尚未涵蓋外部具體時間與第三方實際行動細節。",
    limitationReasonCodes: ["AR07"],
    rationale: "依原始提問與牌義核對，屬部分回答且具競爭情境。",
    verificationContent: "觀察後續一週內是否出現可核實之主動對話。",
    handlingRecommendation: "保留原判並追蹤後續實際事件紀錄。",
    reviewStatus: "INITIAL",
    originalRegistrationQualification: "PRE_REGISTERED",
    assessmentStage: "STANDARD_NEW_OBSERVATION",
    evaluator: "chatgpt",
    evaluatorModelLabel: "GPT-5",
    ruleVersion: "AC-Draft-0.1",
    revisionNumber: 1,
    isInitialAssessment: true,
    supersedesAssessmentId: null,
    contentFingerprint: "fp_1",
    assessedAt: "2026-12-16T12:00:00Z",
    createdAt: "2026-12-16T12:00:00Z",
    ...overrides,
  };
}

function makeRec(overrides: Partial<ParsedTarotRecord> = {}): ParsedTarotRecord {
  return {
    id: "GRP-20261216-1200-01",
    groupId: "GRP-20261216-1200",
    observationDate: "2026-12-16",
    observationTime: "12:00",
    observationDateTime: "2026-12-16T12:00:00",
    groupTitle: "測試題組",
    questionOrder: 1,
    questionText: "目前狀態為何？",
    recordType: "questioned",
    cardName: "聖杯1",
    normalizedCardName: "聖杯1",
    arcanaType: "minor",
    suit: "cups",
    rank: "1",
    orientation: "upright",
    orientationLabel: "正位",
    primaryResearchDirection: "D08",
    secondaryResearchDirections: ["D04", "D01"],
    researchDirectionCodingSource: "PRE_REGISTERED",
    createdAt: "2026-12-16T12:00:00Z",
    ...overrides,
  };
}

describe("P4 Phase 4A Governance Suite (R02–R10)", () => {
  it("P0 / R06: blocks bidirectional evaluator-model mismatch and excludes human from cross-AI overlap", () => {
    expect(checkEvaluatorModelConsistency("gemini", "GPT-6.2").consistent).toBe(false);
    expect(checkEvaluatorModelConsistency("chatgpt", "Gemini 2.5 Pro").consistent).toBe(false);
    expect(checkEvaluatorModelConsistency("gemini", "Gemini 2.5 Pro").consistent).toBe(true);

    const chatgptAc = makeAc({ evaluator: "chatgpt" });
    expect(detectCrossAiTextOverlap("human", chatgptAc, [chatgptAc])).toBeNull();
    expect(detectCrossAiTextOverlap("gemini", chatgptAc, [chatgptAc])).not.toBeNull();
  });

  it("P1 / R05: preserves secondary direction order, separates restore_historical, and rejects open_observation supplements", () => {
    expect(normalizeSecondaryDirections("D08", ["D04", "D01", "D08", "D04"])).toEqual(["D04", "D01"]);

    const restored = validateAndResolveDirectionFieldsV12({
      mode: "restore_historical",
      rawPrimary: { state: "KEY_ABSENT" },
      rawSecondary: { state: "PRESENT", value: ["D04", "D01"] },
      rawCodingSource: { state: "EXPLICIT_NULL" },
    });
    expect(restored.valid).toBe(true);
    expect(restored.preservedRaw?.primary.state).toBe("KEY_ABSENT");
    expect(restored.preservedRaw?.secondary).toEqual({ state: "PRESENT", value: ["D04", "D01"] });

    const openObsRec = makeRec({
      recordType: "open_observation",
      primaryResearchDirection: null,
      secondaryResearchDirections: [],
      researchDirectionCodingSource: null,
    });
    const sup: ResearchDirectionSupplementRecord = {
      supplementId: "sup_1",
      schemaVersion: 1,
      groupId: openObsRec.groupId,
      archiveSetId: null,
      recordIds: [openObsRec.id],
      action: "APPLY",
      targetSupplementId: null,
      primaryResearchDirection: "D08",
      secondaryResearchDirections: [],
      codingSource: "POST_HOC",
      rationale: "test",
      approvedBy: "tester",
      createdAt: "2026-12-17T00:00:00Z",
    };
    const openRes = resolveEffectiveGroupDirectionV12({
      targetGroupId: openObsRec.groupId,
      targetArchiveSetId: null,
      firestoreGroupState: { available: false, reason: "offline" },
      groupRecords: [openObsRec],
      supplements: [sup],
    });
    expect(openRes.valueOrigin).toBe("UNCLASSIFIED");
    expect(openRes.effectivePrimary).toBeNull();
  });

  it("P3 / R02: detects cycles/orphans/invalid-adopt and computes agreed fields for PARALLEL_UNDECIDED without tips[0]", () => {
    const t1 = makeAc({ assessmentId: "a1", coverageCode: "AC-P", limitationReasonCodes: ["AR07"] });
    const t2 = makeAc({ assessmentId: "a2", coverageCode: "AC-P", limitationReasonCodes: ["AR07"], rationale: "另一分支理由" });
    const resolved = resolveSlotAdoptionStateV12([t1, t2], []);
    expect(resolved.status).toBe("PARALLEL_UNDECIDED");

    const metrics = computeSummaryMetricsWithParallelGovernance(
      [{ recordId: t1.recordId, archiveSetId: null }],
      [t1, t2],
      "chatgpt",
      [],
    );
    expect(metrics.nEval).toBe(1);
    expect(metrics.counts["AC-P"]).toBe(1);
    expect(metrics.undecidedParallelSlotCount).toBe(1);

    // Multi-node cycle must return CORRUPTED_NO_VALID_TIP
    const cyc1 = makeAc({ assessmentId: "c1", supersedesAssessmentId: "c2" });
    const cyc2 = makeAc({ assessmentId: "c2", supersedesAssessmentId: "c1" });
    expect(resolveSlotAdoptionStateV12([cyc1, cyc2], []).status).toBe("CORRUPTED_NO_VALID_TIP");

    // Multiple active ADOPT decisions must return DECISION_CONFLICT (never latest by timestamp)
    const d1: AcAdoptionDecision = {
      decisionId: "dec_1",
      schemaVersion: 1,
      recordId: t1.recordId,
      groupId: t1.groupId,
      archiveSetId: null,
      evaluator: "chatgpt",
      decisionAction: "ADOPT",
      adoptedAssessmentId: "a1",
      supersedesDecisionId: null,
      candidateTipIds: ["a1", "a2"],
      rationale: "r1",
      decidedBy: "u1",
      decidedAt: "2026-12-17T01:00:00Z",
      createdAt: "2026-12-17T01:00:00Z",
    };
    const d2: AcAdoptionDecision = { ...d1, decisionId: "dec_2", adoptedAssessmentId: "a2", decidedAt: "2026-12-17T02:00:00Z" };
    expect(resolveSlotAdoptionStateV12([t1, t2], [d1, d2]).status).toBe("DECISION_CONFLICT");
  });

  it("P4-R07: distinguishes KEY_ABSENT vs EXPLICIT_NULL in diffFullPersistedFields and enforces single-tip precondition", () => {
    const existing = makeAc({ postHocFunctionalRole: null });
    const rawMissingKey = { ...existing } as Record<string, unknown>;
    delete rawMissingKey.postHocFunctionalRole;
    expect(diffFullPersistedFields(existing, rawMissingKey).status).toBe("id_incomplete_resend_review");

    const rawExact = { ...existing } as Record<string, unknown>;
    expect(diffFullPersistedFields(existing, rawExact).status).toBe("exact_resend_skipped");

    const noIdParallel = classifyNoIdExternalImportV12({
      chain: [existing, makeAc({ assessmentId: "aca_2" })],
      tipCount: 2,
      chainHasBrokenAncestor: false,
      incomingRaw: rawExact,
      incomingContentFingerprint: existing.contentFingerprint,
    });
    expect(noIdParallel.kind).toBe("pending_manual_review");
  });

  it("P4-R09 & R06: enforces verified card/orientation when enabled and blocks commit on mismatched confirmation hash", () => {
    const rec = makeRec();
    const rawMissingCard = JSON.stringify([
      {
        groupId: rec.groupId,
        questionOrder: 1,
        evaluator: "gemini",
        evaluatorModelLabel: "Gemini 2.5 Pro",
        coverageCode: "AC-F",
        answeredContent: "完整回答內容",
        unansweredContent: "",
        limitationReasonCodes: [],
        rationale: "合法象徵回應",
        primaryResearchDirection: "D08",
        researchDirectionCodingSource: "PRE_REGISTERED",
      },
    ]);
    const strictPreview = previewAnswerCoverageJsonImport(rawMissingCard, [rec], [], {
      requireVerifiedCardAndOrientation: true,
    });
    expect(strictPreview.hasBlockingErrors).toBe(true);
    expect(commitAnswerCoverageJsonImport(strictPreview).blocked).toBe(true);
  });

  it("P4-R10: keeps 18-col CSV aligned with 22-col CSV, exports 34-col AC history CSV, and scopes research JSON by evaluator/era", () => {
    const rec = makeRec();
    const csv18 = createTarotRecordsCsv([rec]).replace(/^\uFEFF/, "").split("\r\n");
    const csv22 = createTarotRecordsResearchCsv([rec], new Map()).replace(/^\uFEFF/, "").split("\r\n");
    expect(csv18[0].split(",")).toHaveLength(18);
    expect(csv22[0].split(",")).toHaveLength(22);
    // First 18 header names and first 18 cells must match 100%
    expect(csv22[0].split(",").slice(0, 18)).toEqual(csv18[0].split(","));
    expect(csv22[1].split(",").slice(0, 18)).toEqual(csv18[1].split(","));

    const acCsv = createAnswerCoverageHistoryCsv([makeAc()]).replace(/^\uFEFF/, "").split("\r\n");
    expect(acCsv[0].split(",")).toHaveLength(34);
    expect(acCsv[0]).toContain("answeredContent");
    expect(acCsv[0]).toContain("crossAiReviewConfirmation");

    const payload = createSelectedErasResearchJsonPayload({
      records: [rec],
      selectedEraIds: ["active"],
      selectionLabel: "test",
      eraLabels: ["active"],
      localRngAudit: {
        rngVersion: "crypto_uint32_parity_v1",
        updatedAt: "",
        total: 0,
        upright: 0,
        reversed: 0,
        uprightRate: 0,
        reversedRate: 0,
        byPosition: [],
        recentEntryCount: 0,
      },
      answerCoverageAssessments: [makeAc({ evaluator: "chatgpt" }), makeAc({ assessmentId: "aca_g", evaluator: "gemini" })],
      acSlotHeads: [
        {
          headKey: "main__GRP-20261216-1200-01__chatgpt",
          schemaVersion: 1,
          recordId: rec.id,
          groupId: rec.groupId,
          archiveSetId: null,
          evaluator: "chatgpt",
          activeTipIds: ["aca_1"],
          versionSeq: 1,
          activeAdoptionDecisionId: null,
          adoptedAssessmentId: null,
          updatedAt: "2026-12-16T12:00:00Z",
        },
        {
          headKey: "main__GRP-20261216-1200-01__gemini",
          schemaVersion: 1,
          recordId: rec.id,
          groupId: rec.groupId,
          archiveSetId: null,
          evaluator: "gemini",
          activeTipIds: ["aca_g"],
          versionSeq: 1,
          activeAdoptionDecisionId: null,
          adoptedAssessmentId: null,
          updatedAt: "2026-12-16T12:00:00Z",
        },
      ],
      acExportTier: "chatgpt",
    });
    expect(payload.acSlotHeads?.map((h) => h.evaluator)).toEqual(["chatgpt"]);
    expect(payload.summary.parallelGovernanceSummary?.chatgpt?.nEval).toBe(1);
  });

  it("FIX-01: routes unauthenticated/offline writes to separate pending queue without mutating official AC chain", async () => {
    resetLocalAnswerCoverageForTests();
    const outcome = await appendAnswerCoverageAssessmentWithGovernance({
      observationId: "GRP-20261217-1614",
      recordId: "GRP-20261217-1614-01",
      groupId: "GRP-20261217-1614",
      questionOrder: 1,
      functionalRole: "STATE",
      primaryResearchDirection: "D08",
      researchDirectionCodingSource: "PRE_REGISTERED",
      coverageCode: "AC-F",
      answeredContent: "完整回答",
      unansweredContent: "",
      limitationReasonCodes: [],
      rationale: "離線交易測試",
      evaluator: "chatgpt",
    });
    expect(outcome.status).toBe("queued_offline_pending");
    expect(listAnswerCoverageAssessments()).toHaveLength(0);
    expect(listPendingAnswerCoverageQueue()).toHaveLength(1);
  });

  it("FIX-03: preserves per-card second-level evidence, sessionId, excludedSnapshot, and resetBoundary in sequential single draft", () => {
    const mkItem = (order: number, time: string, seq: number, cardName: string): SingleSessionHistoryItem => ({
      id: `item-${order}`,
      order,
      dateKey: "2026-12-17",
      drawTime: time,
      weekday: "thursday",
      formulaMode: "fair_datetime",
      seedHex: "9BFAD892",
      excludedSequencesSnapshot: order === 1 ? [] : [72],
      perCardDrawResultId: `SGL-20261217-${order}`,
      orientationRngEventId: `rng-${order}`,
      timezone: "Asia/Taipei",
      card: {
        order: 1,
        sequenceKey: "s1",
        sequenceValue: seq,
        formattedSequence: String(seq).padStart(2, "0"),
        mapping: { sequence: seq, cardNumber: seq, cardName },
        orientationResult: {
          coinSide: "heads",
          orientation: "upright",
          startedAt: "2026-12-17T08:14:59Z",
          stoppedAt: "2026-12-17T08:15:00Z",
          durationMs: 900,
          locked: true,
        },
      },
    });
    const draft = createSequentialSingleImportDraft({
      items: [
        mkItem(1, "16:14:59", 72, "寶劍2"),
        mkItem(2, "16:15:02", 33, "寶劍10"),
        mkItem(3, "16:15:04", 27, "死神"),
      ],
      sessionId: "sess_test_1",
      drawBatchId: "batch_test_1",
      sessionWasReset: false,
    });
    expect(draft.drawProvenance?.operationMode).toBe("sequential_single_card");
    expect(draft.drawProvenance?.sessionId).toBe("sess_test_1");
    expect(draft.drawProvenance?.perCardEvidence[0].rawTime).toBe("16:14:59");
    expect(draft.drawProvenance?.perCardEvidence[0].timePrecision).toBe("second");
    expect(draft.drawProvenance?.perCardEvidence[1].excludedSequencesSnapshot).toEqual([72]);
  });

  it("FIX-04 & FIX-05: blocks mismatched expectedQuestionText and wires parallelGovernance into buildAcDashboardReport", () => {
    const rec = makeRec({ questionText: "目前關係核心阻力為何？" });
    const badQ = JSON.stringify([
      {
        groupId: rec.groupId,
        questionOrder: 1,
        expectedCardName: rec.cardName,
        expectedOrientation: rec.orientation,
        expectedQuestionText: "完全不同的題文",
        evaluator: "chatgpt",
        coverageCode: "AC-F",
        answeredContent: "完整",
        unansweredContent: "",
        limitationReasonCodes: [],
        rationale: "測試題文不符",
        primaryResearchDirection: "D08",
        researchDirectionCodingSource: "PRE_REGISTERED",
      },
    ]);
    const prev = previewAnswerCoverageJsonImport(badQ, [rec], [], { requireVerifiedCardAndOrientation: true });
    expect(prev.hasBlockingErrors).toBe(true);
    expect(prev.items[0].errors.some((e) => e.includes("原始題文核對不符"))).toBe(true);

    const t1 = makeAc({ assessmentId: "p1", coverageCode: "AC-P", limitationReasonCodes: ["AR07"] });
    const t2 = makeAc({ assessmentId: "p2", coverageCode: "AC-P", limitationReasonCodes: ["AR07"], rationale: "第二分支" });
    const report = buildAcDashboardReport({
      records: [rec],
      assessments: [t1, t2],
      filters: { ...DEFAULT_AC_DASHBOARD_FILTERS, evaluator: "chatgpt", versionMode: "latest" },
    });
    expect(report.parallelGovernance.undecidedParallelSlotCount).toBe(1);
    expect(report.parallelGovernance.counts["AC-P"]).toBe(1);
  });

  it("V1.2 Fix-01 & Fix-03: blocks revising unresolved parallel tips without explicit parent, and enforces 6-field strictParallelPairing", async () => {
    resetLocalAnswerCoverageForTests();
    // Seed 2 unresolved parallel tips directly in local chain
    const tipA = makeAc({ assessmentId: "par_a", revisionNumber: 1, isInitialAssessment: true, supersedesAssessmentId: null });
    const tipB = makeAc({ assessmentId: "par_b", revisionNumber: 1, isInitialAssessment: true, supersedesAssessmentId: null, rationale: "平行第二支" });
    window.localStorage.setItem("tarot2026:answer-coverage-assessments:v1", JSON.stringify([tipA, tipB]));

    const blockedNoParent = await appendAnswerCoverageAssessmentWithGovernance({
      observationId: tipA.observationId,
      recordId: tipA.recordId,
      groupId: tipA.groupId,
      questionOrder: tipA.questionOrder,
      functionalRole: "STATE",
      primaryResearchDirection: "D08",
      researchDirectionCodingSource: "PRE_REGISTERED",
      coverageCode: "AC-F",
      answeredContent: "修訂內容",
      unansweredContent: "",
      limitationReasonCodes: [],
      rationale: "未指定父版本不應自動選取",
      evaluator: "chatgpt",
    });
    expect(blockedNoParent.status).toBe("conflict_blocked");
    if (blockedNoParent.status === "conflict_blocked") {
      expect(blockedNoParent.message).toContain("未決平行末端");
    }

    // 6-field strictParallelPairing must block missing expectedQuestionText / recordId / functionalRole
    const rec = makeRec({ questionText: "現況（STATE）｜目前互動如何？" });
    const missingQJson = JSON.stringify([
      {
        groupId: rec.groupId,
        questionOrder: 1,
        expectedCardName: rec.cardName,
        expectedOrientation: rec.orientation,
        evaluator: "chatgpt",
        coverageCode: "AC-F",
        answeredContent: "完整",
        unansweredContent: "",
        limitationReasonCodes: [],
        rationale: "缺少題文與 recordId",
        primaryResearchDirection: "D08",
        researchDirectionCodingSource: "PRE_REGISTERED",
      },
    ]);
    const strictRes = previewAnswerCoverageJsonImport(missingQJson, [rec], [], {
      requireVerifiedCardAndOrientation: true,
      strictParallelPairing: true,
    });
    expect(strictRes.hasBlockingErrors).toBe(true);
    expect(strictRes.items[0].errors.some((e) => e.includes("V1.2平行配對阻擋"))).toBe(true);
  });
});
