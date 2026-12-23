import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Auth } from "firebase/auth";
import {
  AC_PENDING_QUEUE_CHANGED_EVENT,
  appendAnswerCoverageAssessment,
  enqueuePendingAnswerCoverage,
  invalidateAnswerCoverageMemoryCache,
  listAnswerCoverageAssessments,
  listPendingAnswerCoverageQueue,
  removePendingAnswerCoverageById,
  resetLocalAnswerCoverageForTests,
  STORAGE_QUOTA_WARNING_EVENT,
} from "../features/answerCoverage/storage/answerCoverageStorage";
import { getAllowedUid } from "../features/auth/authAccess";
import { TarotRecordService } from "../features/records/storage/tarotRecordService";
import type { TarotRecordRepository } from "../features/records/storage/tarotRecordRepository";
import { listCachedTimeAnalysisGroupIds } from "../features/timeAnalysis/storage/timeAnalysisService";

const ALLOWED_UID = getAllowedUid() || "test-uid";

function makeAuth(uid = ALLOWED_UID): Auth {
  return { currentUser: { uid } } as unknown as Auth;
}

describe("Batch 1 System Optimizations (SYS-00 ~ SYS-03)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetLocalAnswerCoverageForTests();
    vi.restoreAllMocks();
  });

  it("SYS-00: listCachedTimeAnalysisGroupIds reads groupIds from time-analyses local cache", () => {
    window.localStorage.setItem(
      "tarot2026:time-analyses-cache:v1",
      JSON.stringify([
        { groupId: "GRP-20261221-1000", title: "T1" },
        { groupId: "GRP-20261222-1200", title: "T2" },
      ]),
    );
    expect(listCachedTimeAnalysisGroupIds()).toEqual(["GRP-20261221-1000", "GRP-20261222-1200"]);
  });

  it("SYS-01: AC memory cache avoids repeated JSON.parse on identical raw storage and invalidates on external change", () => {
    appendAnswerCoverageAssessment({
      observationId: "GRP-20261223-0900",
      recordId: "GRP-20261223-0900-01",
      groupId: "GRP-20261223-0900",
      questionOrder: 1,
      drawFormulaSnapshot: "plan_b",
      functionalRole: "STATE",
      coverageCode: "AC-F",
      answeredContent: "狀態構念已完整回答",
      unansweredContent: "",
      limitationReasonCodes: [],
      rationale: "完整涵蓋題意",
      evaluator: "chatgpt",
    });

    const parseSpy = vi.spyOn(JSON, "parse");
    const first = listAnswerCoverageAssessments();
    const second = listAnswerCoverageAssessments();
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    // Memory cache hit: zero JSON.parse calls after writeRawList populated cache
    expect(parseSpy).toHaveBeenCalledTimes(0);

    // External localStorage mutation invalidates automatically by raw string mismatch
    invalidateAnswerCoverageMemoryCache();
    const third = listAnswerCoverageAssessments();
    expect(third).toHaveLength(1);
    expect(parseSpy).toHaveBeenCalledTimes(1);
  });

  it("SYS-01: QuotaExceededError during AC write dispatches STORAGE_QUOTA_WARNING_EVENT instead of throwing", () => {
    const quotaEvents: Event[] = [];
    const listener = (e: Event) => quotaEvents.push(e);
    window.addEventListener(STORAGE_QUOTA_WARNING_EVENT, listener);

    const quotaErr = Object.assign(new Error("Quota exceeded"), { name: "QuotaExceededError" });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw quotaErr;
    });

    expect(() =>
      appendAnswerCoverageAssessment({
        observationId: "GRP-20261223-0905",
        recordId: "GRP-20261223-0905-01",
        groupId: "GRP-20261223-0905",
        questionOrder: 1,
        drawFormulaSnapshot: "plan_b",
        functionalRole: "STATE",
        coverageCode: "AC-F",
        answeredContent: "狀態構念已回答",
        unansweredContent: "",
        limitationReasonCodes: [],
        rationale: "測試配額保護",
        evaluator: "chatgpt",
      }),
    ).not.toThrow();

    window.removeEventListener(STORAGE_QUOTA_WARNING_EVENT, listener);
    expect(quotaEvents.length).toBeGreaterThanOrEqual(1);
  });

  it("SYS-02: enqueue & remove pending AC entries emit AC_PENDING_QUEUE_CHANGED_EVENT", () => {
    let eventCount = 0;
    const listener = () => { eventCount += 1; };
    window.addEventListener(AC_PENDING_QUEUE_CHANGED_EVENT, listener);

    const outcome = appendAnswerCoverageAssessment({
      observationId: "GRP-20261223-0910",
      recordId: "GRP-20261223-0910-01",
      groupId: "GRP-20261223-0910",
      questionOrder: 1,
      drawFormulaSnapshot: "plan_b",
      functionalRole: "ACTION",
      coverageCode: "AC-P",
      answeredContent: "行動方向已部分回答",
      unansweredContent: "具體對象未確定",
      limitationReasonCodes: ["AR04"],
      rationale: "離線測試",
      evaluator: "gemini",
    });

    enqueuePendingAnswerCoverage(outcome.assessment, "離線暫存");
    expect(listPendingAnswerCoverageQueue()).toHaveLength(1);
    expect(eventCount).toBe(1);

    removePendingAnswerCoverageById(outcome.assessment.assessmentId);
    expect(listPendingAnswerCoverageQueue()).toHaveLength(0);
    expect(eventCount).toBe(2);

    window.removeEventListener(AC_PENDING_QUEUE_CHANGED_EVENT, listener);
  });

  it("SYS-03: TarotRecordService.listGroups caches within cooldown and exposes getLastRecordsSyncAtMs", async () => {
    const listGroupsMock = vi.fn().mockResolvedValue([
      { groupId: "GRP-20261223-0900", groupTitle: "測試題組", recordCount: 5 },
    ]);
    const listRecordsMock = vi.fn().mockResolvedValue([]);
    const repo = {
      listGroups: listGroupsMock,
      listRecords: listRecordsMock,
    } as unknown as TarotRecordRepository;

    const service = new TarotRecordService(makeAuth(), repo);
    expect(service.getLastRecordsSyncAtMs()).toBeNull();

    const g1 = await service.listGroups();
    const g2 = await service.listGroups();
    expect(g1).toHaveLength(1);
    expect(g2).toHaveLength(1);
    expect(listGroupsMock).toHaveBeenCalledTimes(1);

    await service.listGroups({ forceRefresh: true });
    expect(listGroupsMock).toHaveBeenCalledTimes(2);

    await service.listRecords({ forceRefresh: true });
    expect(service.getLastRecordsSyncAtMs()).not.toBeNull();
  });
});
