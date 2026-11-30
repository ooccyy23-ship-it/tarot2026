import { describe, expect, it } from "vitest";
import {
  buildTarotGroupFromTimeAnalysis,
  extractTimeAnalysesFromTarotRecords,
  parseTimeAnalysisText,
} from "./parseTimeAnalysis";
import {
  calculateTimeAnalysisOverview,
  calculateWindowProgress,
  isOutcomeDateWithinWindow,
} from "./timeAnalysisCalculations";

const USER_SAMPLE = `一、T模型｜近期新緣時間觀測 
1.2026/11/21－12/20｜ 這段期間是否存在值得觀察的新對象相遇、認識或情感互動條件？月亮逆位 
2.2026/12/21－2027/01/20｜ 這段期間是否存在讓我對小峰以外的男性產生心動、願意進一步了解的條件？權杖3正位 
3.2027/01/21－02/20｜ 這段期間是否存在與新對象形成雙向互動、持續發展的條件？聖杯騎士正位 
4.備用牌：權杖2逆位 
5.備用牌：星幣6正位   

2026/11/20 23:44`;

describe("parseTimeAnalysisText & calculations", () => {
  it("parses the user's exact T-model paste format with cross-year dates and reserve isolation", () => {
    const result = parseTimeAnalysisText(USER_SAMPLE, new Date("2026-11-29T12:00:00+08:00"));
    expect(result.issues.filter((i) => i.severity === "error")).toHaveLength(0);
    expect(result.windowContinuity).toBe("continuous");
    expect(result.hasDuplicateCards).toBe(false);
    expect(result.record).not.toBeNull();

    const rec = result.record!;
    expect(rec.groupId).toBe("GRP-20261120-2344");
    expect(rec.spreadType).toBe("three_window");
    expect(rec.observationDate).toBe("2026-11-20");
    expect(rec.observationTime).toBe("23:44");
    expect(rec.windows).toHaveLength(3);
    expect(rec.reserveCards).toHaveLength(2);

    expect(rec.windows[0]).toMatchObject({
      startDate: "2026-11-21",
      endDate: "2026-12-20",
      normalizedCardName: "月亮",
      orientation: "reversed",
    });
    expect(rec.windows[1]).toMatchObject({
      startDate: "2026-12-21",
      endDate: "2027-01-20",
      normalizedCardName: "權杖3",
      orientation: "upright",
    });
    expect(rec.windows[2]).toMatchObject({
      startDate: "2027-01-21",
      endDate: "2027-02-20",
      normalizedCardName: "聖杯騎士",
      orientation: "upright",
    });
    expect(rec.reserveCards.map((c) => `${c.normalizedCardName}${c.orientationLabel}`)).toEqual([
      "權杖2逆位",
      "星幣6正位",
    ]);

    const group = buildTarotGroupFromTimeAnalysis(rec);
    expect(group.records).toHaveLength(5);
    expect(group.records[3].questionText).toContain("備用牌");
    expect(group.records[4].normalizedCardName).toBe("星幣6");

    // Round-trip auto-detection from standard tarotRecords
    const extracted = extractTimeAnalysesFromTarotRecords(group.records);
    expect(extracted).toHaveLength(1);
    expect(extracted[0].windows).toHaveLength(3);
    expect(extracted[0].reserveCards).toHaveLength(2);
  });

  it("rejects overlapping windows and computes progress & boundary guards accurately", () => {
    const overlapped = `一、T模型｜重疊測試
1.2026/11/21－12/25｜ 問題一？月亮逆位
2.2026/12/20－2027/01/20｜ 問題二？權杖3正位
3.2027/01/21－02/20｜ 問題三？聖杯騎士正位
4.備用牌：權杖2逆位
5.備用牌：星幣6正位
2026/11/20 23:44`;

    const bad = parseTimeAnalysisText(overlapped);
    expect(bad.windowContinuity).toBe("overlapped");
    expect(bad.record).toBeNull();

    const parsed = parseTimeAnalysisText(USER_SAMPLE).record!;
    const p1 = calculateWindowProgress(parsed.windows[0], new Date("2026-11-29T12:00:00+08:00"));
    expect(p1.status).toBe("active");
    expect(p1.remainingDays).toBe(21);

    const overview = calculateTimeAnalysisOverview([parsed], new Date("2026-11-29T12:00:00+08:00"));
    expect(overview.activeWindows).toBe(1);
    expect(overview.upcomingWindows).toBe(2);
    expect(overview.mainCardCount).toBe(3);
    expect(overview.reserveCardCount).toBe(2);

    expect(isOutcomeDateWithinWindow("2026-12-15", "2026-11-21", "2026-12-20")).toBe(true);
    expect(isOutcomeDateWithinWindow("2026-12-21", "2026-11-21", "2026-12-20")).toBe(false);
  });

  it("supports ROC calendar years (e.g. 116 -> 2027) in time windows", () => {
    const rocSample = `一、T模型｜民國年時間窗口測試
1.116/1/13－1/27｜15天？星幣8正位
2.116/1/28－2/11｜15天？聖杯1逆位
3.116/2/12－2/26｜15天？星幣10正位
4.116/2/27－3/12｜14天？寶劍5正位
5.綜合上述時間窗口的關鍵條件？太陽正位
2026/11/30 01:16`;

    const result = parseTimeAnalysisText(rocSample);
    expect(result.issues.filter((i) => i.severity === "error")).toHaveLength(0);
    expect(result.windowContinuity).toBe("continuous");
    expect(result.record?.windows[0]).toMatchObject({ startDate: "2027-01-13", endDate: "2027-01-27" });
    expect(result.record?.windows[3]).toMatchObject({ startDate: "2027-02-27", endDate: "2027-03-12" });
  });
});
