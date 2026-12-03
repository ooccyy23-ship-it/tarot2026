import { describe, expect, it } from "vitest";
import {
  calculateRoleTagConstructSummary,
  calculateTimeRealityCalibration,
} from "./rntcCalibration";
import type { ParsedTarotRecord } from "../types/tarotRecord";
import type { TimeAnalysisRecord } from "../../timeAnalysis/types/timeAnalysis";

function makeRecord(overrides: Partial<ParsedTarotRecord>): ParsedTarotRecord {
  return {
    id: "r1",
    groupId: "GRP-1",
    groupTitle: "測試題組",
    recordType: "questioned",
    importSource: "manual_text",
    observationDate: "2026-12-02",
    observationTime: "23:40",
    observationDateTime: "2026-12-02T23:40:00",
    questionOrder: 1,
    position: 1,
    questionText: "阻力是什麼？（OBSTACLE）｜詳細說明",
    cardName: "聖杯6",
    normalizedCardName: "聖杯6",
    orientation: "reversed",
    orientationLabel: "逆位",
    arcanaType: "minor",
    suit: "cups",
    rank: "6",
    createdAt: "2026-12-02T15:40:00.000Z",
    ...overrides,
  };
}

describe("calculateRoleTagConstructSummary", () => {
  it("groups cards by role tag and computes orientation, arcana, and top N-model constructs", () => {
    const records: ParsedTarotRecord[] = [
      makeRecord({ id: "1", questionText: "卡點？（OBSTACLE）", cardName: "聖杯6", normalizedCardName: "聖杯6", orientation: "reversed", arcanaType: "minor" }),
      makeRecord({ id: "2", questionText: "限制？（OBSTACLE）", cardName: "寶劍8", normalizedCardName: "寶劍8", orientation: "reversed", arcanaType: "minor" }),
      makeRecord({ id: "3", questionText: "驗證？（VERIFY）", cardName: "正義", normalizedCardName: "正義", orientation: "upright", arcanaType: "major", suit: "major", rank: "11" }),
      makeRecord({ id: "4", questionText: "一般無標籤題目", cardName: "太陽", normalizedCardName: "太陽" }),
    ];

    const summary = calculateRoleTagConstructSummary(records);
    expect(summary.taggedCardCount).toBe(3);
    expect(summary.taggedGroupCount).toBe(1);
    expect(summary.roles.map((r) => r.roleTag)).toEqual(["OBSTACLE", "VERIFY"]);
    expect(summary.roles[0].reversedCount).toBe(2);
    expect(summary.roles[0].topConstructs.length).toBeGreaterThan(0);
    expect(summary.roles[1].majorRatePct).toBe(100);
  });
});

describe("calculateTimeRealityCalibration", () => {
  it("aggregates C/M/R/N/U counts and computes orientation and arcana event rates excluding U from decisive denominator", () => {
    const sample: TimeAnalysisRecord = {
      groupId: "T-1",
      ruleVersion: "T-v1.0",
      spreadType: "three_window",
      title: "30 天測試",
      observationDate: "2026-12-01",
      observationTime: "10:00",
      observationDateTime: "2026-12-01T10:00:00",
      reserveCards: [],
      overallSummary: "",
      analysisSource: "system",
      linkedToTarotRecords: true,
      createdAt: "2026-12-01T02:00:00Z",
      updatedAt: "2026-12-01T02:00:00Z",
      windows: [
        {
          order: 1,
          questionText: "窗口1",
          cardName: "太陽",
          normalizedCardName: "太陽",
          orientation: "upright",
          orientationLabel: "正位",
          symbolTags: ["action_communication"],
          symbolicTheme: "",
          balanceReminder: "",
          nonInference: "",
          outcomeCode: "C",
        },
        {
          order: 2,
          questionText: "窗口2",
          cardName: "聖杯6",
          normalizedCardName: "聖杯6",
          orientation: "reversed",
          orientationLabel: "逆位",
          symbolTags: ["emotion"],
          symbolicTheme: "",
          balanceReminder: "",
          nonInference: "",
          outcomeCode: "N",
        },
        {
          order: 3,
          questionText: "窗口3",
          cardName: "正義",
          normalizedCardName: "正義",
          orientation: "upright",
          orientationLabel: "正位",
          symbolTags: ["commitment"],
          symbolicTheme: "",
          balanceReminder: "",
          nonInference: "",
          outcomeCode: "U",
        },
        {
          order: 4,
          questionText: "窗口4",
          cardName: "星幣1",
          normalizedCardName: "星幣1",
          orientation: "reversed",
          orientationLabel: "逆位",
          symbolTags: ["life_arrangement"],
          symbolicTheme: "",
          balanceReminder: "",
          nonInference: "",
          outcomeCode: "",
        },
      ],
    };

    const result = calculateTimeRealityCalibration([sample]);
    expect(result.totalVerified).toBe(3);
    expect(result.pendingWindows).toBe(1);
    expect(result.isSmallSample).toBe(true);
    expect(result.counts).toEqual({ C: 1, M: 0, R: 0, N: 1, U: 1 });
    expect(result.byOrientation.upright.decisiveCount).toBe(1);
    expect(result.byOrientation.upright.eventRatePct).toBe(100);
    expect(result.byOrientation.reversed.eventRatePct).toBe(0);
    expect(result.byArcana.major.decisiveCount).toBe(1);
    expect(result.byArcana.major.eventRatePct).toBe(100);
    expect(result.byArcana.minor.eventRatePct).toBe(0);
  });
});
