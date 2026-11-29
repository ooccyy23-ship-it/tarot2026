import type { ParsedTarotRecord, TarotRecordImportSource } from "../types/tarotRecord";

export type OrientationFairnessStatus = "insufficient" | "normal" | "watch" | "notable";

export type PositionOrientationBreakdown = {
  position: number;
  total: number;
  uprightCount: number;
  reversedCount: number;
  uprightPercentage: number;
};

export type ImportSourceOrientationBreakdown = {
  source: TarotRecordImportSource | "unknown";
  label: string;
  total: number;
  uprightCount: number;
  reversedCount: number;
  uprightPercentage: number;
};

export type OrientationFairnessReport = {
  total: number;
  uprightCount: number;
  reversedCount: number;
  uprightPercentage: number;
  reversedPercentage: number;
  zScore: number;
  twoSidedPValue: number;
  ci95Low: number;
  ci95High: number;
  status: OrientationFairnessStatus;
  byPosition: PositionOrientationBreakdown[];
  byImportSource: ImportSourceOrientationBreakdown[];
};

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function logGamma(z: number): number {
  const coefficients = [
    76.18009172947146,
    -86.50532032941677,
    24.01409824083091,
    -1.231739572450155,
    0.001208650973866179,
    -0.000005395239384953,
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (const coefficient of coefficients) {
    y += 1;
    ser += coefficient / y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function erfcApprox(x: number): number {
  const absX = Math.abs(x);
  const t = 1 / (1 + 0.5 * absX);
  const ans = t * Math.exp(
    -absX * absX
    - 1.26551223
    + t * (
      1.00002368
      + t * (
        0.37409196
        + t * (
          0.09678418
          + t * (
            -0.18628806
            + t * (
              0.27886807
              + t * (
                -1.13520398
                + t * (
                  1.48851587
                  + t * (-0.82215223 + t * 0.17087277)
                )
              )
            )
          )
        )
      )
    ),
  );
  return x >= 0 ? ans : 2 - ans;
}

export function exactTwoSidedBinomialPValue(successes: number, trials: number): number {
  if (trials <= 0) return 1;
  const k = Math.min(successes, trials - successes);
  if (k * 2 === trials) return 1;

  if (trials > 5000) {
    const z = Math.abs(successes - trials * 0.5) / Math.sqrt(trials * 0.25);
    return Math.min(1, erfcApprox(z / Math.SQRT2));
  }

  const logFactN = logGamma(trials + 1);
  const logHalfN = -trials * Math.LN2;
  let tailProbability = 0;
  for (let i = 0; i <= k; i += 1) {
    const logProb = logFactN - logGamma(i + 1) - logGamma(trials - i + 1) + logHalfN;
    tailProbability += Math.exp(logProb);
  }
  return Math.min(1, tailProbability * 2);
}

function wilsonCi95(successes: number, trials: number): { low: number; high: number } {
  if (trials <= 0) return { low: 0, high: 0 };
  const z = 1.959963984540054;
  const z2 = z * z;
  const p = successes / trials;
  const denom = 1 + z2 / trials;
  const center = (p + z2 / (2 * trials)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * trials)) / trials)) / denom;
  return {
    low: roundOneDecimal(Math.max(0, (center - margin) * 100)),
    high: roundOneDecimal(Math.min(100, (center + margin) * 100)),
  };
}

const SOURCE_LABELS: Record<TarotRecordImportSource | "unknown", string> = {
  draw_result: "系統抽牌",
  manual_text: "手動匯入",
  unknown: "未標記來源",
};

export function calculateOrientationFairness(records: ParsedTarotRecord[]): OrientationFairnessReport {
  const validRecords = records.filter(
    (record) => record.orientation === "upright" || record.orientation === "reversed",
  );
  const total = validRecords.length;
  const uprightCount = validRecords.filter((record) => record.orientation === "upright").length;
  const reversedCount = total - uprightCount;
  const uprightPercentage = total === 0 ? 0 : roundOneDecimal((uprightCount / total) * 100);
  const reversedPercentage = total === 0 ? 0 : roundOneDecimal((reversedCount / total) * 100);
  const zScore = total === 0 ? 0 : Math.round(((uprightCount - total * 0.5) / Math.sqrt(total * 0.25)) * 100) / 100;
  const twoSidedPValue = exactTwoSidedBinomialPValue(uprightCount, total);
  const ci = wilsonCi95(uprightCount, total);

  const status: OrientationFairnessStatus = total < 20
    ? "insufficient"
    : twoSidedPValue < 0.01
      ? "notable"
      : twoSidedPValue < 0.05
        ? "watch"
        : "normal";

  const byPosition: PositionOrientationBreakdown[] = [1, 2, 3, 4, 5].map((position) => {
    const matches = validRecords.filter((record) => (record.position ?? record.questionOrder) === position);
    const posUpright = matches.filter((record) => record.orientation === "upright").length;
    const posTotal = matches.length;
    return {
      position,
      total: posTotal,
      uprightCount: posUpright,
      reversedCount: posTotal - posUpright,
      uprightPercentage: posTotal === 0 ? 0 : roundOneDecimal((posUpright / posTotal) * 100),
    };
  });

  const sourceOrder: Array<TarotRecordImportSource | "unknown"> = ["draw_result", "manual_text", "unknown"];
  const byImportSource: ImportSourceOrientationBreakdown[] = sourceOrder
    .map((source) => {
      const matches = validRecords.filter((record) => (record.importSource ?? "unknown") === source);
      const srcUpright = matches.filter((record) => record.orientation === "upright").length;
      const srcTotal = matches.length;
      return {
        source,
        label: SOURCE_LABELS[source],
        total: srcTotal,
        uprightCount: srcUpright,
        reversedCount: srcTotal - srcUpright,
        uprightPercentage: srcTotal === 0 ? 0 : roundOneDecimal((srcUpright / srcTotal) * 100),
      };
    })
    .filter((item) => item.total > 0);

  return {
    total,
    uprightCount,
    reversedCount,
    uprightPercentage,
    reversedPercentage,
    zScore,
    twoSidedPValue,
    ci95Low: ci.low,
    ci95High: ci.high,
    status,
    byPosition,
    byImportSource,
  };
}
