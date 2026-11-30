import { describe, expect, it } from "vitest";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import { createDefaultArchiveSettings, type ArchiveSettings } from "../types/archive";
import { buildArchiveEraOptions, filterFirestoreRecordsByEra, resolveEraRecords } from "./eraFilter";

function makeRecord(id: string, groupId: string, observationDate: string, archiveSetId?: string): ParsedTarotRecord {
  return {
    id,
    groupId,
    observationDate,
    observationTime: "12:00",
    observationDateTime: `${observationDate}T12:00:00`,
    groupTitle: "測試題組",
    questionOrder: 1,
    position: 1,
    questionText: "測試題目",
    recordType: "questioned",
    cardName: "星星",
    normalizedCardName: "星星",
    arcanaType: "major",
    suit: "major",
    rank: "星星",
    orientation: "upright",
    orientationLabel: "正位",
    archiveSetId,
    createdAt: `${observationDate}T12:00:00Z`,
  };
}

describe("eraFilter", () => {
  const firestoreRecords = [
    makeRecord("r1", "g1", "2026-07-24"),
    makeRecord("r2", "g2", "2026-11-30"),
    makeRecord("r3", "g3", "2026-12-01"),
    makeRecord("r4", "g4", "2026-12-05"),
  ];

  const importedRecords = [makeRecord("a1", "ag1", "2026-02-18", "arc-p1")];

  const enabledSettings: ArchiveSettings = {
    ...createDefaultArchiveSettings(),
    cutoffEnabled: true,
    legacyCutoffDate: "2026-11-30",
    activeEraStartDate: "2026-12-01",
    archivedSets: [
      {
        id: "arc-p1",
        label: "封存第 1 期｜2026/02–03 早期解讀時期",
        dateFrom: "2026-02-18",
        dateTo: "2026-03-23",
        groupCount: 1,
        recordCount: 1,
        hasInterpretations: true,
        chunkCount: 1,
        importedAt: "2026-11-30T12:00:00Z",
      },
    ],
  };

  it("cuts off <= 2026-11-30 into legacy_firestore and >= 2026-12-01 into active Plan B era", () => {
    const active = filterFirestoreRecordsByEra(firestoreRecords, enabledSettings, "active");
    const legacy = filterFirestoreRecordsByEra(firestoreRecords, enabledSettings, "legacy_firestore");

    expect(active.map((r) => r.observationDate)).toEqual(["2026-12-01", "2026-12-05"]);
    expect(legacy.map((r) => r.observationDate)).toEqual(["2026-07-24", "2026-11-30"]);
  });

  it("resolves imported archive set and merged all-era records cleanly", () => {
    const p1 = resolveEraRecords({
      firestoreRecords,
      importedRecordsBySetId: { "arc-p1": importedRecords },
      settings: enabledSettings,
      era: "archiveSet:arc-p1",
    });
    expect(p1.map((r) => r.id)).toEqual(["a1"]);

    const merged = resolveEraRecords({
      firestoreRecords,
      importedRecordsBySetId: { "arc-p1": importedRecords },
      settings: enabledSettings,
      era: "all",
    });
    expect(merged).toHaveLength(5);
  });

  it("builds 4 era options when cutoff is enabled and 1 archive set is imported", () => {
    const options = buildArchiveEraOptions(enabledSettings, firestoreRecords);
    expect(options.map((o) => o.id)).toEqual(["active", "legacy_firestore", "archiveSet:arc-p1", "all"]);
    expect(options[0].recordCount).toBe(2);
    expect(options[1].recordCount).toBe(2);
    expect(options[1].shortLabel).toBe(enabledSettings.legacyEraLabel);
    expect(options[2].isReadOnly).toBe(true);
    expect(options[3].recordCount).toBe(5);
  });
});
