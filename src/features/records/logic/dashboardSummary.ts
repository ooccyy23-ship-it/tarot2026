import { TREND_CONSTRUCT_BY_ID } from "../../trends/constants/constructTaxonomy";
import { calculateTrendAnalysis } from "../../trends/logic/trendAnalysis";
import type {
  ParsedTarotRecord,
  TarotOrientation,
  TarotOrientationLabel,
  TarotRecordImportSource,
  TarotRecordType,
} from "../types/tarotRecord";
import { sortTarotRecordsNewest } from "./tarotRecordCollection";
import { buildRecentDailySummary, type RecentDailySummary } from "./tarotRecordDailyStatistics";

export type DashboardLatestObservation = {
  groupId: string;
  title: string;
  recordType: TarotRecordType;
  importSource?: TarotRecordImportSource;
  observationDate: string;
  observationTime: string;
  cards: Array<{
    position: number;
    cardName: string;
    orientation: TarotOrientation;
    orientationLabel: TarotOrientationLabel;
  }>;
};

export type DashboardTopConstruct = {
  label: string;
  share: number;
  periodLabel: string;
};

export type DashboardSummary = {
  totalRecords: number;
  totalGroups: number;
  dateFrom: string;
  dateTo: string;
  uprightPercentage: number;
  reversedPercentage: number;
  recentSevenDay: RecentDailySummary;
  topConstruct: DashboardTopConstruct | null;
  latestObservation: DashboardLatestObservation | null;
};

function shortDate(dateKey: string): string {
  const [, month = "", day = ""] = dateKey.split("-");
  return month && day ? `${month}/${day}` : dateKey;
}

export function buildDashboardSummary(
  records: ParsedTarotRecord[],
  now: Date = new Date(),
): DashboardSummary {
  const totalRecords = records.length;
  const totalGroups = new Set(records.map((record) => record.groupId)).size;
  const dates = records.map((record) => record.observationDate).filter(Boolean).sort();
  const dateFrom = dates[0] ?? "";
  const dateTo = dates[dates.length - 1] ?? "";
  const uprightCount = records.filter((record) => record.orientation === "upright").length;
  const reversedCount = records.filter((record) => record.orientation === "reversed").length;
  const uprightPercentage = totalRecords === 0 ? 0 : Math.round((uprightCount / totalRecords) * 1000) / 10;
  const reversedPercentage = totalRecords === 0 ? 0 : Math.round((reversedCount / totalRecords) * 1000) / 10;
  const recentSevenDay = buildRecentDailySummary(records, now);

  let topConstruct: DashboardTopConstruct | null = null;
  if (totalRecords > 0 && dateFrom && dateTo) {
    const trend = calculateTrendAnalysis(records, dateFrom, dateTo);
    const currentTop = trend.summary.currentTop;
    const latestPeriod = trend.periods[trend.periods.length - 1];
    if (currentTop && latestPeriod) {
      topConstruct = {
        label: currentTop.ids.map((id) => TREND_CONSTRUCT_BY_ID[id].label).join(" / "),
        share: currentTop.share,
        periodLabel: `${shortDate(latestPeriod.periodStart)}–${shortDate(latestPeriod.periodEnd)}`,
      };
    }
  }

  let latestObservation: DashboardLatestObservation | null = null;
  if (totalRecords > 0) {
    const newestFirst = sortTarotRecordsNewest(records);
    const latestGroupId = newestFirst[0].groupId;
    const groupCards = records
      .filter((record) => record.groupId === latestGroupId)
      .sort((left, right) => (left.position ?? left.questionOrder) - (right.position ?? right.questionOrder));
    const head = groupCards[0];
    if (head) {
      const recordType: TarotRecordType = head.recordType === "open_observation" ? "open_observation" : "questioned";
      latestObservation = {
        groupId: latestGroupId,
        title: recordType === "open_observation" ? head.observationCode ?? latestGroupId : head.groupTitle,
        recordType,
        importSource: head.importSource,
        observationDate: head.observationDate,
        observationTime: head.observationTime,
        cards: groupCards.map((card) => ({
          position: card.position ?? card.questionOrder,
          cardName: card.cardName,
          orientation: card.orientation,
          orientationLabel: card.orientationLabel,
        })),
      };
    }
  }

  return {
    totalRecords,
    totalGroups,
    dateFrom,
    dateTo,
    uprightPercentage,
    reversedPercentage,
    recentSevenDay,
    topConstruct,
    latestObservation,
  };
}
