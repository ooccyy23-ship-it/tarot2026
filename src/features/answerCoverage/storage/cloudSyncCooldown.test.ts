import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AnswerCoverageAssessment } from "../types/answerCoverage";

const getDocsMock = vi.fn();
const queryMock = vi.fn((...args: unknown[]) => ({ __query: args }));
const whereMock = vi.fn((...args: unknown[]) => ({ __where: args }));
const collectionMock = vi.fn((...args: unknown[]) => ({ __col: args }));

vi.mock("firebase/firestore", () => ({
  collection: (...args: unknown[]) => collectionMock(...args),
  doc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: (...args: unknown[]) => getDocsMock(...args),
  query: (...args: unknown[]) => queryMock(...args),
  runTransaction: vi.fn(),
  setDoc: vi.fn(),
  where: (...args: unknown[]) => whereMock(...args),
}));

vi.mock("../../auth/authAccess", () => ({
  getAllowedUid: () => "uid-opt",
  isAllowedUid: (uid: string) => uid === "uid-opt",
}));

vi.mock("../../../lib/firebase", () => ({
  getFirebaseAuth: () => ({ currentUser: { uid: "uid-opt" } }),
}));

vi.mock("../../../lib/firestore", () => ({
  getFirestoreDatabase: () => ({ __db: true }),
}));

import {
  AC_SYNC_COOLDOWN_MS,
  syncAnswerCoverageWithCloud,
} from "./answerCoverageCloudSync";
import { replaceLocalAnswerCoverageFromCloudMerge } from "./answerCoverageStorage";
import {
  SELF_REFLECTION_SYNC_COOLDOWN_MS,
  syncSelfReflectionsWithCloud,
} from "../../selfReflection/storage/selfReflectionCloudSync";

function makeAc(id: string, createdAt: string): AnswerCoverageAssessment {
  return {
    schemaVersion: 1,
    assessmentId: id,
    recordId: "GRP-1-01",
    groupId: "GRP-1",
    archiveSetId: null,
    evaluator: "chatgpt",
    evaluatorModelLabel: "GPT-6.2",
    ruleVersion: "AC-0.1-draft",
    assessmentStage: "STANDARD_NEW_OBSERVATION",
    assessmentDate: "2026-12-20",
    reviewStatus: "INITIAL",
    isInitialAssessment: true,
    revisionNumber: 1,
    supersedesAssessmentId: null,
    functionalRole: "STATE",
    coverageCode: "AC-F",
    limitationReasonCodes: [],
    answeredContent: "已涵蓋",
    unansweredContent: "",
    rationale: "完整",
    verificationContent: "紀錄",
    handlingRecommendation: "維持",
    contentFingerprint: `fp-${id}`,
    createdAt,
    updatedAt: createdAt,
  } as unknown as AnswerCoverageAssessment;
}

describe("OPT-02 & OPT-03 cloud sync localStorage cooldown & incremental fetch", () => {
  beforeEach(() => {
    window.localStorage.clear();
    getDocsMock.mockReset();
    queryMock.mockClear();
    whereMock.mockClear();
  });

  it("OPT-02: skips AC cloud read when within 30-min localStorage cooldown and bypasses with force=true", async () => {
    const a1 = makeAc("ac-1", "2026-12-20T10:00:00.000Z");
    replaceLocalAnswerCoverageFromCloudMerge([a1]);
    window.localStorage.setItem(
      "tarot2026_ac_cloud_sync_meta_v2_uid-opt",
      JSON.stringify({ lastSyncedAtMs: Date.now() - 60_000, maxCreatedAtIso: a1.createdAt }),
    );

    const skipped = await syncAnswerCoverageWithCloud();
    expect(skipped).toEqual({ status: "synced", pulled: 0, pushed: 0, total: 1 });
    expect(getDocsMock).not.toHaveBeenCalled();

    getDocsMock.mockResolvedValueOnce({
      forEach: (cb: (d: { data: () => unknown }) => void) => cb({ data: () => a1 }),
    });
    const forced = await syncAnswerCoverageWithCloud(undefined, { force: true });
    expect(forced.status).toBe("synced");
    expect(getDocsMock).toHaveBeenCalledTimes(1);
  });

  it("OPT-02: uses incremental createdAt query after 30-min cooldown and merges new AC", async () => {
    const a1 = makeAc("ac-1", "2026-12-20T10:00:00.000Z");
    const a2 = makeAc("ac-2", "2026-12-20T12:00:00.000Z");
    replaceLocalAnswerCoverageFromCloudMerge([a1]);
    window.localStorage.setItem(
      "tarot2026_ac_cloud_sync_meta_v2_uid-opt",
      JSON.stringify({
        lastSyncedAtMs: Date.now() - AC_SYNC_COOLDOWN_MS - 10_000,
        maxCreatedAtIso: a1.createdAt,
      }),
    );

    getDocsMock.mockResolvedValueOnce({
      forEach: (cb: (d: { data: () => unknown }) => void) => cb({ data: () => a2 }),
    });

    const res = await syncAnswerCoverageWithCloud();
    expect(whereMock).toHaveBeenCalledWith("createdAt", ">", expect.any(String));
    expect(res).toEqual({ status: "synced", pulled: 1, pushed: 0, total: 2 });
  });

  it("OPT-03: skips selfReflection cloud read within 30-min cooldown and reads when forced or expired", async () => {
    window.localStorage.setItem(
      "tarot2026_self_reflection_synced_at_v1_uid-opt",
      String(Date.now() - 60_000),
    );
    const skipped = await syncSelfReflectionsWithCloud();
    expect(skipped.status).toBe("synced");
    expect(getDocsMock).not.toHaveBeenCalled();

    getDocsMock.mockResolvedValueOnce({ forEach: () => {} });
    const forced = await syncSelfReflectionsWithCloud(undefined, { force: true });
    expect(forced.status).toBe("synced");
    expect(getDocsMock).toHaveBeenCalledTimes(1);

    // Expired cooldown triggers cloud read
    window.localStorage.setItem(
      "tarot2026_self_reflection_synced_at_v1_uid-opt",
      String(Date.now() - SELF_REFLECTION_SYNC_COOLDOWN_MS - 5_000),
    );
    getDocsMock.mockResolvedValueOnce({ forEach: () => {} });
    const expired = await syncSelfReflectionsWithCloud();
    expect(expired.status).toBe("synced");
    expect(getDocsMock).toHaveBeenCalledTimes(2);
  });
});
