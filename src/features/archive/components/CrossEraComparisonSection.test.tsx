import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import type { ArchiveSettings } from "../types/archive";
import { CrossEraComparisonSection } from "./CrossEraComparisonSection";

const settingsWithCutoff: ArchiveSettings = {
  schemaVersion: 1,
  cutoffEnabled: true,
  legacyCutoffDate: "2026-11-30",
  activeEraStartDate: "2026-12-01",
  activeEraLabel: "本期塔羅觀測資料",
  legacyEraLabel: "第 2 期舊公式",
  archivedSets: [],
  updatedAt: "2026-12-05T00:00:00.000Z",
};

const sampleRecords: ParsedTarotRecord[] = [
  {
    id: "r1",
    groupId: "G1",
    observationDate: "2026-11-20",
    observationTime: "10:00",
    observationDateTime: "2026-11-20 10:00",
    groupTitle: "舊期測試",
    questionOrder: 1,
    questionText: "問題一",
    cardName: "愚者",
    normalizedCardName: "愚者",
    arcanaType: "major",
    suit: "major",
    rank: "0",
    orientation: "upright",
    orientationLabel: "正位",
    createdAt: "2026-11-20T02:00:00.000Z",
  },
  {
    id: "r2",
    groupId: "G2",
    observationDate: "2026-12-04",
    observationTime: "10:00",
    observationDateTime: "2026-12-04 10:00",
    groupTitle: "新期測試",
    questionOrder: 1,
    questionText: "問題一",
    cardName: "太陽",
    normalizedCardName: "太陽",
    arcanaType: "major",
    suit: "major",
    rank: "19",
    orientation: "upright",
    orientationLabel: "正位",
    createdAt: "2026-12-04T02:00:00.000Z",
  },
];

describe("CrossEraComparisonSection", () => {
  it("stays collapsed by default when embedded and renders expanded immediately in standalone mode", () => {
    const embeddedHtml = renderToStaticMarkup(
      <CrossEraComparisonSection firestoreRecords={sampleRecords} settings={settingsWithCutoff} />,
    );
    expect(embeddedHtml).toContain("展開跨紀元並排對照");
    expect(embeddedHtml).not.toContain("一、各期規模、正逆位與 78 張牌均勻度檢定");

    const standaloneHtml = renderToStaticMarkup(
      <CrossEraComparisonSection firestoreRecords={sampleRecords} settings={settingsWithCutoff} standalone />,
    );
    expect(standaloneHtml).toContain("is-standalone");
    expect(standaloneHtml).toContain("一、各期規模、正逆位與 78 張牌均勻度檢定");
    expect(standaloneHtml).toContain("三、各紀元 Top 10 高頻牌並排");
    expect(standaloneHtml).toContain("2026/07–11 舊公式時期");
    expect(standaloneHtml).not.toContain("展開跨紀元並排對照");
  });
});
