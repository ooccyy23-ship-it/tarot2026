import { getTaipeiDateKey } from "../../records/logic/tarotRecordDailyStatistics";
import {
  TIME_OUTCOME_LABELS,
  type TimeAnalysisRecord,
  type TimeAnalysisWindowItem,
  type TimeOutcomeCode,
  type TimeSymbolTag,
  type TimeWindowProgressStatus,
} from "../types/timeAnalysis";

export function isTimeAnalysisClosed(record: Pick<TimeAnalysisRecord, "windows">): boolean {
  return record.windows.length > 0 && record.windows.every((item) => Boolean(item.outcomeCode));
}

export function formatTimeAnalysisClosureReviewText(record: TimeAnalysisRecord): string {
  const lines: string[] = [];
  lines.push(`【時間塔羅結案覆盤】${record.title}`);
  lines.push(`抽牌時間：${record.observationDate.replace(/-/g, "/")} ${record.observationTime}｜編號：${record.groupId}`);
  lines.push("");
  record.windows.forEach((win, idx) => {
    const range = win.startDate && win.endDate
      ? `${win.startDate.replace(/-/g, "/")}–${win.endDate.replace(/-/g, "/")}`
      : "條件牌位";
    const outcome = win.outcomeCode ? TIME_OUTCOME_LABELS[win.outcomeCode] : "未填寫";
    const dateSuffix = win.outcomeDate ? `（檢核日 ${win.outcomeDate.replace(/-/g, "/")}）` : "";
    lines.push(
      `${String(idx + 1).padStart(2, "0")}. ${range}｜${win.normalizedCardName}（${win.orientationLabel}）→ ${outcome}${dateSuffix}`,
    );
    if (win.outcomeNote?.trim()) {
      lines.push(`    窗口備註：${win.outcomeNote.trim()}`);
    }
  });
  if (record.closureTags && record.closureTags.length > 0) {
    lines.push("");
    lines.push(`結案標記：${record.closureTags.join("、")}`);
  }
  if (record.closureNote?.trim()) {
    lines.push(`結案說明：${record.closureNote.trim()}`);
  }
  return lines.join("\n");
}

export type WindowProgressInfo = {
  status: TimeWindowProgressStatus;
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
  progressPercent: number;
};

export type TimeAnalysisOverviewSummary = {
  totalObservations: number;
  windowTypeCount: number;
  conditionalTypeCount: number;
  mainCardCount: number;
  reserveCardCount: number;
  activeWindows: number;
  upcomingWindows: number;
  dueWindows: number;
  closedWindows: number;
  symbolCounts: Array<{ tag: TimeSymbolTag; count: number; percentage: number }>;
  outcomeCounts: Record<Exclude<TimeOutcomeCode, "">, number>;
};

function parseUtcDate(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function calculateWindowProgress(
  windowItem: Pick<TimeAnalysisWindowItem, "startDate" | "endDate" | "outcomeCode">,
  now: Date = new Date(),
): WindowProgressInfo {
  if (!windowItem.startDate || !windowItem.endDate) {
    return {
      status: windowItem.outcomeCode ? "closed" : "conditional",
      totalDays: 0,
      elapsedDays: 0,
      remainingDays: 0,
      progressPercent: 0,
    };
  }

  const todayKey = getTaipeiDateKey(now);
  const startMs = parseUtcDate(windowItem.startDate);
  const endMs = parseUtcDate(windowItem.endDate);
  const todayMs = parseUtcDate(todayKey);
  const totalDays = Math.max(1, Math.round((endMs - startMs) / MS_PER_DAY) + 1);

  if (windowItem.outcomeCode) {
    return {
      status: "closed",
      totalDays,
      elapsedDays: totalDays,
      remainingDays: 0,
      progressPercent: 100,
    };
  }

  if (todayMs < startMs) {
    return {
      status: "upcoming",
      totalDays,
      elapsedDays: 0,
      remainingDays: totalDays,
      progressPercent: 0,
    };
  }

  if (todayMs > endMs) {
    return {
      status: "due",
      totalDays,
      elapsedDays: totalDays,
      remainingDays: 0,
      progressPercent: 100,
    };
  }

  const elapsedDays = Math.round((todayMs - startMs) / MS_PER_DAY) + 1;
  const remainingDays = Math.max(0, Math.round((endMs - todayMs) / MS_PER_DAY));
  const progressPercent = Math.min(100, Math.max(4, Math.round((elapsedDays / totalDays) * 100)));

  return {
    status: "active",
    totalDays,
    elapsedDays,
    remainingDays,
    progressPercent,
  };
}

export function isOutcomeDateWithinWindow(
  outcomeDate: string | undefined,
  startDate: string | undefined,
  endDate: string | undefined,
): boolean {
  if (!outcomeDate || !startDate || !endDate) return true;
  return outcomeDate >= startDate && outcomeDate <= endDate;
}

export function calculateTimeAnalysisOverview(
  records: TimeAnalysisRecord[],
  now: Date = new Date(),
): TimeAnalysisOverviewSummary {
  let windowTypeCount = 0;
  let conditionalTypeCount = 0;
  let mainCardCount = 0;
  let reserveCardCount = 0;
  let activeWindows = 0;
  let upcomingWindows = 0;
  let dueWindows = 0;
  let closedWindows = 0;

  const tagCounts: Record<TimeSymbolTag, number> = {
    action_communication: 0,
    emotion: 0,
    life_arrangement: 0,
    commitment: 0,
    obstacle_ending: 0,
  };
  const outcomeCounts: Record<Exclude<TimeOutcomeCode, "">, number> = {
    C: 0,
    M: 0,
    R: 0,
    N: 0,
    U: 0,
  };

  for (const record of records) {
    const hasDates = record.windows.some((item) => item.startDate && item.endDate);
    if (hasDates) windowTypeCount += 1;
    else conditionalTypeCount += 1;

    mainCardCount += record.windows.length;
    reserveCardCount += record.reserveCards.length;

    for (const item of record.windows) {
      const progress = calculateWindowProgress(item, now);
      if (progress.status === "active") activeWindows += 1;
      else if (progress.status === "upcoming") upcomingWindows += 1;
      else if (progress.status === "due") dueWindows += 1;
      else if (progress.status === "closed") closedWindows += 1;

      for (const tag of item.symbolTags) {
        if (tag in tagCounts) tagCounts[tag] += 1;
      }
      if (item.outcomeCode && item.outcomeCode in outcomeCounts) {
        outcomeCounts[item.outcomeCode] += 1;
      }
    }
  }

  const symbolCounts = (Object.entries(tagCounts) as Array<[TimeSymbolTag, number]>)
    .map(([tag, count]) => ({
      tag,
      count,
      percentage: mainCardCount === 0 ? 0 : Math.round((count / mainCardCount) * 1000) / 10,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    totalObservations: records.length,
    windowTypeCount,
    conditionalTypeCount,
    mainCardCount,
    reserveCardCount,
    activeWindows,
    upcomingWindows,
    dueWindows,
    closedWindows,
    symbolCounts,
    outcomeCounts,
  };
}
