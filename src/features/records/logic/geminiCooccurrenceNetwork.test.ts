import { describe, expect, it } from "vitest";
import {
  buildGeminiNetworkPrompt,
  buildNetworkGeminiCacheKey,
  calculateTopPairRandomBaseline,
  parseGeminiNetworkResponse,
} from "./geminiCooccurrenceNetwork";

describe("geminiCooccurrenceNetwork", () => {
  const sampleCards = [
    { cardName: "聖杯10", groupCount: 27 },
    { cardName: "星星", groupCount: 25 },
    { cardName: "星幣6", groupCount: 25 },
    { cardName: "聖杯6", groupCount: 22 },
  ];

  const sampleEdges = [
    { firstCardName: "聖杯6", secondCardName: "權杖4", count: 4 },
    { firstCardName: "聖杯10", secondCardName: "權杖4", count: 3 },
  ];

  it("calculates realistic random baseline for 251 five-card draws", () => {
    const baseline = calculateTopPairRandomBaseline(sampleCards, 251);
    expect(baseline).toBeGreaterThan(1.5);
    expect(baseline).toBeLessThan(2.5);
    expect(calculateTopPairRandomBaseline([], 251)).toBe(0);
  });

  it("builds distinct cache keys for global vs focused node mode", () => {
    const globalKey = buildNetworkGeminiCacheKey({
      mode: "global",
      totalGroups: 251,
      minimumCount: 1,
      topCards: sampleCards,
      topEdges: sampleEdges,
      randomBaseline: 1.9,
    });
    const focusKey = buildNetworkGeminiCacheKey({
      mode: "focus",
      focusCardName: "聖杯6",
      totalGroups: 251,
      minimumCount: 1,
      topCards: sampleCards,
      topEdges: sampleEdges,
      randomBaseline: 1.9,
    });
    expect(globalKey).not.toBe(focusKey);
    expect(focusKey).toContain("focus:聖杯6");
  });

  it("builds C-Model S0 guarded prompt for both global and focus modes", () => {
    const globalPrompt = buildGeminiNetworkPrompt({
      mode: "global",
      totalGroups: 251,
      minimumCount: 1,
      topCards: sampleCards,
      topEdges: sampleEdges,
      randomBaseline: 1.9,
    });
    expect(globalPrompt).toContain("S0 象徵結構");
    expect(globalPrompt).toContain("1.9 次");

    const focusPrompt = buildGeminiNetworkPrompt({
      mode: "focus",
      focusCardName: "聖杯6",
      totalGroups: 251,
      minimumCount: 1,
      topCards: sampleCards,
      topEdges: sampleEdges,
      randomBaseline: 1.9,
    });
    expect(focusPrompt).toContain("本次聚焦單星樞紐：「聖杯6」");
  });

  it("parses fenced JSON pillars cleanly and falls back gracefully on plain text", () => {
    const fenced = "```json\n" + JSON.stringify({
      focusAndElements: "聖杯與大牌並重。",
      coreTensions: "聖杯6與權杖4形成核心星軌。",
      sampleReminder: "251組下屬溫和訊號。",
    }) + "\n```";
    const parsed = parseGeminiNetworkResponse(fenced);
    expect(parsed.focusAndElements).toBe("聖杯與大牌並重。");
    expect(parsed.coreTensions).toBe("聖杯6與權杖4形成核心星軌。");
    expect(parsed.sampleReminder).toBe("251組下屬溫和訊號。");

    const plain = parseGeminiNetworkResponse("一段純文字星圖總結。");
    expect(plain.focusAndElements).toBe("一段純文字星圖總結。");
  });
});
