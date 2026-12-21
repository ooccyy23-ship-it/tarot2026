import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Auth } from "firebase/auth";
import type { ParsedTarotGroup, ParsedTarotRecord } from "../types/tarotRecord";
import type { TarotRecordRepository } from "./tarotRecordRepository";
import {
  RECORDS_SYNC_COOLDOWN_MS,
  TarotRecordService,
} from "./tarotRecordService";

vi.mock("../../auth/authAccess", () => ({
  getAllowedUid: () => "test-uid",
  isAllowedUid: (uid: string) => uid === "test-uid",
}));

function makeRecord(id: string, groupId: string, updatedAt: string): ParsedTarotRecord {
  return {
    id,
    groupId,
    groupTitle: "測試題組",
    recordType: "questioned",
    observationDate: "2026-12-20",
    observationTime: "14:00",
    observationDateTime: "2026-12-20T14:00:00",
    questionOrder: 1,
    position: 1,
    questionText: "測試題目",
    cardName: "太陽",
    normalizedCardName: "太陽",
    arcanaType: "major",
    suit: "major",
    rank: "19",
    orientation: "upright",
    orientationLabel: "正位",
    note: "",
    importSource: "manual_text",
    createdAt: updatedAt,
    updatedAt,
  };
}

function makeAuth(uid = "test-uid"): Auth {
  return { currentUser: { uid } } as unknown as Auth;
}

describe("OPT-01 TarotRecordService read-quota optimization", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("skips all server reads when cache is warm and within 15-min cooldown", async () => {
    const r1 = makeRecord("G1-01", "G1", "2026-12-20T14:00:00.000Z");
    window.localStorage.setItem(
      "tarot2026_records_sync_meta_v1_test-uid",
      JSON.stringify({
        lastSyncedAtMs: Date.now() - 60_000,
        maxUpdatedAtIso: r1.updatedAt,
        lastFullReconcileAtMs: Date.now() - 60_000,
      }),
    );

    const repo = {
      listRecordsFromCache: vi.fn().mockResolvedValue([r1]),
      listRecords: vi.fn().mockResolvedValue([r1]),
      countRecordsOnServer: vi.fn().mockResolvedValue(1),
      listRecordsUpdatedSince: vi.fn().mockResolvedValue([]),
    } as unknown as TarotRecordRepository;

    const service = new TarotRecordService(makeAuth(), repo);
    const result = await service.listRecords();
    await new Promise((r) => setTimeout(r, 10));

    expect(result).toHaveLength(1);
    expect(repo.listRecordsFromCache).toHaveBeenCalledTimes(1);
    expect(repo.listRecords).not.toHaveBeenCalled();
    expect(repo.countRecordsOnServer).not.toHaveBeenCalled();
    expect(repo.listRecordsUpdatedSince).not.toHaveBeenCalled();
  });

  it("runs incremental sync (count + updatedSince) after cooldown when serverCount matches", async () => {
    const r1 = makeRecord("G1-01", "G1", "2026-12-20T14:00:00.000Z");
    const r2 = makeRecord("G2-01", "G2", "2026-12-20T15:00:00.000Z");
    window.localStorage.setItem(
      "tarot2026_records_sync_meta_v1_test-uid",
      JSON.stringify({
        lastSyncedAtMs: Date.now() - RECORDS_SYNC_COOLDOWN_MS - 5_000,
        maxUpdatedAtIso: r1.updatedAt,
        lastFullReconcileAtMs: Date.now() - 3_600_000,
      }),
    );

    const repo = {
      listRecordsFromCache: vi.fn().mockResolvedValue([r1]),
      listRecords: vi.fn().mockResolvedValue([r2, r1]),
      countRecordsOnServer: vi.fn().mockResolvedValue(2),
      listRecordsUpdatedSince: vi.fn().mockResolvedValue([r2]),
    } as unknown as TarotRecordRepository;

    const listener = vi.fn();
    const service = new TarotRecordService(makeAuth(), repo);
    service.subscribeRecordsChange(listener);

    const initial = await service.listRecords();
    await new Promise((r) => setTimeout(r, 20));

    expect(initial).toHaveLength(1);
    expect(repo.countRecordsOnServer).toHaveBeenCalledTimes(1);
    expect(repo.listRecordsUpdatedSince).toHaveBeenCalledTimes(1);
    expect(repo.listRecords).not.toHaveBeenCalled();
    expect(listener).toHaveBeenCalledWith(expect.arrayContaining([r1, r2]));
  });

  it("falls back to full listRecords when serverCount mismatches (cross-device delete)", async () => {
    const r1 = makeRecord("G1-01", "G1", "2026-12-20T14:00:00.000Z");
    const r2 = makeRecord("G2-01", "G2", "2026-12-20T15:00:00.000Z");
    window.localStorage.setItem(
      "tarot2026_records_sync_meta_v1_test-uid",
      JSON.stringify({
        lastSyncedAtMs: Date.now() - RECORDS_SYNC_COOLDOWN_MS - 5_000,
        maxUpdatedAtIso: r2.updatedAt,
        lastFullReconcileAtMs: Date.now() - 3_600_000,
      }),
    );

    const repo = {
      listRecordsFromCache: vi.fn().mockResolvedValue([r2, r1]),
      listRecords: vi.fn().mockResolvedValue([r1]),
      countRecordsOnServer: vi.fn().mockResolvedValue(1),
      listRecordsUpdatedSince: vi.fn().mockResolvedValue([]),
    } as unknown as TarotRecordRepository;

    const listener = vi.fn();
    const service = new TarotRecordService(makeAuth(), repo);
    service.subscribeRecordsChange(listener);

    await service.listRecords();
    await new Promise((r) => setTimeout(r, 20));

    expect(repo.countRecordsOnServer).toHaveBeenCalledTimes(1);
    expect(repo.listRecords).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith([r1]);
  });

  it("merges saveGroup directly into cachedRecords without invalidating or re-reading full collection", async () => {
    const r1 = makeRecord("G1-01", "G1", "2026-12-20T14:00:00.000Z");
    const rNew = makeRecord("G2-01", "G2", "2026-12-20T15:30:00.000Z");
    const savedGroup: ParsedTarotGroup = {
      groupId: "G2",
      groupTitle: "新題組",
      recordType: "questioned",
      observationDate: "2026-12-20",
      observationTime: "15:30",
      observationDateTime: "2026-12-20T15:30:00",
      note: "",
      importSource: "manual_text",
      records: [rNew],
    } as ParsedTarotGroup;

    window.localStorage.setItem(
      "tarot2026_records_sync_meta_v1_test-uid",
      JSON.stringify({
        lastSyncedAtMs: Date.now() - 10_000,
        maxUpdatedAtIso: r1.updatedAt,
        lastFullReconcileAtMs: Date.now() - 10_000,
      }),
    );

    const repo = {
      listRecordsFromCache: vi.fn().mockResolvedValue([r1]),
      listRecords: vi.fn().mockResolvedValue([rNew, r1]),
      saveGroup: vi.fn().mockResolvedValue(savedGroup),
    } as unknown as TarotRecordRepository;

    const listener = vi.fn();
    const service = new TarotRecordService(makeAuth(), repo);
    service.subscribeRecordsChange(listener);

    await service.listRecords();
    await service.saveGroup(savedGroup);
    const afterSave = await service.listRecords();

    expect(afterSave).toHaveLength(2);
    expect(repo.listRecords).not.toHaveBeenCalled();
    expect(listener).toHaveBeenCalledWith(expect.arrayContaining([r1, rNew]));
  });
});
