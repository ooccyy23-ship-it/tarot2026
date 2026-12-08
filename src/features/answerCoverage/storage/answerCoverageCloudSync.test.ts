import { describe, expect, it } from "vitest";
import type { AnswerCoverageAssessment } from "../types/answerCoverage";
import { mergeAnswerCoverageAssessments } from "./answerCoverageCloudSync";

function makeAssessment(overrides: Partial<AnswerCoverageAssessment> = {}): AnswerCoverageAssessment {
  return {
    assessmentId: "ac_001",
    schemaVersion: 1,
    observationId: "GRP-20261208-2048",
    recordId: "REC-01",
    groupId: "GRP-20261208-2048",
    questionOrder: 1,
    archiveSetId: null,
    functionalRole: "STATE",
    postHocFunctionalRole: null,
    primaryResearchDirection: "D04",
    secondaryResearchDirections: [],
    researchDirectionCodingSource: "PRE_REGISTERED",
    coverageCode: "AC-F",
    answeredContent: "完整",
    unansweredContent: "",
    limitationReasonCodes: [],
    rationale: "測試",
    verificationContent: "",
    handlingRecommendation: "",
    reviewStatus: "INITIAL",
    originalRegistrationQualification: "PRE_REGISTERED",
    assessmentStage: "STANDARD_NEW_OBSERVATION",
    evaluator: "chatgpt",
    ruleVersion: "AC-0.1-draft",
    revisionNumber: 1,
    isInitialAssessment: true,
    supersedesAssessmentId: null,
    contentFingerprint: "fp_aaa",
    assessedAt: "2026-12-08T12:00:00.000Z",
    createdAt: "2026-12-08T12:00:00.000Z",
    ...overrides,
  };
}

describe("mergeAnswerCoverageAssessments", () => {
  it("merges cloud and local Append-Only records idempotently and identifies local-only backfill items", () => {
    const cloudOnly = makeAssessment({ assessmentId: "ac_cloud_1", recordId: "REC-01", contentFingerprint: "fp_1" });
    const sharedCloud = makeAssessment({ assessmentId: "ac_cloud_2", recordId: "REC-02", contentFingerprint: "fp_2" });
    // Same slot + same contentFingerprint imported on another computer with a different local ID must NOT duplicate
    const sharedLocalDup = makeAssessment({ assessmentId: "ac_local_dup", recordId: "REC-02", contentFingerprint: "fp_2" });
    const localOnly = makeAssessment({ assessmentId: "ac_local_3", recordId: "REC-03", contentFingerprint: "fp_3" });

    const { merged, localOnlyToPush, addedFromCloud } = mergeAnswerCoverageAssessments(
      [sharedLocalDup, localOnly],
      [cloudOnly, sharedCloud],
    );

    expect(merged).toHaveLength(3);
    expect(merged.map((m) => m.assessmentId)).toEqual(["ac_cloud_1", "ac_cloud_2", "ac_local_3"]);
    expect(localOnlyToPush.map((m) => m.assessmentId)).toEqual(["ac_local_3"]);
    expect(addedFromCloud).toBe(1);
  });
});
