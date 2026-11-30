import type { TimeAnalysisDrawPrefill } from "../storage/timeAnalysisDraftStorage";

export type TimeAnalysisDraftPresetId =
  | "three_30d_plus_2_reserve"
  | "four_15d_plus_summary"
  | "five_14d"
  | "five_condition";

export type TimeAnalysisDraftPreset = {
  id: TimeAnalysisDraftPresetId;
  label: string;
  description: string;
};

export const TIME_ANALYSIS_DRAFT_PRESETS: TimeAnalysisDraftPreset[] = [
  {
    id: "three_30d_plus_2_reserve",
    label: "3 窗口（各 30 天）＋ 2 備用牌",
    description: "最常用結構：從抽牌隔日起自動切出 3 段連續 30 天窗口，第 4、5 張隔離為備用牌。",
  },
  {
    id: "four_15d_plus_summary",
    label: "4 窗口（各 15 天）＋ 第 5 題綜合條件",
    description: "適合近兩個月節奏觀測：前 4 張對應 4 段連續 15 天窗口，第 5 張作為整體現實條件。",
  },
  {
    id: "five_14d",
    label: "5 窗口（各 14 天雙週）",
    description: "五張皆為連續 14 天時間窗口，無備用牌。",
  },
  {
    id: "five_condition",
    label: "五題條件型（無固定日期）",
    description: "不指定日曆區間，五張牌各自對應不同現實條件或推展節點。",
  },
];

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function addDays(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + delta));
  return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`;
}

function formatWindowSpan(startKey: string, endKey: string): string {
  const startYear = startKey.slice(0, 4);
  const endYear = endKey.slice(0, 4);
  const startSlash = startKey.replace(/-/g, "/");
  const endPart = startYear === endYear ? endKey.slice(5).replace(/-/g, "/") : endKey.replace(/-/g, "/");
  return `${startSlash}－${endPart}`;
}

function buildConsecutiveWindows(anchorDateKey: string, count: number, daysPerWindow: number): Array<{ start: string; end: string }> {
  const result: Array<{ start: string; end: string }> = [];
  let cursor = addDays(anchorDateKey, 1);
  for (let i = 0; i < count; i += 1) {
    const start = cursor;
    const end = addDays(start, daysPerWindow - 1);
    result.push({ start, end });
    cursor = addDays(end, 1);
  }
  return result;
}

export function buildTimeAnalysisDraftText(
  prefill: Pick<TimeAnalysisDrawPrefill, "observationDate" | "drawTime" | "cards">,
  preset: TimeAnalysisDraftPresetId = "three_30d_plus_2_reserve",
): string {
  const ordered = [...prefill.cards].sort((a, b) => a.position - b.position);
  const dateDisplay = prefill.observationDate.replace(/-/g, "/");
  const cardText = (idx: number) => `${ordered[idx].cardName}${ordered[idx].orientationLabel}`;

  if (preset === "three_30d_plus_2_reserve") {
    const spans = buildConsecutiveWindows(prefill.observationDate, 3, 30);
    return [
      "T模型｜三窗口時間觀測（可修改標題）",
      `1.${formatWindowSpan(spans[0].start, spans[0].end)}｜第一時間窗口觀察條件？${cardText(0)}`,
      `2.${formatWindowSpan(spans[1].start, spans[1].end)}｜第二時間窗口觀察條件？${cardText(1)}`,
      `3.${formatWindowSpan(spans[2].start, spans[2].end)}｜第三時間窗口觀察條件？${cardText(2)}`,
      `4.備用牌：${cardText(3)}`,
      `5.備用牌：${cardText(4)}`,
      "",
      `${dateDisplay} ${prefill.drawTime}`,
    ].join("\n");
  }

  if (preset === "four_15d_plus_summary") {
    const spans = buildConsecutiveWindows(prefill.observationDate, 4, 15);
    return [
      "T模型｜四窗口（15日）時間觀測（可修改標題）",
      `1.${formatWindowSpan(spans[0].start, spans[0].end)}｜15天？${cardText(0)}`,
      `2.${formatWindowSpan(spans[1].start, spans[1].end)}｜15天？${cardText(1)}`,
      `3.${formatWindowSpan(spans[2].start, spans[2].end)}｜15天？${cardText(2)}`,
      `4.${formatWindowSpan(spans[3].start, spans[3].end)}｜15天？${cardText(3)}`,
      `5.綜合上述時間窗口，最關鍵的現實條件是什麼？${cardText(4)}`,
      "",
      `${dateDisplay} ${prefill.drawTime}`,
    ].join("\n");
  }

  if (preset === "five_14d") {
    const spans = buildConsecutiveWindows(prefill.observationDate, 5, 14);
    return [
      "T模型｜五窗口（雙週）時間觀測（可修改標題）",
      `1.${formatWindowSpan(spans[0].start, spans[0].end)}｜第一窗口觀察條件？${cardText(0)}`,
      `2.${formatWindowSpan(spans[1].start, spans[1].end)}｜第二窗口觀察條件？${cardText(1)}`,
      `3.${formatWindowSpan(spans[2].start, spans[2].end)}｜第三窗口觀察條件？${cardText(2)}`,
      `4.${formatWindowSpan(spans[3].start, spans[3].end)}｜第四窗口觀察條件？${cardText(3)}`,
      `5.${formatWindowSpan(spans[4].start, spans[4].end)}｜第五窗口觀察條件？${cardText(4)}`,
      "",
      `${dateDisplay} ${prefill.drawTime}`,
    ].join("\n");
  }

  return [
    "T模型｜五題條件觀測（可修改標題）",
    `1.條件一？${cardText(0)}`,
    `2.條件二？${cardText(1)}`,
    `3.條件三？${cardText(2)}`,
    `4.條件四？${cardText(3)}`,
    `5.綜合關鍵現實條件？${cardText(4)}`,
    "",
    `${dateDisplay} ${prefill.drawTime}`,
  ].join("\n");
}
