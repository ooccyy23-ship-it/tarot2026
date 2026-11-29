import { describe, expect, it } from "vitest";
import type { ParsedTarotRecord } from "../types/tarotRecord";
import { calculateOrientationFairness, exactTwoSidedBinomialPValue } from "./orientationFairness";

function makeRecord(overrides: Partial<ParsedTarotRecord>): ParsedTarotRecord {
  return {
    id: "GRP-1-01",
    groupId: "GRP-1",
    observationDate: "2026-11-29",
    observationTime: "12:00",
    observationDateTime: "2026-11-29T12:00:00",
    groupTitle: "測試",
    questionOrder: 1,
    questionText: "測試題目",
    cardName: "愚者",
    normalizedCardName: "愚者",
    arcanaType: "major",
    suit: "major",
    rank: "愚者",
    orientation: "upright",
    orientationLabel: "正位",
    createdAt: "2026-11-29T12:00:00.000Z",
    ...overrides,
  };
}

describe("orientationFairness", () => {
  it("computes exact two-sided binomial p-values accurately", () => {
    expect(exactTwoSidedBinomialPValue(5, 10)).toBe(1);
    expect(exactTwoSidedBinomialPValue(0, 5)).toBeCloseTo(2 / 32, 6);
    expect(exactTwoSidedBinomialPValue(567, 1235)).toBeCloseTo(0.00426, 3);
  });

  it("aggregates position and importSource breakdowns and classifies status", () => {
    const records: ParsedTarotRecord[] = [];
    for (let i = 0; i < 50; i += 1) {
      records.push(makeRecord({
        id: `R-${i}`,
        questionOrder: (i % 5) + 1,
        position: (i % 5) + 1,
        orientation: i < 25 ? "upright" : "reversed",
        orientationLabel: i < 25 ? "正位" : "逆位",
        importSource: i % 2 === 0 ? "draw_result" : "manual_text",
      }));
    }

    const report = calculateOrientationFairness(records);
    expect(report.total).toBe(50);
    expect(report.uprightCount).toBe(25);
    expect(report.reversedCount).toBe(25);
    expect(report.twoSidedPValue).toBe(1);
    expect(report.status).toBe("normal");
    expect(report.byPosition).toHaveLength(5);
    expect(report.byPosition[0].total).toBe(10);
    expect(report.byImportSource).toHaveLength(2);
    expect(report.byImportSource.find((item) => item.source === "draw_result")?.total).toBe(25);
  });
});
