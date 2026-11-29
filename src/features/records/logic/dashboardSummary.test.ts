import { describe, expect, it } from "vitest";
import type { ParsedTarotRecord } from "../types/tarotRecord";
import { buildDashboardSummary } from "./dashboardSummary";

function makeRecord(overrides: Partial<ParsedTarotRecord>): ParsedTarotRecord {
  return {
    id: "GRP-20261129-1200-01",
    groupId: "GRP-20261129-1200",
    observationDate: "2026-11-29",
    observationTime: "12:00",
    observationDateTime: "2026-11-29T12:00:00",
    groupTitle: "測試題組",
    questionOrder: 1,
    position: 1,
    questionText: "測試題目",
    importSource: "draw_result",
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

describe("buildDashboardSummary", () => {
  it("handles empty records safely", () => {
    const summary = buildDashboardSummary([], new Date("2026-11-29T12:00:00+08:00"));
    expect(summary.totalRecords).toBe(0);
    expect(summary.totalGroups).toBe(0);
    expect(summary.topConstruct).toBeNull();
    expect(summary.latestObservation).toBeNull();
  });

  it("summarizes scale, recent 7-day draws, top construct, and latest observation", () => {
    const cards = ["魔術師", "寶劍6", "寶劍5", "惡魔", "聖杯7"].map((cardName, index) => makeRecord({
      id: `OBS-20261129-0339-0${index + 1}`,
      groupId: "OBS-20261129-0339",
      recordType: "open_observation",
      observationCode: "OBS-20261129-0339",
      observationTime: "03:39",
      observationDateTime: "2026-11-29T03:39:00",
      groupTitle: "",
      questionOrder: index + 1,
      position: index + 1,
      cardName,
      normalizedCardName: cardName,
      orientation: index % 2 === 0 ? "upright" : "reversed",
      orientationLabel: index % 2 === 0 ? "正位" : "逆位",
    }));

    const summary = buildDashboardSummary(cards, new Date("2026-11-29T12:00:00+08:00"));
    expect(summary.totalRecords).toBe(5);
    expect(summary.totalGroups).toBe(1);
    expect(summary.uprightPercentage).toBe(60);
    expect(summary.reversedPercentage).toBe(40);
    expect(summary.recentSevenDay.totalCount).toBe(5);
    expect(summary.topConstruct).not.toBeNull();
    expect(summary.latestObservation?.groupId).toBe("OBS-20261129-0339");
    expect(summary.latestObservation?.cards.map((card) => card.cardName)).toEqual([
      "魔術師", "寶劍6", "寶劍5", "惡魔", "聖杯7",
    ]);
  });
});
