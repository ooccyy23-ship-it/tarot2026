import { getTarotCardMetadata } from "../../../data/tarotCardCatalog";
import { TREND_CONSTRUCT_BY_ID } from "../../trends/constants/constructTaxonomy";
import { CARD_CONSTRUCT_BY_NAME } from "../../trends/data/cardConstructMap";
import type { TrendConstructId } from "../../trends/types/trendAnalysis";
import type { TimeAnalysisRecord, TimeOutcomeCode } from "../../timeAnalysis/types/timeAnalysis";
import type { ParsedTarotRecord } from "../types/tarotRecord";
import {
  getQuestionRoleSortOrder,
  getQuestionRoleSubtitle,
  getQuestionRoleTone,
  parseQuestionRoleTag,
  type QuestionRoleTone,
} from "./questionRoleTag";

export type RoleConstructHit = {
  constructId: TrendConstructId;
  label: string;
  color: string;
  count: number;
  sharePct: number;
};

export type RoleTagConstructSummary = {
  roleTag: string;
  roleSubtitle: string;
  roleTone: QuestionRoleTone;
  sampleLabels: string[];
  totalCards: number;
  groupCount: number;
  uprightCount: number;
  reversedCount: number;
  uprightRatePct: number;
  majorCount: number;
  minorCount: number;
  majorRatePct: number;
  topConstructs: RoleConstructHit[];
};

export type RoleTagCalibrationResult = {
  taggedCardCount: number;
  taggedGroupCount: number;
  roles: RoleTagConstructSummary[];
};

export type OutcomeBucketMetrics = {
  verifiedCount: number;
  decisiveCount: number;
  eventOccurredCount: number;
  noEventCount: number;
  unconfirmedCount: number;
  eventRatePct: number | null;
};

export type TimeRealityCalibrationResult = {
  totalAnalyses: number;
  totalWindows: number;
  totalVerified: number;
  pendingWindows: number;
  isSmallSample: boolean;
  counts: Record<Exclude<TimeOutcomeCode, "">, number>;
  sharesPct: Record<Exclude<TimeOutcomeCode, "">, number>;
  eventOccurredCount: number;
  eventOccurredRatePct: number | null;
  noEventRatePct: number | null;
  unconfirmedRatePct: number | null;
  byOrientation: {
    upright: OutcomeBucketMetrics;
    reversed: OutcomeBucketMetrics;
  };
  byArcana: {
    major: OutcomeBucketMetrics;
    minor: OutcomeBucketMetrics;
  };
};

export function calculateRoleTagConstructSummary(records: ParsedTarotRecord[]): RoleTagCalibrationResult {
  const byRole = new Map<string, ParsedTarotRecord[]>();
  const labelsByRole = new Map<string, Set<string>>();
  const taggedGroups = new Set<string>();
  let taggedCardCount = 0;

  records.forEach((record) => {
    if (record.recordType === "open_observation") return;
    const parsed = parseQuestionRoleTag(record.questionText);
    if (!parsed.roleTag) return;
    taggedCardCount += 1;
    taggedGroups.add(record.groupId);
    const list = byRole.get(parsed.roleTag) ?? [];
    list.push(record);
    byRole.set(parsed.roleTag, list);
    if (parsed.displayLabel) {
      const labelSet = labelsByRole.get(parsed.roleTag) ?? new Set<string>();
      labelSet.add(parsed.displayLabel);
      labelsByRole.set(parsed.roleTag, labelSet);
    }
  });

  const roles: RoleTagConstructSummary[] = [...byRole.entries()].map(([roleTag, roleRecords]) => {
    const totalCards = roleRecords.length;
    const uprightCount = roleRecords.filter((r) => r.orientation === "upright").length;
    const reversedCount = totalCards - uprightCount;
    const majorCount = roleRecords.filter((r) => r.arcanaType === "major").length;
    const minorCount = totalCards - majorCount;
    const groupCount = new Set(roleRecords.map((r) => r.groupId)).size;

    const constructCounts = new Map<TrendConstructId, number>();
    let mappedCount = 0;
    roleRecords.forEach((record) => {
      const cat = CARD_CONSTRUCT_BY_NAME[record.normalizedCardName]?.category;
      if (cat && cat !== "UNASSIGNED") {
        mappedCount += 1;
        constructCounts.set(cat, (constructCounts.get(cat) ?? 0) + 1);
      }
    });

    const topConstructs: RoleConstructHit[] = [...constructCounts.entries()]
      .sort((a, b) => b[1] - a[1] || TREND_CONSTRUCT_BY_ID[a[0]].order - TREND_CONSTRUCT_BY_ID[b[0]].order)
      .slice(0, 3)
      .map(([constructId, count]) => ({
        constructId,
        label: TREND_CONSTRUCT_BY_ID[constructId].label,
        color: TREND_CONSTRUCT_BY_ID[constructId].color,
        count,
        sharePct: mappedCount > 0 ? Number(((count / mappedCount) * 100).toFixed(1)) : 0,
      }));

    return {
      roleTag,
      roleSubtitle: getQuestionRoleSubtitle(roleTag),
      roleTone: getQuestionRoleTone(roleTag),
      sampleLabels: [...(labelsByRole.get(roleTag) ?? [])].slice(0, 4),
      totalCards,
      groupCount,
      uprightCount,
      reversedCount,
      uprightRatePct: totalCards > 0 ? Number(((uprightCount / totalCards) * 100).toFixed(1)) : 0,
      majorCount,
      minorCount,
      majorRatePct: totalCards > 0 ? Number(((majorCount / totalCards) * 100).toFixed(1)) : 0,
      topConstructs,
    };
  }).sort((left, right) =>
    getQuestionRoleSortOrder(left.roleTag) - getQuestionRoleSortOrder(right.roleTag)
    || right.totalCards - left.totalCards
    || left.roleTag.localeCompare(right.roleTag));

  return {
    taggedCardCount,
    taggedGroupCount: taggedGroups.size,
    roles,
  };
}

function emptyBucket(): OutcomeBucketMetrics {
  return {
    verifiedCount: 0,
    decisiveCount: 0,
    eventOccurredCount: 0,
    noEventCount: 0,
    unconfirmedCount: 0,
    eventRatePct: null,
  };
}

function pushOutcome(bucket: OutcomeBucketMetrics, code: Exclude<TimeOutcomeCode, "">): void {
  bucket.verifiedCount += 1;
  if (code === "U") {
    bucket.unconfirmedCount += 1;
  } else {
    bucket.decisiveCount += 1;
    if (code === "N") bucket.noEventCount += 1;
    else bucket.eventOccurredCount += 1;
  }
}

function finalizeBucket(bucket: OutcomeBucketMetrics): OutcomeBucketMetrics {
  return {
    ...bucket,
    eventRatePct: bucket.decisiveCount > 0
      ? Number(((bucket.eventOccurredCount / bucket.decisiveCount) * 100).toFixed(1))
      : null,
  };
}

export function calculateTimeRealityCalibration(analyses: TimeAnalysisRecord[]): TimeRealityCalibrationResult {
  const counts: Record<Exclude<TimeOutcomeCode, "">, number> = {
    C: 0,
    M: 0,
    R: 0,
    N: 0,
    U: 0,
  };
  let totalWindows = 0;
  let totalVerified = 0;
  let pendingWindows = 0;

  const upright = emptyBucket();
  const reversed = emptyBucket();
  const major = emptyBucket();
  const minor = emptyBucket();

  analyses.forEach((analysis) => {
    analysis.windows.forEach((win) => {
      totalWindows += 1;
      const code = win.outcomeCode;
      if (code !== "C" && code !== "M" && code !== "R" && code !== "N" && code !== "U") {
        pendingWindows += 1;
        return;
      }
      totalVerified += 1;
      counts[code] += 1;

      if (win.orientation === "upright") pushOutcome(upright, code);
      else pushOutcome(reversed, code);

      const meta = getTarotCardMetadata(win.normalizedCardName || win.cardName);
      if (meta?.arcanaType === "major") pushOutcome(major, code);
      else pushOutcome(minor, code);
    });
  });

  const sharesPct: Record<Exclude<TimeOutcomeCode, "">, number> = {
    C: totalVerified > 0 ? Number(((counts.C / totalVerified) * 100).toFixed(1)) : 0,
    M: totalVerified > 0 ? Number(((counts.M / totalVerified) * 100).toFixed(1)) : 0,
    R: totalVerified > 0 ? Number(((counts.R / totalVerified) * 100).toFixed(1)) : 0,
    N: totalVerified > 0 ? Number(((counts.N / totalVerified) * 100).toFixed(1)) : 0,
    U: totalVerified > 0 ? Number(((counts.U / totalVerified) * 100).toFixed(1)) : 0,
  };

  const eventOccurredCount = counts.C + counts.M + counts.R;

  return {
    totalAnalyses: analyses.length,
    totalWindows,
    totalVerified,
    pendingWindows,
    isSmallSample: totalVerified < 10,
    counts,
    sharesPct,
    eventOccurredCount,
    eventOccurredRatePct: totalVerified > 0 ? Number(((eventOccurredCount / totalVerified) * 100).toFixed(1)) : null,
    noEventRatePct: totalVerified > 0 ? Number(((counts.N / totalVerified) * 100).toFixed(1)) : null,
    unconfirmedRatePct: totalVerified > 0 ? Number(((counts.U / totalVerified) * 100).toFixed(1)) : null,
    byOrientation: {
      upright: finalizeBucket(upright),
      reversed: finalizeBucket(reversed),
    },
    byArcana: {
      major: finalizeBucket(major),
      minor: finalizeBucket(minor),
    },
  };
}
