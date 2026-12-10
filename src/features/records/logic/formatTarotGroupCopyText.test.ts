import { describe, expect, it } from "vitest";
import { formatTarotGroupCopyText } from "./formatTarotGroupCopyText";
import type { ParsedTarotRecord } from "../types/tarotRecord";

function makeRecord(overrides: Partial<ParsedTarotRecord>): ParsedTarotRecord {
  return {
    id: "rec-1",
    groupId: "GRP-20261202-2340",
    groupTitle: "從愚者走向魔術師：自主選擇與行動能力",
    recordType: "questioned",
    importSource: "manual_text",
    observationDate: "2026-12-02",
    observationTime: "23:40",
    observationDateTime: "2026-12-02T23:40:00",
    questionOrder: 1,
    position: 1,
    questionText: "他所面對的「未知」究竟是什麼？（OBSTACLE）",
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

describe("formatTarotGroupCopyText", () => {
  it("returns empty string for empty records", () => {
    expect(formatTarotGroupCopyText([])).toBe("");
  });

  it("formats a questioned tarot group sorted by position", () => {
    const records: ParsedTarotRecord[] = [
      makeRecord({
        id: "rec-2",
        questionOrder: 2,
        position: 2,
        questionText: "真正限制他跨出第一步的是什麼？（OBSTACLE）",
        cardName: "星幣1",
        normalizedCardName: "星幣1",
        suit: "pentacles",
      }),
      makeRecord({
        id: "rec-1",
        questionOrder: 1,
        position: 1,
      }),
    ];

    expect(formatTarotGroupCopyText(records)).toBe(
      [
        "【題組】從愚者走向魔術師：自主選擇與行動能力",
        "日期時間：2026/12/02 23:40｜編號：GRP-20261202-2340",
        "",
        "01. 他所面對的「未知」究竟是什麼？（OBSTACLE）",
        "   → 聖杯6（逆位）",
        "02. 真正限制他跨出第一步的是什麼？（OBSTACLE）",
        "   → 星幣1（逆位）",
      ].join("\n"),
    );
  });

  it("formats an open observation group with optional note", () => {
    const records: ParsedTarotRecord[] = [
      makeRecord({
        id: "obs-1",
        groupId: "OBS-20261202-2340",
        observationCode: "OBS-20261202-2340",
        groupTitle: "",
        recordType: "open_observation",
        questionOrder: 1,
        position: 1,
        questionText: "",
        cardName: "星幣皇后",
        normalizedCardName: "星幣皇后",
        orientation: "upright",
        orientationLabel: "正位",
        suit: "pentacles",
        note: "睡前隨機觀測",
      }),
    ];

    expect(formatTarotGroupCopyText(records)).toBe(
      [
        "【無題觀測】OBS-20261202-2340",
        "日期時間：2026/12/02 23:40",
        "",
        "01. 星幣皇后（正位）",
        "",
        "備註：睡前隨機觀測",
      ].join("\n"),
    );
  });

  it("prefers interpretation text for archived early-format records", () => {
    const records: ParsedTarotRecord[] = [
      makeRecord({
        id: "arc-1",
        questionOrder: 1,
        position: 1,
        questionText: "第 1 牌位｜核心狀態",
        interpretation: "【核心狀態】對舊有情感仍保持高度審慎。",
        archiveSetId: "archive-1",
      }),
    ];

    expect(formatTarotGroupCopyText(records)).toContain(
      "01. 【核心狀態】對舊有情感仍保持高度審慎。\n   → 聖杯6（逆位）",
    );
  });

  it("omits upright/reversed orientation labels when includeOrientation is false (for Thoth Tarot)", () => {
    const records: ParsedTarotRecord[] = [
      makeRecord({ id: "t1", questionOrder: 1, position: 1, cardName: "魔術師", orientation: "reversed", orientationLabel: "逆位" }),
      makeRecord({ id: "t2", questionOrder: 2, position: 2, cardName: "權杖皇后", orientation: "upright", orientationLabel: "正位" }),
    ];
    const text = formatTarotGroupCopyText(records, { includeOrientation: false });
    expect(text).toContain("   → 魔術師");
    expect(text).toContain("   → 權杖皇后");
    expect(text).not.toContain("正位");
    expect(text).not.toContain("逆位");
  });

  it("includes 12-dimension research direction line when registered on the group", () => {
    const records: ParsedTarotRecord[] = [
      makeRecord({
        id: "dir-1",
        questionOrder: 1,
        position: 1,
        primaryResearchDirection: "D03",
        secondaryResearchDirections: ["D08", "D04"],
      }),
    ];

    expect(formatTarotGroupCopyText(records)).toContain(
      "研究面向：主 D03（03 行動與決策機制）｜次 D04、D08",
    );
  });
});
