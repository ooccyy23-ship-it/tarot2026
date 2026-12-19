import weekdayMappings from "../../../data/weekdayMappings.json";
import { drawDeterministicUniqueSequences, padTwoDigits } from "../../../logic/generateSequences";
import { formatLocalDateKey, getWeekdayLabel } from "../../../logic/weekday";
import type { DrawCard, DrawFormulaMode, SingleSequenceResult, WeekdayKey, WeekdayMappings } from "../../../types/tarot";
import type { DrawProvenanceEvidence } from "../../records/types/tarotRecord";

export type SingleSessionHistoryItem = {
  id: string;
  order: number;
  dateKey: string;
  drawTime: string;
  weekday: WeekdayKey;
  formulaMode: DrawFormulaMode;
  seedHex?: string;
  /** P2 / A-PD-01：真實單張抽取證據欄位（選用向後相容） */
  chosenRank?: number;
  excludedSequencesSnapshot?: number[];
  perCardDrawResultId?: string | null;
  orientationRngEventId?: string | null;
  timezone?: string | null;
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

  const drawCount = excludedSet.size > 0 && excludedSet.size < 78 ? Math.min(78, excludedSet.size + 1) : 1;
  const { sequences, seedHex, steps } = drawDeterministicUniqueSequences(seedText, drawCount, 78);

  const primarySequence = sequences[0];
  let chosenRank = 0;
  if (excludedSet.size > 0 && excludedSet.size < 78) {
    const foundIndex = sequences.findIndex((seq) => !excludedSet.has(seq));
    chosenRank = foundIndex >= 0 ? foundIndex : 0;
  }

  const sequence = sequences[chosenRank];
  const formattedSequence = padTwoDigits(sequence);
  const explanation = chosenRank === 0
    ? `時間種子 ${dateKey} ${formattedTime}（鎖定至秒數｜雜湊碼 #${seedHex}）自 1～78 均勻抽出第 ${steps[0].pickedIndex} 位 → 序號 ${formattedSequence}。`
    : `時間種子 ${dateKey} ${formattedTime}（鎖定至秒數｜雜湊碼 #${seedHex}）原第 1 順位序號 ${padTwoDigits(primarySequence)} 已於同輪抽出，依同一時間種子無放回順延至第 ${chosenRank + 1} 順位 → 序號 ${formattedSequence}。`;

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
    explanation,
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

/**
 * P2 / P4-R08 / A-PD-01：建立連續單抽系統生成證據
 * - 逐張保留各自真實 dateKey、drawTime、formulaMode、chosenRank、excludedSequencesSnapshot、perCardDrawResultId 與 RNG 事件 ID
 * - 跨日、切公式或空批次皆標記 resetBoundary，不偽造 drawResultId 或預設時區
 */
export function buildSequentialSingleDrawProvenance(input: {
  drawBatchId: string | null;
  sessionId: string | null;
  items: ReadonlyArray<SingleSessionHistoryItem>;
  mappingTableSha256: string | null;
  sessionWasReset?: boolean;
}): DrawProvenanceEvidence {
  const distinctDates = new Set(input.items.map((item) => item.dateKey));
  const distinctModes = new Set(input.items.map((item) => item.formulaMode));
  const sessionResetBoundary: DrawProvenanceEvidence["sessionResetBoundary"] =
    input.items.length === 0 || input.sessionWasReset
      ? "reset_or_unknown"
      : distinctModes.size > 1
        ? "mode_switched"
        : distinctDates.size > 1
          ? "cross_day"
          : "clean_single_session";
  const singleFormulaMode = distinctModes.size === 1 ? input.items[0].formulaMode : null;
  const firstTimezone = input.items[0]?.timezone ?? null;

  return {
    provenanceType: "system_generated",
    operationMode: "sequential_single_card",
    formulaMode: singleFormulaMode,
    algorithmVersion: singleFormulaMode === "fair_datetime"
      ? "single:v2"
      : singleFormulaMode === "legacy_time"
        ? "legacy_single"
        : null,
    nativeDrawMethod: singleFormulaMode === "fair_datetime"
      ? "公平日期時間連續單抽"
      : singleFormulaMode === "legacy_time"
        ? "傳統時間連續單抽"
        : null,
    drawBatchId: input.drawBatchId,
    sessionId: input.sessionId,
    sessionResetBoundary,
    mappingTableSha256: input.mappingTableSha256,
    timezone: firstTimezone,
    perCardEvidence: input.items.map((item, index) => {
      const isFair = item.formulaMode === "fair_datetime";
      return {
        position: index + 1,
        rawDate: item.dateKey,
        rawTime: item.drawTime,
        timePrecision: item.drawTime.length === 8 ? "second" : item.drawTime.length === 5 ? "minute" : "unknown",
        timezone: item.timezone ?? null,
        seedText: isFair ? `tarot2026:single:v2:${item.dateKey} ${item.drawTime}` : null,
        seedHex: item.seedHex ?? null,
        mappingTableSha256: input.mappingTableSha256,
        sequence: item.card.sequenceValue,
        chosenRank: item.chosenRank ?? null,
        excludedSequencesSnapshot: item.excludedSequencesSnapshot ? [...item.excludedSequencesSnapshot] : null,
        perCardDrawResultId: item.perCardDrawResultId ?? null,
        orientation: item.card.orientationResult?.orientation ?? null,
        orientationRngMethod: item.card.orientationResult ? "crypto_uint32_parity_v1" : null,
        orientationRngEventId: item.orientationRngEventId ?? null,
      };
    }),
    derivedReplay: null,
  };
}
