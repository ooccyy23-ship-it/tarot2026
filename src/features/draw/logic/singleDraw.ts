import weekdayMappings from "../../../data/weekdayMappings.json";
import { drawDeterministicUniqueSequences, padTwoDigits } from "../../../logic/generateSequences";
import { formatLocalDateKey, getWeekdayLabel } from "../../../logic/weekday";
import type { DrawCard, DrawFormulaMode, SingleSequenceResult, WeekdayKey, WeekdayMappings } from "../../../types/tarot";

export type SingleSessionHistoryItem = {
  id: string;
  order: number;
  dateKey: string;
  drawTime: string;
  weekday: WeekdayKey;
  formulaMode: DrawFormulaMode;
  seedHex?: string;
  card: DrawCard;
};

export function formatTimeWithSeconds(hour: number, minute: number, second: number): string {
  return `${padTwoDigits(hour)}:${padTwoDigits(minute)}:${padTwoDigits(second)}`;
}

export function formatTimeWithSecondsInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 6);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}:${digits.slice(2)}`;
  return `${digits.slice(0, 2)}:${digits.slice(2, 4)}:${digits.slice(4)}`;
}

export function parseTimeWithSecondsInput(
  value: string,
): { hour: number; minute: number; second: number } | null {
  const digits = value.replace(/:/g, "");
  if (digits.length !== 6) return null;

  const hour = Number(digits.slice(0, 2));
  const minute = Number(digits.slice(2, 4));
  const second = Number(digits.slice(4, 6));
  if (
    Number.isNaN(hour)
    || Number.isNaN(minute)
    || Number.isNaN(second)
    || hour > 23
    || minute > 59
    || second > 59
  ) {
    return null;
  }
  return { hour, minute, second };
}

export function calculateSingleSequence(hour: number, minute: number): SingleSequenceResult {
  const sum = hour + minute;
  const usedSubtraction = sum > 78;
  const sequence = usedSubtraction ? minute - hour : sum;
  const formattedTime = `${padTwoDigits(hour)}:${padTwoDigits(minute)}`;

  return {
    hour,
    minute,
    formattedTime,
    formulaMode: "legacy_time",
    sum,
    sequence,
    formattedSequence: String(sequence).padStart(2, "0"),
    usedSubtraction,
    explanation: usedSubtraction
      ? `${hour} + ${minute} = ${sum}，大於 78，因此改以 ${minute} − ${hour} = ${sequence}。`
      : `${hour} + ${minute} = ${sequence}。`,
  };
}

export function calculateFairSingleSequence(
  dateKey: string,
  hour: number,
  minute: number,
  second = 0,
  excludedSequences?: readonly number[],
): SingleSequenceResult {
  const safeSecond = Math.max(0, Math.min(59, Math.trunc(second)));
  const formattedTime = formatTimeWithSeconds(hour, minute, safeSecond);
  const seedText = `tarot2026:single:v2:${dateKey} ${formattedTime}`;

  const excludedSet = new Set(
    (excludedSequences ?? []).filter((seq) => Number.isInteger(seq) && seq >= 1 && seq <= 78),
  );

  if (excludedSet.size > 0 && excludedSet.size < 78) {
    const remaining: number[] = [];
    for (let seq = 1; seq <= 78; seq += 1) {
      if (!excludedSet.has(seq)) remaining.push(seq);
    }
    const { sequences, seedHex, steps } = drawDeterministicUniqueSequences(seedText, 1, remaining.length);
    const pickedPosition = sequences[0];
    const sequence = remaining[pickedPosition - 1];
    const formattedSequence = padTwoDigits(sequence);

    return {
      hour,
      minute,
      second: safeSecond,
      formattedTime,
      formulaMode: "fair_datetime",
      dateKey,
      seedHex,
      sum: sequence,
      sequence,
      formattedSequence,
      usedSubtraction: false,
      explanation: `時間種子 ${dateKey} ${formattedTime}（鎖定至秒數｜雜湊碼 #${seedHex}）同輪無放回抽樣，排除已抽 ${excludedSet.size} 張後自剩餘 ${remaining.length} 張均勻抽出第 ${steps[0].pickedIndex} 位 → 序號 ${formattedSequence}。`,
    };
  }

  const { sequences, seedHex, steps } = drawDeterministicUniqueSequences(seedText, 1, 78);
  const sequence = sequences[0];
  const formattedSequence = padTwoDigits(sequence);

  return {
    hour,
    minute,
    second: safeSecond,
    formattedTime,
    formulaMode: "fair_datetime",
    dateKey,
    seedHex,
    sum: sequence,
    sequence,
    formattedSequence,
    usedSubtraction: false,
    explanation: `時間種子 ${dateKey} ${formattedTime}（鎖定至秒數｜雜湊碼 #${seedHex}）自 1～78 均勻抽出第 ${steps[0].pickedIndex} 位 → 序號 ${formattedSequence}。`,
  };
}

export function calculateSingleSequenceByMode(
  mode: DrawFormulaMode,
  hour: number,
  minute: number,
  dateKey = formatLocalDateKey(),
  second = 0,
): SingleSequenceResult {
  if (mode === "fair_datetime") {
    return calculateFairSingleSequence(dateKey, hour, minute, second);
  }
  return calculateSingleSequence(hour, minute);
}

export function getSingleSequenceIssue(result: SingleSequenceResult): string | null {
  if (result.sequence < 1 || result.sequence > 78) {
    return `單抽序號 ${result.sequence} 不在有效範圍 1～78 內，請改用其他有效時間。`;
  }
  return null;
}

export function buildSingleDrawCard(
  result: SingleSequenceResult,
  weekday: WeekdayKey,
  existingCard?: DrawCard,
): DrawCard {
  const mappings = (weekdayMappings as WeekdayMappings)[weekday];
  const mapping = mappings.find((item) => item.sequence === result.sequence);
  if (!mapping) {
    throw new Error(`找不到 ${getWeekdayLabel(weekday)} 的序號 ${result.sequence} 對照資料`);
  }

  return {
    order: 1,
    sequenceKey: "s1",
    sequenceValue: result.sequence,
    formattedSequence: result.formattedSequence,
    mapping,
    orientationResult: existingCard?.orientationResult ?? null,
  };
}

export function buildSingleCopyText(
  drawTime: string,
  weekday: WeekdayKey,
  card: DrawCard,
  options?: { dateKey?: string; seedHex?: string; formulaMode?: DrawFormulaMode },
): string {
  const orientation = card.orientationResult?.orientation === "upright" ? "正位" : "逆位";
  const weekdayText = getWeekdayLabel(weekday);
  const lines = ["塔羅單抽結果"];
  if (options?.dateKey) {
    lines.push(`抽牌日期：${options.dateKey.replace(/-/g, "/")} (${weekdayText})`);
  } else {
    lines.push(`對照表：${weekdayText}`);
  }
  lines.push(`抽牌時間：${drawTime}`);
  lines.push(`序號：${card.formattedSequence}｜${card.mapping.cardName}${orientation}`);
  return lines.join("\n");
}

export function buildSingleBatchCopyText(items: SingleSessionHistoryItem[]): string {
  if (items.length === 0) return "";
  const headerDate = items[0].dateKey.replace(/-/g, "/");
  const lines = [
    `塔羅連續單抽結果（共 ${items.length} 張｜${headerDate}）`,
    "",
    ...items.map((item) => {
      const orientation = item.card.orientationResult?.orientation === "upright" ? "正位" : "逆位";
      return `${item.order}. [${item.drawTime}] 序號${item.card.formattedSequence}｜${item.card.mapping.cardName}${orientation}`;
    }),
  ];
  return lines.join("\n");
}
