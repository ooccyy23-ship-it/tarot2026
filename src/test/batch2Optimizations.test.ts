import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  appendAnswerCoverageAssessment,
  hydrateAnswerCoverageStore,
  isAnswerCoverageIdbActive,
  listAnswerCoverageAssessments,
  resetLocalAnswerCoverageForTests,
} from "../features/answerCoverage/storage/answerCoverageStorage";
import * as idbMod from "../features/answerCoverage/storage/answerCoverageIndexedDb";
import type { AnswerCoverageAssessment } from "../features/answerCoverage/types/answerCoverage";

describe("Batch 2 Optimizations (SYS-06 IndexedDB migration & fallback)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetLocalAnswerCoverageForTests();
    vi.restoreAllMocks();
  });

  it("SYS-06: gracefully falls back to localStorage when IndexedDB is unavailable", async () => {
    vi.spyOn(idbMod, "isIndexedDbAvailable").mockReturnValue(false);

    appendAnswerCoverageAssessment({
      observationId: "GRP-20261224-0300",
      recordId: "GRP-20261224-0300-01",
      groupId: "GRP-20261224-0300",
      questionOrder: 1,
      drawFormulaSnapshot: "plan_b",
      functionalRole: "STATE",
      coverageCode: "AC-F",
      answeredContent: "已回答",
      unansweredContent: "",
      limitationReasonCodes: [],
      rationale: "降級測試",
      evaluator: "chatgpt",
    });

    const hydrated = await hydrateAnswerCoverageStore();
    expect(isAnswerCoverageIdbActive()).toBe(false);
    expect(hydrated).toHaveLength(1);
    expect(listAnswerCoverageAssessments()).toHaveLength(1);
  });

  it("SYS-06: migrates existing localStorage AC records into IndexedDB with lossless union merge", async () => {
    vi.spyOn(idbMod, "isIndexedDbAvailable").mockReturnValue(true);

    const localOutcome = appendAnswerCoverageAssessment({
      observationId: "GRP-20261224-0310",
      recordId: "GRP-20261224-0310-01",
      groupId: "GRP-20261224-0310",
      questionOrder: 1,
      drawFormulaSnapshot: "plan_b",
      functionalRole: "ACTION",
      coverageCode: "AC-P",
      answeredContent: "部分回答",
      unansweredContent: "待驗證",
      limitationReasonCodes: ["AR04"],
      rationale: "遷移測試",
      evaluator: "gemini",
    });

    const idbOnlyRecord: AnswerCoverageAssessment = {
      ...localOutcome.assessment,
      assessmentId: "aca_idb_only_01",
      recordId: "GRP-20261224-0310-02",
      questionOrder: 2,
      createdAt: "2026-12-24T03:11:00.000Z",
    };

    const readSpy = vi.spyOn(idbMod, "readAllAssessmentsFromIdb").mockResolvedValue([idbOnlyRecord]);
    const replaceSpy = vi.spyOn(idbMod, "replaceAllAssessmentsInIdb").mockResolvedValue(true);

    const hydrated = await hydrateAnswerCoverageStore();
    expect(readSpy).toHaveBeenCalledTimes(1);
    expect(replaceSpy).toHaveBeenCalledTimes(1);
    expect(isAnswerCoverageIdbActive()).toBe(true);
    expect(hydrated).toHaveLength(2);
    expect(listAnswerCoverageAssessments().map((x) => x.assessmentId)).toContain("aca_idb_only_01");
    expect(window.localStorage.getItem("tarot2026:ac-idb-migrated:v1")).toBe("1");
  });
});
