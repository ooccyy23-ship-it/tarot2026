import { tarotCardCatalog } from "../../../data/tarotCardCatalog";
import { calculateOrientationFairness } from "../../records/logic/orientationFairness";
import type { ParsedTarotRecord, TarotSuit } from "../../records/types/tarotRecord";
import { TREND_CONSTRUCTS } from "../../trends/constants/constructTaxonomy";
import { CARD_CONSTRUCT_BY_NAME } from "../../trends/data/cardConstructMap";
import type { TrendConstructId } from "../../trends/types/trendAnalysis";
import type { ArchiveEraSelection } from "../types/archive";

// Unused type helper cleanup not needed — clean imports below.
export type UniformityStatus = "insufficient" | "uniform" | "mild_skew" | "skewed";

export type EraDatasetInput = {
  id: ArchiveEraSelection;
  label: string;
  shortLabel: string;
  records: ParsedTarotRecord[];
};

export type EraTopCardItem = {
  cardName: string;
  count: number;
  share: number; // %
  rank: number;
  ratioToExpected: number;
};

export type EraComparisonMetrics = {
  id: ArchiveEraSelection;
  label: string;
  shortLabel: string;
  groupCount: number;
  recordCount: number;
  uniqueCardCount: number;
  dateFrom: string;
  dateTo: string;
  uprightPercentage: number;
  reversedPercentage: number;
  orientationPValue: number;
  majorPercentage: number;
  minorPercentage: number;
  suitPercentages: Record<Exclude<TarotSuit, "major">, number>;
  suitMaxDeviationPp: number;
  chiSquare: number;
  uniformityPValue: number;
  uniformityStatus: UniformityStatus;
  cv: number;
  theoreticalCv: number;
  maxCardMultiple: number;
  topCards: EraTopCardItem[];
  cardMetricsByName: Record<string, EraTopCardItem>;
  constructShares: Record<TrendConstructId, number>;
  topConstructs: Array<{ id: TrendConstructId; label: string; color: string; share: number }>;
};

export type CrossEraCoreCard = {
  cardName: string;
  averageShare: number;
  averageRatio: number;
  topTenHits: number;
  perEra: Array<{
    eraId: ArchiveEraSelection;
    shortLabel: string;
    count: number;
    share: number;
    rank: number;
    ratioToExpected: number;
  }>;
};

export type CrossEraConstructRow = {
  id: TrendConstructId;
  label: string;
  color: string;
  sharesByEra: Record<string, number>;
  deltaLatestVsEarliestPp: number | null;
};

export type CrossEraComparisonReport = {
  eras: EraComparisonMetrics[];
  populatedEraCount: number;
  coreCards: CrossEraCoreCard[];
  constructRows: CrossEraConstructRow[];
};

const TOTAL_DECK_CARDS = 78;
const TOP_CARDS_LIMIT = 10;
const MINOR_SUITS: Array<Exclude<TarotSuit, "major">> = ["wands", "cups", "swords", "pentacles"];

export function formatCrossEraComparisonMeta(input: {
  id: ArchiveEraSelection;
  rawLabel: string;
  dateFrom?: string;
}): { label: string; sortRank: number } {
  const { id, rawLabel, dateFrom = "" } = input;
  const trimmed = rawLabel.trim();

  if (id === "active") {
    return { label: "本期塔羅觀測資料", sortRank: 50 };
  }

  const isNewFormula = /plan\s*b|新公式|重算/i.test(trimmed);
  const isPeriod1 = /第\s*1\s*期|02[–\-/]?03/.test(trimmed)
    || dateFrom.startsWith("2026-02")
    || dateFrom.startsWith("2026-03");
  const isPeriod2 = /第\s*2\s*期|07[–\-/]?11/.test(trimmed)
    || id === "legacy_firestore"
    || /^2026-(07|08|09|10|11)/.test(dateFrom);

  if (isNewFormula) {
    if (isPeriod1) return { label: "2026/02–03 新公式時期", sortRank: 30 };
    if (isPeriod2) return { label: "2026/07–11 新公式時期", sortRank: 40 };
    const cleaned = trimmed
      .replace(/^封存第\s*\d+\s*期\s*[｜|]\s*/, "")
      .replace(/Plan\s*B\s*重算對照/i, "新公式時期");
    return { label: cleaned || "新公式時期", sortRank: 45 };
  }

  if (isPeriod1) return { label: "2026/02–03 舊公式時期", sortRank: 10 };
  if (isPeriod2) return { label: "2026/07–11 舊公式時期", sortRank: 20 };

  const cleaned = trimmed
    .replace(/^封存第\s*\d+\s*期\s*[｜|]\s*/, "")
    .replace(/早期解讀時期/g, "舊公式時期");
  return { label: cleaned || trimmed, sortRank: 25 };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Abramowitz & Stegun 7.1.26 erfc approximation (error < 1.5e-7). */
function erfc(x: number): number {
  const absX = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * absX);
  const poly = t * (
    0.254829592
    + t * (
      -0.284496736
      + t * (
        1.421413741
        + t * (-1.453152027 + t * 1.061405429)
      )
    )
  );
  const res = poly * Math.exp(-absX * absX);
  return x >= 0 ? res : 2 - res;
}

/** Upper-tail p-value for Chi-Square with df degrees of freedom (Wilson-Hilferty approximation). */
export function chiSquareUpperTailPValue(chiSquare: number, df: number): number {
  if (df <= 0 || chiSquare <= 0) return 1;
  const k = 2 / (9 * df);
  const z = (Math.cbrt(chiSquare / df) - (1 - k)) / Math.sqrt(k);
  const p = 0.5 * erfc(z / Math.SQRT2);
  return Math.min(1, Math.max(0, p));
}

function evaluateEra(dataset: EraDatasetInput): EraComparisonMetrics {
  const { id, label, shortLabel, records } = dataset;
  const recordCount = records.length;
  const groupCount = new Set(records.map((r) => r.groupId)).size;
  const dates = records.map((r) => r.observationDate).filter(Boolean).sort();

  const countsByCard = new Map<string, number>();
  tarotCardCatalog.forEach((card) => countsByCard.set(card.name, 0));

  let majorCount = 0;
  let minorCount = 0;
  const suitCounts: Record<Exclude<TarotSuit, "major">, number> = {
    wands: 0,
    cups: 0,
    swords: 0,
    pentacles: 0,
  };
  const constructCounts: Record<TrendConstructId, number> = Object.fromEntries(
    TREND_CONSTRUCTS.map((item) => [item.id, 0]),
  ) as Record<TrendConstructId, number>;
  let mappedConstructTotal = 0;

  for (const record of records) {
    const name = record.normalizedCardName || record.cardName;
    countsByCard.set(name, (countsByCard.get(name) ?? 0) + 1);
    if (record.arcanaType === "major") {
      majorCount += 1;
    } else {
      minorCount += 1;
      if (record.suit !== "major" && record.suit in suitCounts) {
        suitCounts[record.suit] += 1;
      }
    }
    const mapping = CARD_CONSTRUCT_BY_NAME[name];
    if (mapping && mapping.category !== "UNASSIGNED") {
      constructCounts[mapping.category] += 1;
      mappedConstructTotal += 1;
    }
  }

  const uniqueCardCount = [...countsByCard.values()].filter((count) => count > 0).length;
  const fairness = calculateOrientationFairness(records);

  const majorPercentage = recordCount === 0 ? 0 : round1((majorCount / recordCount) * 100);
  const minorPercentage = recordCount === 0 ? 0 : round1((minorCount / recordCount) * 100);

  const suitPercentages = Object.fromEntries(
    MINOR_SUITS.map((suit) => [suit, minorCount === 0 ? 0 : round1((suitCounts[suit] / minorCount) * 100)]),
  ) as Record<Exclude<TarotSuit, "major">, number>;

  const suitMaxDeviationPp = minorCount === 0
    ? 0
    : round1(Math.max(...MINOR_SUITS.map((suit) => Math.abs(suitPercentages[suit] - 25))));

  // 78-card uniformity statistics
  const expected = recordCount / TOTAL_DECK_CARDS;
  let chiSquare = 0;
  let maxCount = 0;
  if (recordCount > 0) {
    for (const count of countsByCard.values()) {
      const diff = count - expected;
      chiSquare += (diff * diff) / expected;
      if (count > maxCount) maxCount = count;
    }
  }
  const uniformityPValue = recordCount >= TOTAL_DECK_CARDS * 2
    ? chiSquareUpperTailPValue(chiSquare, TOTAL_DECK_CARDS - 1)
    : 1;
  const uniformityStatus: UniformityStatus = recordCount < TOTAL_DECK_CARDS * 2
    ? "insufficient"
    : uniformityPValue < 0.005
      ? "skewed"
      : uniformityPValue < 0.05
        ? "mild_skew"
        : "uniform";
  const cv = recordCount === 0 ? 0 : round2(Math.sqrt(chiSquare / recordCount));
  const theoreticalCv = recordCount === 0 ? 0 : round2(Math.sqrt((TOTAL_DECK_CARDS - 1) / recordCount));
  const maxCardMultiple = expected === 0 ? 0 : round2(maxCount / expected);

  // Rank all 78 cards
  const rankedCards = tarotCardCatalog
    .map((card) => {
      const count = countsByCard.get(card.name) ?? 0;
      return {
        cardName: card.name,
        order: card.order,
        count,
        share: recordCount === 0 ? 0 : round2((count / recordCount) * 100),
        ratioToExpected: expected === 0 ? 0 : round2(count / expected),
      };
    })
    .sort((a, b) => (b.count - a.count) || (a.order - b.order));

  const cardMetricsByName: Record<string, EraTopCardItem> = {};
  const topCards: EraTopCardItem[] = [];
  rankedCards.forEach((item, index) => {
    const entry: EraTopCardItem = {
      cardName: item.cardName,
      count: item.count,
      share: item.share,
      rank: index + 1,
      ratioToExpected: item.ratioToExpected,
    };
    cardMetricsByName[item.cardName] = entry;
    if (index < TOP_CARDS_LIMIT && item.count > 0) topCards.push(entry);
  });

  const constructShares = Object.fromEntries(
    TREND_CONSTRUCTS.map((item) => [
      item.id,
      mappedConstructTotal === 0 ? 0 : round1((constructCounts[item.id] / mappedConstructTotal) * 100),
    ]),
  ) as Record<TrendConstructId, number>;

  const topConstructs = TREND_CONSTRUCTS
    .map((item) => ({
      id: item.id,
      label: item.label,
      color: item.color,
      share: constructShares[item.id],
    }))
    .sort((a, b) => b.share - a.share);

  return {
    id,
    label,
    shortLabel,
    groupCount,
    recordCount,
    uniqueCardCount,
    dateFrom: dates[0] ?? "",
    dateTo: dates[dates.length - 1] ?? "",
    uprightPercentage: fairness.uprightPercentage,
    reversedPercentage: fairness.reversedPercentage,
    orientationPValue: fairness.twoSidedPValue,
    majorPercentage,
    minorPercentage,
    suitPercentages,
    suitMaxDeviationPp,
    chiSquare: round1(chiSquare),
    uniformityPValue,
    uniformityStatus,
    cv,
    theoreticalCv,
    maxCardMultiple,
    topCards,
    cardMetricsByName,
    constructShares,
    topConstructs,
  };
}

export function buildCrossEraComparison(datasets: EraDatasetInput[]): CrossEraComparisonReport {
  const eras = datasets.map(evaluateEra);
  const populatedEras = eras.filter((era) => era.recordCount > 0);

  // Identify Cross-Era Core Cards across >= 2 populated eras
  const coreCards: CrossEraCoreCard[] = [];
  if (populatedEras.length >= 2) {
    for (const card of tarotCardCatalog) {
      const perEra = populatedEras.map((era) => {
        const metric = era.cardMetricsByName[card.name];
        return {
          eraId: era.id,
          shortLabel: era.shortLabel,
          count: metric.count,
          share: metric.share,
          rank: metric.rank,
          ratioToExpected: metric.ratioToExpected,
        };
      });

      const isConsistentlyElevated = perEra.every((item) => item.count > 0 && (item.rank <= 20 || item.ratioToExpected >= 1.2));
      if (!isConsistentlyElevated) continue;

      const averageShare = round2(perEra.reduce((sum, item) => sum + item.share, 0) / perEra.length);
      const averageRatio = round2(perEra.reduce((sum, item) => sum + item.ratioToExpected, 0) / perEra.length);
      const topTenHits = perEra.filter((item) => item.rank <= 10).length;

      coreCards.push({
        cardName: card.name,
        averageShare,
        averageRatio,
        topTenHits,
        perEra,
      });
    }

    coreCards.sort((a, b) => (b.topTenHits - a.topTenHits) || (b.averageRatio - a.averageRatio));
  }

  // Construct comparison rows across all eras
  const earliestPopulated = populatedEras[0];
  const latestPopulated = populatedEras.length >= 2 ? populatedEras[populatedEras.length - 1] : null;

  const constructRows: CrossEraConstructRow[] = TREND_CONSTRUCTS
    .map((item) => {
      const sharesByEra: Record<string, number> = {};
      eras.forEach((era) => {
        sharesByEra[era.id] = era.constructShares[item.id];
      });
      const deltaLatestVsEarliestPp = earliestPopulated && latestPopulated
        ? round1(latestPopulated.constructShares[item.id] - earliestPopulated.constructShares[item.id])
        : null;
      return {
        id: item.id,
        label: item.label,
        color: item.color,
        sharesByEra,
        deltaLatestVsEarliestPp,
      };
    })
    .sort((a, b) => {
      const latestId = latestPopulated?.id ?? earliestPopulated?.id ?? eras[0]?.id;
      return (b.sharesByEra[latestId] ?? 0) - (a.sharesByEra[latestId] ?? 0);
    });

  return {
    eras,
    populatedEraCount: populatedEras.length,
    coreCards: coreCards.slice(0, 12),
    constructRows,
  };
}
