import type { DrawFormulaMode, SequenceKey, SequenceResult } from "../types/tarot";
import { formatLocalDateKey } from "./weekday";

export const DRAW_FORMULA_STORAGE_KEY = "tarot2026:draw-formula-mode:v1";
export const DEFAULT_DRAW_FORMULA_MODE: DrawFormulaMode = "fair_datetime";

export function padTwoDigits(value: number): string {
  return value.toString().padStart(2, "0");
}

export function hashDateTimeSeed(seedText: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedText.length; i += 1) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  // Murmur3 32-bit finalizer for full bit avalanche
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

export function createDeterministicPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0);
  };
}

export function drawDeterministicUniqueSequences(
  seedText: string,
  count: number,
  deckSize = 78,
): {
  sequences: number[];
  seedHex: string;
  steps: Array<{ position: number; poolSize: number; pickedIndex: number; sequence: number }>;
} {
  const seed = hashDateTimeSeed(seedText);
  const nextUint32 = createDeterministicPrng(seed);
  const deck = Array.from({ length: deckSize }, (_, index) => index + 1);
  const steps: Array<{ position: number; poolSize: number; pickedIndex: number; sequence: number }> = [];

  for (let i = 0; i < count; i += 1) {
    const remaining = deckSize - i;
    // Rejection sampling eliminates modulo bias over 2^32.
    const limit = Math.floor(0x100000000 / remaining) * remaining;
    let candidate = nextUint32();
    while (candidate >= limit) {
      candidate = nextUint32();
    }
    const offset = candidate % remaining;
    const targetIndex = i + offset;
    const picked = deck[targetIndex];
    deck[targetIndex] = deck[i];
    deck[i] = picked;
    steps.push({
      position: i + 1,
      poolSize: remaining,
      pickedIndex: offset + 1,
      sequence: picked,
    });
  }

  return {
    sequences: deck.slice(0, count),
    seedHex: seed.toString(16).toUpperCase().padStart(8, "0"),
    steps,
  };
}

export function generateFairDateTimeSequences(
  dateKey: string,
  hour: number,
  minute: number,
): SequenceResult {
  const formattedTime = `${padTwoDigits(hour)}:${padTwoDigits(minute)}`;
  const seedText = `tarot2026:five:v1:${dateKey} ${formattedTime}`;
  const { sequences, seedHex, steps } = drawDeterministicUniqueSequences(seedText, 5, 78);
  const [s1, s2, s3, s4, s5] = sequences;
  const values: Record<SequenceKey, number> = { s1, s2, s3, s4, s5 };
  const formattedValues: Record<SequenceKey, string> = {
    s1: padTwoDigits(s1),
    s2: padTwoDigits(s2),
    s3: padTwoDigits(s3),
    s4: padTwoDigits(s4),
    s5: padTwoDigits(s5),
  };

  return {
    hour,
    minute,
    formulaMode: "fair_datetime",
    dateKey,
    seedHex,
    values,
    formattedValues,
    explanations: {
      s1: `時間種子：${dateKey} ${formattedTime} → 雜湊碼 #${seedHex}（同日期時間永遠可重算）`,
      s2: `序號1：自 78 號池抽出第 ${steps[0].pickedIndex} 位 → ${formattedValues.s1}（不放回，剩 77 號）`,
      s3: [
        `序號2：自 77 號池抽出第 ${steps[1].pickedIndex} 位 → ${formattedValues.s2}（剩 76 號）`,
        `序號3：自 76 號池抽出第 ${steps[2].pickedIndex} 位 → ${formattedValues.s3}（剩 75 號）`,
      ],
      s4: [
        `序號4：自 75 號池抽出第 ${steps[3].pickedIndex} 位 → ${formattedValues.s4}（剩 74 號）`,
      ],
      s5: `序號5：自 74 號池抽出第 ${steps[4].pickedIndex} 位 → ${formattedValues.s5}（5 號必然互異且均勻分布）`,
    },
  };
}

export function loadSavedDrawFormulaMode(): DrawFormulaMode {
  if (typeof window === "undefined") return DEFAULT_DRAW_FORMULA_MODE;
  try {
    const raw = window.localStorage.getItem(DRAW_FORMULA_STORAGE_KEY);
    return raw === "legacy_time" || raw === "fair_datetime" ? raw : DEFAULT_DRAW_FORMULA_MODE;
  } catch {
    return DEFAULT_DRAW_FORMULA_MODE;
  }
}

export function saveDrawFormulaMode(mode: DrawFormulaMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DRAW_FORMULA_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota issues.
  }
}

export function generateSequencesByMode(
  mode: DrawFormulaMode,
  hour: number,
  minute: number,
  dateKey = formatLocalDateKey(),
): SequenceResult {
  if (mode === "fair_datetime") {
    return generateFairDateTimeSequences(dateKey, hour, minute);
  }
  return {
    ...generateSequences(hour, minute),
    formulaMode: "legacy_time",
  };
}

function multiplyDigits(twoDigitValue: number): { formatted: string; result: number } {
  const formatted = padTwoDigits(twoDigitValue);
  const [first, second] = formatted.split("").map(Number);

  return {
    formatted,
    result: first * second,
  };
}

export function generateSequences(hour: number, minute: number): SequenceResult {
  const s1 = minute;
  const s2 = hour + minute;
  const s1Digits = multiplyDigits(s1);
  const s2Digits = multiplyDigits(s2);
  const s3Sum = s1Digits.result + s2Digits.result;
  const s3 =
    s3Sum <= 78
      ? s3Sum
      : Math.abs(s1Digits.result - s2Digits.result);
  const s4Sum = s1 + s3;
  const s4 = s4Sum <= 78 ? s4Sum : Math.abs(s1 - s3);

  const s5Source = [s1, s2, s3, s4]
    .map((value) => padTwoDigits(value))
    .join("")
    .split("")
    .map(Number);
  const s5 = s5Source.reduce((total, digit) => total + digit, 0);

  const values: Record<SequenceKey, number> = { s1, s2, s3, s4, s5 };
  const formattedValues: Record<SequenceKey, string> = {
    s1: padTwoDigits(s1),
    s2: padTwoDigits(s2),
    s3: padTwoDigits(s3),
    s4: padTwoDigits(s4),
    s5: padTwoDigits(s5),
  };

  return {
    hour,
    minute,
    values,
    formattedValues,
    explanations: {
      s1: `序號1＝分鐘＝${formattedValues.s1}`,
      s2: `序號2＝${padTwoDigits(hour)}＋${padTwoDigits(minute)}＝${formattedValues.s2}`,
      s3: [
        `${s1Digits.formatted} → ${s1Digits.formatted[0]}×${s1Digits.formatted[1]}＝${s1Digits.result}`,
        `${s2Digits.formatted} → ${s2Digits.formatted[0]}×${s2Digits.formatted[1]}＝${s2Digits.result}`,
        ...(s3Sum <= 78
          ? [`${s1Digits.result}＋${s2Digits.result}＝${formattedValues.s3}`]
          : [
              `${s1Digits.result}＋${s2Digits.result}＝${s3Sum}`,
              `${s3Sum}大於78`,
              `|${s1Digits.result}－${s2Digits.result}|＝${formattedValues.s3}`,
            ]),
      ],
      s4:
        s4Sum <= 78
          ? [`${formattedValues.s1}＋${formattedValues.s3}＝${formattedValues.s4}`]
          : [
              `${formattedValues.s1}＋${formattedValues.s3}＝${s4Sum}`,
              `${s4Sum}大於78`,
              `${formattedValues.s1}－${formattedValues.s3}＝${formattedValues.s4}`,
            ],
      s5: `${s5Source.join("＋")}＝${formattedValues.s5}`,
    },
  };
}
