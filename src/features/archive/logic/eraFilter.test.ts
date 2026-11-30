import { describe, expect, it } from "vitest";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import { createDefaultArchiveSettings, type ArchiveSettings } from "../types/archive";
import {
  buildArchiveEraOptions,
  filterFirestoreRecordsByEra,
  formatDisplayEraLabel,
  normalizeSelectedEras,
  resolveEraRecords,
  resolveMultiEraRecords,
  summarizeSelectedEras,
} from "./eraFilter";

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
    activeEraLabel: "本期｜Plan B 公平時期（2026/12/01 起）",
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

  it("cuts off <= 2026-11-30 into legacy_firestore and >= 2026-12-01 into active era", () => {
    const active = filterFirestoreRecordsByEra(firestoreRecords, enabledSettings, "active");
    const legacy = filterFirestoreRecordsByEra(firestoreRecords, enabledSettings, "legacy_firestore");

    expect(active.map((r) => r.observationDate)).toEqual(["2026-12-01", "2026-12-05"]);
    expect(legacy.map((r) => r.observationDate)).toEqual(["2026-07-24", "2026-11-30"]);
  });

  it("normalizes legacy active and period-1 era display names", () => {
    expect(formatDisplayEraLabel("本期｜Plan B 公平時期（2026/12/01 起）", "active")).toBe("本期塔羅觀測資料");
    expect(formatDisplayEraLabel("本期 Plan B（12/01 起）", "active")).toBe("本期塔羅觀測資料");
    expect(formatDisplayEraLabel("封存第 1 期｜2026/02–03 早期解讀時期", "imported")).toBe("封存第 1 期｜2026/02–03 舊公式時期");
  });

  it("resolves imported archive set, arbitrary multi-era subsets, and all-era records cleanly", () => {
    const p1 = resolveEraRecords({
      firestoreRecords,
      importedRecordsBySetId: { "arc-p1": importedRecords },
      settings: enabledSettings,
      era: "archiveSet:arc-p1",
    });
    expect(p1.map((r) => r.id)).toEqual(["a1"]);

    // Arbitrary checkbox combination: 本期塔羅觀測資料 + 封存第 1 期舊公式
    const activePlusP1 = resolveMultiEraRecords({
      firestoreRecords,
      importedRecordsBySetId: { "arc-p1": importedRecords },
      settings: enabledSettings,
      selectedEras: ["active", "archiveSet:arc-p1"],
    });
    expect(activePlusP1.map((r) => r.id).sort()).toEqual(["a1", "r3", "r4"]);

    const merged = resolveEraRecords({
      firestoreRecords,
      importedRecordsBySetId: { "arc-p1": importedRecords },
      settings: enabledSettings,
      era: "all",
    });
    expect(merged).toHaveLength(5);
  });

  it("builds selectable checkbox era options without a rigid all pseudo-option", () => {
    const options = buildArchiveEraOptions(enabledSettings, firestoreRecords);
    expect(options.map((o) => o.id)).toEqual(["active", "legacy_firestore", "archiveSet:arc-p1"]);
    expect(options[0].label).toBe("本期塔羅觀測資料");
    expect(options[0].recordCount).toBe(2);
    expect(options[1].recordCount).toBe(2);
    expect(options[1].shortLabel).toBe(enabledSettings.legacyEraLabel);
    expect(options[2].label).toBe("封存第 1 期｜2026/02–03 舊公式時期");
    expect(options[2].isReadOnly).toBe(true);
  });

  it("normalizes and summarizes multi-era checkbox selections", () => {
    const options = buildArchiveEraOptions(enabledSettings, firestoreRecords);
    expect(normalizeSelectedEras(["active", "archiveSet:missing", "active"], enabledSettings)).toEqual(["active"]);

    const onlyActive = summarizeSelectedEras(options, ["active"]);
    expect(onlyActive.isOnlyActive).toBe(true);
    expect(onlyActive.isMerged).toBe(false);
    expect(onlyActive.pillLabel).toBe("本期塔羅觀測資料");

    const customMerge = summarizeSelectedEras(options, ["active", "archiveSet:arc-p1"]);
    expect(customMerge.isMerged).toBe(true);
    expect(customMerge.isAllSelected).toBe(false);
    expect(customMerge.pillLabel).toBe("已合併 2 個紀元");
    expect(customMerge.totalGroupCount).toBe(3);
    expect(customMerge.fullTitle).toBe("本期塔羅觀測資料 ＋ 封存第 1 期｜2026/02–03 舊公式時期");

    const allMerge = summarizeSelectedEras(options, ["active", "legacy_firestore", "archiveSet:arc-p1"]);
    expect(allMerge.isAllSelected).toBe(true);
    expect(allMerge.pillLabel).toBe("全部紀元合併（3 期）");
    expect(allMerge.totalGroupCount).toBe(5);
  });
});
