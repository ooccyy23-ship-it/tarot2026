import { describe, expect, it } from "vitest";
import { RNG_AUDIT_VERSION, type RngAuditSummary } from "../../draw/storage/rngAuditStorage";
import type { ParsedTarotRecord, TarotRecordGroupSummary } from "../types/tarotRecord";
import {
  createTarotBackupPayload,
  serializeTarotBackupJson,
  tarotBackupFilename,
} from "./tarotRecordBackup";

const emptyRng: RngAuditSummary = {
  rngVersion: RNG_AUDIT_VERSION,
  updatedAt: "",
  total: 0,
  upright: 0,
  reversed: 0,
  uprightRate: 0,
  reversedRate: 0,
  byPosition: [1, 2, 3, 4, 5].map((position) => ({ position, total: 0, upright: 0, reversed: 0 })),
  recentEntryCount: 0,
};

const groups: TarotRecordGroupSummary[] = [
  {
    groupId: "GRP-20261128-1000",
    groupTitle: "題組測試",
    observationDate: "2026-11-28",
    observationTime: "10:00",
    observationDateTime: "2026-11-28T10:00:00",
    recordCount: 5,
    importSource: "manual_text",
    recordType: "questioned",
    createdAt: "2026-11-28T10:01:00.000Z",
  },
  {
    groupId: "OBS-20261129-0339",
    groupTitle: "",
    observationDate: "2026-11-29",
    observationTime: "03:39",
    observationDateTime: "2026-11-29T03:39:00",
    recordCount: 5,
    importSource: "draw_result",
    recordType: "open_observation",
    observationCode: "OBS-20261129-0339",
    createdAt: "2026-11-29T03:40:00.000Z",
  },
];

const records: ParsedTarotRecord[] = [
  {
    id: "GRP-20261128-1000-01",
    groupId: "GRP-20261128-1000",
    observationDate: "2026-11-28",
    observationTime: "10:00",
    observationDateTime: "2026-11-28T10:00:00",
    groupTitle: "題組測試",
    questionOrder: 1,
    questionText: "測試問題",
    importSource: "manual_text",
    cardName: "愚者",
    normalizedCardName: "愚者",
    arcanaType: "major",
    suit: "major",
    rank: "愚者",
    orientation: "upright",
    orientationLabel: "正位",
    createdAt: "2026-11-28T10:01:00.000Z",
  },
];

describe("tarotRecordBackup", () => {
  it("builds a complete JSON backup payload with summary, groups, records, and rngAudit", () => {
    const payload = createTarotBackupPayload({
      groups,
      records,
      localRngAudit: emptyRng,
      exportedAt: new Date("2026-11-29T14:00:00.000Z"),
    });

    expect(payload.schemaVersion).toBe(1);
    expect(payload.app).toBe("tarot2026");
    expect(payload.summary).toEqual({
      groupCount: 2,
      recordCount: 1,
      questionedGroupCount: 1,
      openObservationGroupCount: 1,
      timeAnalysisCount: 0,
      dateFrom: "2026-11-28",
      dateTo: "2026-11-28",
    });
    expect(payload.timeAnalyses).toEqual([]);
    expect(payload.groups[0].groupId).toBe("OBS-20261129-0339");

    const parsed = JSON.parse(serializeTarotBackupJson(payload));
    expect(parsed.records).toHaveLength(1);
    expect(parsed.rngAudit.local.rngVersion).toBe(RNG_AUDIT_VERSION);
  });

  it("formats a stable date-based JSON backup filename", () => {
    expect(tarotBackupFilename(new Date(2026, 10, 29))).toBe("tarot-backup-20261129.json");
  });
});
