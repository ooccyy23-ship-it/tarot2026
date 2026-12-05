import { describe, expect, it } from "vitest";
import type { ParsedTarotRecord } from "../types/tarotRecord";
import {
  evaluateCoolingGovernance,
  normalizeGovernanceText,
  parseTimeToMinutes,
  type CoolingGovernanceDraftInput,
} from "./coolingGovernance";

function makeRecord(overrides: Partial<ParsedTarotRecord> & { groupId: string; questionOrder: number }): ParsedTarotRecord {
  const date = overrides.observationDate ?? "2026-12-04";
  const time = overrides.observationTime ?? "09:00";
  return {
    id: `${overrides.groupId}-q${overrides.questionOrder}`,
    observationDate: date,
    observationTime: time,
    observationDateTime: `${date} ${time}`,
    groupTitle: overrides.groupTitle ?? "測試題組",
    questionText: overrides.questionText ?? `第${overrides.questionOrder}題內容`,
    cardName: "愚者",
    normalizedCardName: "愚者",
    arcanaType: "major",
    suit: "major",
    rank: "0",
    orientation: "upright",
    orientationLabel: "正位",
    createdAt: "2026-12-04T01:00:00.000Z",
    ...overrides,
  };
}

function makeGroupRecords(
  groupId: string,
  date: string,
  time: string,
  groupTitle: string,
  questions?: string[],
): ParsedTarotRecord[] {
  return [1, 2, 3, 4, 5].map((order) => makeRecord({
    groupId,
    observationDate: date,
    observationTime: time,
    groupTitle,
    questionOrder: order,
    questionText: questions?.[order - 1] ?? `${groupTitle} 第${order}題`,
  }));
}

function makeDraft(overrides?: Partial<CoolingGovernanceDraftInput>): CoolingGovernanceDraftInput {
  return {
    groupTitle: "我的新戀情開展空間、生活機會與情感適配性",
    observationDate: "2026-12-04",
    observationTime: "22:39",
    records: [1, 2, 3, 4, 5].map((order) => ({
      id: `draft-${order}`,
      questionOrder: order,
      questionText: `新草稿問題 ${order}`,
      cardName: "太陽",
      normalizedCardName: "太陽",
      orientation: "upright",
      orientationLabel: "正位",
      issues: [],
    })),
    ...overrides,
  };
}

describe("coolingGovernance", () => {
  it("normalizes text and parses valid HH:MM times", () => {
    expect(normalizeGovernanceText(" 【觀測主題】我的新戀情：開展空間！ ")).toBe("觀測主題我的新戀情開展空間");
    expect(parseTimeToMinutes("07:10")).toBe(430);
    expect(parseTimeToMinutes("22:39")).toBe(1359);
    expect(parseTimeToMinutes("24:00")).toBeNull();
    expect(parseTimeToMinutes("invalid")).toBeNull();
  });

  it("returns no signals when below all relaxed thresholds", () => {
    const existing = [
      ...makeGroupRecords("G1", "2026-12-04", "08:00", "主題一"),
      ...makeGroupRecords("G2", "2026-12-04", "12:00", "主題二"),
      ...makeGroupRecords("G3", "2026-12-04", "18:00", "主題三"),
      ...makeGroupRecords("G0", "2026-12-03", "22:35", "我的新戀情開展空間、生活機會與情感適配性"),
    ];

    const report = evaluateCoolingGovernance(makeDraft(), existing);
    expect(report.hasSignals).toBe(false);
    expect(report.sameDayExistingGroupCount).toBe(3);
    expect(report.projectedDailyCount).toBe(4);
    expect(report.closestIntervalMinutes).toBe(279);
    expect(report.signals).toHaveLength(0);
  });

  it("triggers daily_high_density when saving reaches 5 groups on the same day", () => {
    const existing = [
      ...makeGroupRecords("G1", "2026-12-04", "08:00", "主題一"),
      ...makeGroupRecords("G2", "2026-12-04", "10:00", "主題二"),
      ...makeGroupRecords("G3", "2026-12-04", "13:00", "主題三"),
      ...makeGroupRecords("G4", "2026-12-04", "17:00", "主題四"),
    ];

    const report = evaluateCoolingGovernance(makeDraft(), existing);
    expect(report.hasSignals).toBe(true);
    expect(report.projectedDailyCount).toBe(5);
    expect(report.signals.map((s) => s.code)).toEqual(["daily_high_density"]);
    expect(report.signals[0].message).toContain("4 組");
    expect(report.signals[0].message).toContain("5 組");
  });

  it("triggers short_interval only when interval is strictly less than 15 minutes", () => {
    const existing14Min = makeGroupRecords("G1", "2026-12-04", "22:25", "其他主題");
    const report14 = evaluateCoolingGovernance(makeDraft({ observationTime: "22:39" }), existing14Min);
    expect(report14.hasSignals).toBe(true);
    expect(report14.closestIntervalMinutes).toBe(14);
    expect(report14.signals.map((s) => s.code)).toEqual(["short_interval"]);

    const existing15Min = makeGroupRecords("G2", "2026-12-04", "22:24", "其他主題");
    const report15 = evaluateCoolingGovernance(makeDraft({ observationTime: "22:39" }), existing15Min);
    expect(report15.hasSignals).toBe(false);
    expect(report15.closestIntervalMinutes).toBe(15);
  });

  it("triggers same_day_duplicate_theme for identical normalized title on same day (like 2228 vs 2239)", () => {
    const existing = makeGroupRecords(
      "GRP-20261204-2228",
      "2026-12-04",
      "22:28",
      "我的新戀情開展空間、生活機會與情感適配性",
    );

    const report = evaluateCoolingGovernance(makeDraft({ observationTime: "22:39" }), existing);
    expect(report.hasSignals).toBe(true);
    expect(report.signals.map((s) => s.code)).toEqual(["short_interval", "same_day_duplicate_theme"]);
    expect(report.signals[0].message).toContain("11 分鐘");
    expect(report.signals[1].relatedGroupIds).toEqual(["GRP-20261204-2228"]);
  });

  it("triggers same_day_duplicate_theme when >=3 questions match even if groupTitle changed", () => {
    const sharedQuestions = [
      "從小峰的視角進行象徵性觀測，我在其生命中的個人獨特性呈現什麼特質？",
      "我曾經提供的情感支持與陪伴，在這段關係中具有什麼象徵價值？",
      "我們過往的共同經歷，對這段情感連結具有什麼象徵意義？",
      "不同問題四",
      "不同問題五",
    ];
    const existing = makeGroupRecords("G1", "2026-12-04", "10:00", "原標題", sharedQuestions);
    const draft = makeDraft({
      groupTitle: "改寫後的新標題",
      observationTime: "14:00",
      records: sharedQuestions.slice(0, 3).concat(["另一個問題四", "另一個問題五"]).map((q, idx) => ({
        id: `d-${idx + 1}`,
        questionOrder: idx + 1,
        questionText: q,
        cardName: "星星",
        normalizedCardName: "星星",
        orientation: "upright",
        orientationLabel: "正位",
        issues: [],
      })),
    });

    const report = evaluateCoolingGovernance(draft, existing);
    expect(report.hasSignals).toBe(true);
    expect(report.signals.map((s) => s.code)).toEqual(["same_day_duplicate_theme"]);
    expect(report.signals[0].label).toBe("同日 3 題重複");
  });

  it("does not trigger same-theme false positive for generic untitled titles", () => {
    const existing = makeGroupRecords("G1", "2026-12-04", "10:00", "一般五抽");
    const report = evaluateCoolingGovernance(
      makeDraft({ groupTitle: "一般五抽", observationTime: "14:00" }),
      existing,
    );
    expect(report.hasSignals).toBe(false);
  });
});
