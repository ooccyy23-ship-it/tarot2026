import { beforeEach, describe, expect, it } from "vitest";
import {
  commitSelfReflectionJsonImport,
  deleteSelfReflectionSupplement,
  listSelfReflectionSupplements,
  listSelfReflectionsForObservation,
  previewSelfReflectionJsonImport,
  resetLocalSelfReflectionsForTests,
} from "./selfReflectionStorage";

const SAMPLE_JSON = JSON.stringify({
  relatedObservationId: "GRP-20261201-2030",
  recordType: "SELF_REFLECTION_SUPPLEMENT",
  assessmentDate: "2026-12-06",
  assessmentStage: "POST_HOC",
  dataSource: "USER_SELF_REPORT",
  independentlyVerified: false,
  researchDirection: "D11",
  window: {
    number: 1,
    startDate: "2026-12-01",
    endDate: "2027-01-12",
    status: "IN_PROGRESS",
    modified: false,
  },
  criteria: [
    { questionOrder: 1, content: "清楚知道自己對對方的感情。", result: "能做到" },
    { questionOrder: 2, content: "清楚知道自己願意接受的關係界線。", result: "能做到" },
  ],
  summary: { total: 2, achieved: 2, partiallyAchieved: 0, notAchieved: 0, uncertain: 0 },
  originalAC: { "AC-F": 2, "AC-P": 3, "AC-N": 0, "AC-U": 0, "AC-X": 0, fullCoverageRate: 0.4, modified: false },
  relatedObservations: ["GRP-20261201-2144", "GRP-20261201-2110"],
  provisionalInterpretation: "情感保留與關係自主並存",
  limitations: ["本人自我陳述，尚未獨立驗證"],
  handlingRecommendation: "保留基準紀錄，不修改原始 AC 與時間窗口。",
});

describe("selfReflectionStorage", () => {
  beforeEach(() => {
    resetLocalSelfReflectionsForTests();
  });

  it("validates, commits, deduplicates idempotently, and blocks mismatched observation IDs", () => {
    // Mismatched observation ID is blocked
    const mismatch = previewSelfReflectionJsonImport(SAMPLE_JSON, ["GRP-20261206-0731"]);
    expect(mismatch.valid).toBe(false);
    expect(mismatch.errors.some((e) => e.includes("不符"))).toBe(true);

    // Matching observation ID succeeds
    const validPreview = previewSelfReflectionJsonImport(SAMPLE_JSON, ["GRP-20261201-2030"]);
    expect(validPreview.valid).toBe(true);
    expect(validPreview.newCount).toBe(1);
    expect(commitSelfReflectionJsonImport(validPreview)).toEqual({ added: 1, duplicateSkipped: 0 });

    const stored = listSelfReflectionsForObservation("GRP-20261201-2030");
    expect(stored).toHaveLength(1);
    expect(stored[0].researchDirection).toBe("D11");
    expect(stored[0].criteria).toHaveLength(2);
    expect(stored[0].relatedObservations).toEqual(["GRP-20261201-2144", "GRP-20261201-2110"]);

    // Re-importing the exact same JSON is idempotent
    const dupPreview = previewSelfReflectionJsonImport(SAMPLE_JSON, ["GRP-20261201-2030"]);
    expect(dupPreview.valid).toBe(true);
    expect(dupPreview.newCount).toBe(0);
    expect(dupPreview.duplicateCount).toBe(1);

    // Deletion removes cleanly
    deleteSelfReflectionSupplement(stored[0].supplementId);
    expect(listSelfReflectionSupplements()).toHaveLength(0);
  });

  it("supports REALITY_VERIFICATION_SUPPLEMENT with evidenceType, scenarioAssessment, additionalScenario, and realityConclusion", () => {
    const realityJson = JSON.stringify({
      relatedObservationId: "GRP-20261206-2048",
      recordType: "REALITY_VERIFICATION_SUPPLEMENT",
      assessmentDate: "2026-12-06",
      assessmentStage: "POST_HOC",
      dataSource: "USER_BEHAVIORAL_SELF_REPORT",
      independentlyVerified: false,
      primaryResearchDirection: "D10",
      secondaryResearchDirections: ["D03", "D04", "D05", "D06"],
      criteria: [
        { questionOrder: 1, content: "直接表達反對。", result: "有", evidenceType: "DIRECT_PERSONAL_EXPERIENCE" },
        { questionOrder: 2, content: "具體阻止行為。", result: "不清楚", evidenceType: "UNKNOWN" },
      ],
      summary: { total: 2, reportedPresent: 1, reportedAbsent: 0, unknown: 1 },
      scenarioAssessment: [
        { scenarioId: "A", scenarioName: "外部實質阻力", realityStatus: "PARTIALLY_SUPPORTED", symbolicDiscrimination: "DIS-U" },
      ],
      additionalScenario: {
        scenarioId: "E",
        registrationSource: "POST_HOC",
        scenarioName: "多重因素並存",
        status: "EXPLORATORY",
        causalityEstablished: false,
      },
      originalAC: { "AC-F": 1, "AC-P": 3, "AC-N": 1, "AC-U": 0, "AC-X": 0, fullCoverageRate: 0.2, modified: false },
      realityConclusion: "家庭反對具影響但非所有情境均完全限制。",
      limitations: ["尚未獨立驗證"],
      handlingRecommendation: "優先補充歷史時間軸。",
    });

    const preview = previewSelfReflectionJsonImport(realityJson, ["GRP-20261206-2048"]);
    expect(preview.valid).toBe(true);
    expect(preview.newCount).toBe(1);
    expect(commitSelfReflectionJsonImport(preview)).toEqual({ added: 1, duplicateSkipped: 0 });

    const stored = listSelfReflectionsForObservation("GRP-20261206-2048");
    expect(stored).toHaveLength(1);
    expect(stored[0].recordType).toBe("REALITY_VERIFICATION_SUPPLEMENT");
    expect(stored[0].primaryResearchDirection).toBe("D10");
    expect(stored[0].secondaryResearchDirections).toEqual(["D03", "D04", "D05", "D06"]);
    expect(stored[0].criteria[0].evidenceType).toBe("DIRECT_PERSONAL_EXPERIENCE");
    expect(stored[0].scenarioAssessment).toHaveLength(1);
    expect(stored[0].additionalScenario?.scenarioId).toBe("E");
    expect(stored[0].realityConclusion).toContain("家庭反對");
  });

  it("supports REALITY_VERIFICATION_SUPPLEMENT_ADDENDUM in append-only mode without overwriting original records", () => {
    const addendumJson = JSON.stringify({
      relatedObservationId: "GRP-20261206-2113",
      recordType: "REALITY_VERIFICATION_SUPPLEMENT_ADDENDUM",
      assessmentDate: "2026-12-06",
      assessmentStage: "POST_HOC",
      dataSource: "USER_HISTORICAL_BEHAVIORAL_SELF_REPORT",
      independentlyVerified: false,
      criterionOrder: 4,
      criterionContent: "對方曾主動提出不同於過去的溝通或相處方式。",
      originalResult: "未填寫",
      supplementedResult: "只有道歉或口頭承諾",
      additionalDetails: null,
      preserveOriginalRecord: true,
      updatedSummary: { total: 6, explicitRecord: 0, unstable: 3, contrary: 0, verbalCommitmentOnly: 1, insufficientData: 2, unanswered: 0 },
      originalAC: { "AC-F": 2, "AC-P": 3, "AC-N": 0, "AC-U": 0, "AC-X": 0, fullCoverageRate: 0.4, modified: false },
      exploratoryFinding: {
        name: "責任表達與具體修復方案之間的落差",
        status: "EXPLORATORY",
        registrationSource: "POST_HOC",
        description: "改善表達主要停留於道歉或口頭承諾。",
        causalityEstablished: false,
        isFixedNConstruct: false,
      },
      alternativeExplanations: ["缺乏具體修復方法", "不願承擔持續改善成本"],
      currentPsychologicalState: "UNVERIFIED",
      currentRepairIntention: "UNVERIFIED",
      behavioralTransformation: "UNVERIFIED",
      limitations: ["未補充具體對話或事件紀錄"],
      handlingRecommendation: "保留競爭解釋。",
    });

    const preview = previewSelfReflectionJsonImport(addendumJson, ["GRP-20261206-2113"]);
    expect(preview.valid).toBe(true);
    expect(preview.newCount).toBe(1);
    expect(commitSelfReflectionJsonImport(preview)).toEqual({ added: 1, duplicateSkipped: 0 });

    const stored = listSelfReflectionsForObservation("GRP-20261206-2113");
    expect(stored).toHaveLength(1);
    expect(stored[0].recordType).toBe("REALITY_VERIFICATION_SUPPLEMENT_ADDENDUM");
    expect(stored[0].criterionOrder).toBe(4);
    expect(stored[0].originalResult).toBe("未填寫");
    expect(stored[0].supplementedResult).toBe("只有道歉或口頭承諾");
    expect(stored[0].exploratoryFinding?.name).toBe("責任表達與具體修復方案之間的落差");
    expect(stored[0].alternativeExplanations).toHaveLength(2);
    expect(stored[0].updatedSummary?.verbalCommitmentOnly).toBe(1);
  });
});
