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
});
