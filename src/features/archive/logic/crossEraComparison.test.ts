import { describe, expect, it } from "vitest";
import { tarotCardCatalog } from "../../../data/tarotCardCatalog";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import { buildCrossEraComparison, chiSquareUpperTailPValue, formatCrossEraComparisonMeta } from "./crossEraComparison";

function makeRecord(cardIndex: number, groupIdx: number, date: string, orientation: "upright" | "reversed" = "upright"): ParsedTarotRecord {
  const card = tarotCardCatalog[cardIndex % tarotCardCatalog.length];
  return {
    id: `g${groupIdx}-${cardIndex}`,
    groupId: `g${groupIdx}`,
    observationDate: date,
    observationTime: "12:00",
    observationDateTime: `${date}T12:00:00`,
    groupTitle: "測試",
    questionOrder: (cardIndex % 5) + 1,
    position: (cardIndex % 5) + 1,
    questionText: "測試題",
    recordType: "questioned",
    cardName: card.name,
    normalizedCardName: card.name,
    arcanaType: card.arcanaType,
    suit: card.suit,
    rank: card.rank,
    orientation,
    orientationLabel: orientation === "upright" ? "正位" : "逆位",
    createdAt: `${date}T12:00:00Z`,
  };
}

describe("crossEraComparison", () => {
  it("distinguishes uniform card distribution from strongly skewed distribution via chi-square", () => {
    // Perfectly uniform: each of 78 cards drawn 3 times (N = 234)
    const uniformRecords: ParsedTarotRecord[] = [];
    for (let rep = 0; rep < 3; rep += 1) {
      for (let c = 0; c < 78; c += 1) {
        uniformRecords.push(makeRecord(c, rep * 20 + Math.floor(c / 5), "2026-12-05", c % 2 === 0 ? "upright" : "reversed"));
      }
    }

    // Strongly skewed: first 10 cards drawn heavily (N = 234)
    const skewedRecords: ParsedTarotRecord[] = [];
    for (let i = 0; i < 234; i += 1) {
      const cardIdx = i < 160 ? i % 10 : i % 78;
      skewedRecords.push(makeRecord(cardIdx, Math.floor(i / 5), "2026-09-10", i % 2 === 0 ? "upright" : "reversed"));
    }

    const report = buildCrossEraComparison([
      { id: "legacy_firestore", label: "舊公式", shortLabel: "舊公式", records: skewedRecords },
      { id: "active", label: "Plan B", shortLabel: "Plan B", records: uniformRecords },
    ]);

    expect(report.populatedEraCount).toBe(2);
    expect(report.eras[0].uniformityStatus).toBe("skewed");
    expect(report.eras[0].uniformityPValue).toBeLessThan(0.001);
    expect(report.eras[1].uniformityStatus).toBe("uniform");
    expect(report.eras[1].chiSquare).toBe(0);
    expect(report.eras[1].cv).toBe(0);
    expect(chiSquareUpperTailPValue(77, 77)).toBeGreaterThan(0.4);
  });

  it("identifies cross-era core cards that are consistently elevated across populated eras", () => {
    const era1: ParsedTarotRecord[] = [];
    const era2: ParsedTarotRecord[] = [];
    for (let i = 0; i < 156; i += 1) {
      era1.push(makeRecord(i % 78, Math.floor(i / 5), "2026-02-20"));
      era2.push(makeRecord(i % 78, Math.floor(i / 5), "2026-09-20"));
    }
    // Elevate "愚者" (index 0) and "星星" (index 17) in BOTH eras
    for (let k = 0; k < 6; k += 1) {
      era1.push(makeRecord(0, 100 + k, "2026-02-21"));
      era1.push(makeRecord(17, 200 + k, "2026-02-21"));
      era2.push(makeRecord(0, 100 + k, "2026-09-21"));
      era2.push(makeRecord(17, 200 + k, "2026-09-21"));
    }

    const report = buildCrossEraComparison([
      { id: "archiveSet:p1", label: "第一期", shortLabel: "第一期", records: era1 },
      { id: "legacy_firestore", label: "第二期", shortLabel: "第二期", records: era2 },
      { id: "active", label: "Plan B", shortLabel: "Plan B", records: [] },
    ]);

    expect(report.populatedEraCount).toBe(2);
    const coreNames = report.coreCards.map((c) => c.cardName);
    expect(coreNames).toContain("愚者");
    expect(coreNames).toContain("星星");
    expect(report.eras[0].topCards).toHaveLength(10);
    expect(report.constructRows).toHaveLength(10);
  });

  it("maps era titles and sorts old-formula, new-formula, and active eras left-to-right", () => {
    const inputs = [
      { id: "active" as const, rawLabel: "本期塔羅觀測資料", dateFrom: "2026-12-01" },
      { id: "archiveSet:p2-planb" as const, rawLabel: "封存第 2 期｜Plan B 重算對照", dateFrom: "2026-07-24" },
      { id: "archiveSet:p1-old" as const, rawLabel: "封存第 1 期｜2026/02–03 舊公式時期", dateFrom: "2026-02-12" },
      { id: "archiveSet:p1-planb" as const, rawLabel: "封存第 1 期｜Plan B 重算對照", dateFrom: "2026-02-12" },
      { id: "legacy_firestore" as const, rawLabel: "封存第 2 期｜2026/07–11 舊公式時期", dateFrom: "2026-07-24" },
    ];

    const ordered = inputs
      .map((item) => formatCrossEraComparisonMeta(item))
      .sort((a, b) => a.sortRank - b.sortRank)
      .map((item) => item.label);

    expect(ordered).toEqual([
      "2026/02–03 舊公式時期",
      "2026/07–11 舊公式時期",
      "2026/02–03 新公式時期",
      "2026/07–11 新公式時期",
      "本期塔羅觀測資料",
    ]);
  });
});
