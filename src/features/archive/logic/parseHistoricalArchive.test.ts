import { describe, expect, it } from "vitest";
import { parseHistoricalArchiveCsv, parseHistoricalArchiveMatrix } from "./parseHistoricalArchive";
import { formatExcelSerialDateTime } from "./readXlsxRows";

describe("parseHistoricalArchive", () => {
  it("converts Excel serial datetime accurately to YYYY-MM-DD HH:MM:SS", () => {
    // 46071.089583333334 -> 2026-02-18 02:09:00
    expect(formatExcelSerialDateTime(46071.089583333334)).toBe("2026-02-18 02:09:00");
    expect(formatExcelSerialDateTime(46071.099305555559)).toBe("2026-02-18 02:23:00");
  });

  it("parses early interpretation CSV format, normalizes aliases and spaces, and preserves meanings", () => {
    const csv = [
      "\uFEFF序號,觀測時間,觀測組別,牌名,狀態分布,現實理論意義",
      "1,2026-02-18 02:09:00,組別一：測試主題,女教皇,正位,\"【沉穩觀察】 內在保持冷靜，先看清情勢再決定。\"",
      "2,2026-02-18 02:09:00,組別一：測試主題,寶劍 7,逆位,\"【放下迴避】 願意誠實面對原本閃避的議題。\"",
      "3,2026-02-18 02:09:00,組別一：測試主題,星幣 10,正位,\"【結構穩定】 基礎條件趨於完整。\"",
      "4,2026-02-18 02:09:00,組別一：測試主題,聖杯 3,逆位,\"【邊界重整】 暫時退回個人空間調整節奏。\"",
      "5,2026-02-18 02:09:00,組別一：測試主題,權杖 8,正位,\"【訊號推進】 短期內容易出現快速互動。\"",
      ",,,,,",
    ].join("\r\n");

    const parsed = parseHistoricalArchiveCsv(csv, "arc-early");
    expect(parsed.format).toBe("early_interpretation");
    expect(parsed.groupCount).toBe(1);
    expect(parsed.recordCount).toBe(5);
    expect(parsed.dateFrom).toBe("2026-02-18");
    expect(parsed.dateTo).toBe("2026-02-18");
    expect(parsed.hasInterpretations).toBe(true);
    expect(parsed.records[0]).toMatchObject({
      normalizedCardName: "女祭司",
      orientation: "upright",
      questionOrder: 1,
      questionText: "第 1 牌位｜沉穩觀察",
      archiveSetId: "arc-early",
    });
    expect(parsed.records[0].interpretation).toContain("內在保持冷靜");
    expect(parsed.records[1]).toMatchObject({
      normalizedCardName: "寶劍7",
      orientation: "reversed",
      questionOrder: 2,
    });
  });

  it("parses xlsx-derived matrix with Excel serial dates and skips trailing blank rows", () => {
    const matrix: string[][] = [
      ["序號", "觀測時間", "觀測組別", "牌名", "狀態分布", "現實理論意義"],
      ["1", "46071.089583333334", "第一組測試", "女教皇", "正位", "【高位定力】 測試解讀內容一"],
      ["2", "46071.089583333334", "第一組測試", "寶劍 7", "逆位", "【放棄逃避】 測試解讀內容二"],
      ["", "", "", "", "", ""],
    ];

    const parsed = parseHistoricalArchiveMatrix(matrix, "arc-xlsx");
    expect(parsed.recordCount).toBe(2);
    expect(parsed.groupCount).toBe(1);
    expect(parsed.records[0].observationDate).toBe("2026-02-18");
    expect(parsed.records[0].observationTime).toBe("02:09");
    expect(parsed.records[1].normalizedCardName).toBe("寶劍7");
  });

  it("parses standard exported CSV format cleanly", () => {
    const csv = [
      "id,groupId,recordType,observationCode,observationDate,observationTime,observationDateTime,groupTitle,questionOrder,questionText,cardName,arcanaType,suit,rank,orientation,orientationLabel,importSource,createdAt",
      '"GRP-20261130-0248-01","GRP-20261130-0248","questioned","","2026-11-30","02:48","2026-11-30T02:48:00","測試題組","1","第一題？","星幣10","minor","pentacles","10","upright","正位","manual_text","2026-11-30T08:48:59.864Z"',
    ].join("\n");

    const parsed = parseHistoricalArchiveCsv(csv, "arc-std");
    expect(parsed.format).toBe("standard_export");
    expect(parsed.recordCount).toBe(1);
    expect(parsed.groupCount).toBe(1);
    expect(parsed.records[0]).toMatchObject({
      groupId: "GRP-20261130-0248",
      observationDate: "2026-11-30",
      normalizedCardName: "星幣10",
      orientation: "upright",
    });
  });
});
