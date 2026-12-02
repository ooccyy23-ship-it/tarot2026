import { describe, expect, it } from "vitest";
import type { ParsedTarotRecord } from "../types/tarotRecord";
import {
  buildCooccurrencePairCacheKey,
  buildGeminiCooccurrencePairPrompt,
  getNModelPrimaryConstruct,
  normalizeGeminiCooccurrencePairText,
  summarizePairOrientationStats,
} from "./geminiCooccurrencePair";

function makeRecord(id: string, groupId: string, cardName: string, orientation: "upright" | "reversed"): ParsedTarotRecord {
  return {
    id,
    groupId,
    observationDate: "2026-12-02",
    observationTime: "20:00",
    observationDateTime: "2026-12-02T20:00:00",
    groupTitle: "測試題組",
    questionOrder: 1,
    position: 1,
    questionText: "測試題目",
    recordType: "questioned",
    cardName,
    normalizedCardName: cardName,
    arcanaType: "minor",
    suit: "wands",
    rank: "5",
    orientation,
    orientationLabel: orientation === "upright" ? "正位" : "逆位",
    createdAt: "2026-12-02T20:00:00Z",
  };
}

describe("geminiCooccurrencePair", () => {
  it("looks up N-Model primary constructs for card names", () => {
    expect(getNModelPrimaryConstruct("權杖5")).toBeTruthy();
    expect(getNModelPrimaryConstruct("聖杯7")).toBeTruthy();
    expect(getNModelPrimaryConstruct("不存在的牌")).toBe("");
  });

  it("counts upright/reversed orientation stats only for groups containing both cards", () => {
    const records: ParsedTarotRecord[] = [
      makeRecord("1", "g1", "權杖5", "upright"),
      makeRecord("2", "g1", "聖杯7", "upright"),
      makeRecord("3", "g2", "權杖5", "reversed"),
      makeRecord("4", "g2", "聖杯7", "upright"),
      // g3 only has 權杖5 (should not be counted)
      makeRecord("5", "g3", "權杖5", "reversed"),
    ];

    const stats = summarizePairOrientationStats(records, "權杖5", "聖杯7");
    expect(stats).toEqual({
      cooccurrenceGroupCount: 2,
      firstUpright: 1,
      firstReversed: 1,
      secondUpright: 2,
      secondReversed: 0,
    });
  });

  it("builds canonical cache key regardless of pair order", () => {
    const statsAB = { cooccurrenceGroupCount: 2, firstUpright: 1, firstReversed: 1, secondUpright: 2, secondReversed: 0 };
    const statsBA = { cooccurrenceGroupCount: 2, firstUpright: 2, firstReversed: 0, secondUpright: 1, secondReversed: 1 };
    expect(buildCooccurrencePairCacheKey("權杖5", "聖杯7", statsAB)).toBe(
      buildCooccurrencePairCacheKey("聖杯7", "權杖5", statsBA),
    );
  });

  it("builds C-Model S0 guarded prompt and normalizes fenced output", () => {
    const prompt = buildGeminiCooccurrencePairPrompt({
      firstCardName: "權杖5",
      secondCardName: "聖杯7",
      cooccurrenceCount: 2,
      clusterCards: ["權杖5", "聖杯7", "聖杯5"],
      orientationStats: { cooccurrenceGroupCount: 2, firstUpright: 1, firstReversed: 1, secondUpright: 2, secondReversed: 0 },
    });
    expect(prompt).toContain("S0 象徵描述");
    expect(prompt).toContain("權杖5 × 聖杯7");
    expect(prompt).toContain("正 1、逆 1");

    const cleaned = normalizeGeminiCooccurrencePairText("```text\n共現解讀：「兩牌並現反映行動摩擦與選項分散。」（約 18 字）\n```");
    expect(cleaned).toBe("兩牌並現反映行動摩擦與選項分散。");
  });
});
