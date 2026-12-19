import weekdayMappings from "../../../data/weekdayMappings.json";
import { getWeekdayLabel } from "../../../logic/weekday";
import type { DrawCard, DrawResult, ObservationQuestion, SequenceKey, SequenceResult, WeekdayKey, WeekdayMappings } from "../../../types/tarot";
import type { DrawProvenanceEvidence } from "../../records/types/tarotRecord";
import { createObservationId, formatObservationDate } from "./observationMetadata";

export const sequenceOrder: SequenceKey[] = ["s1", "s2", "s3", "s4", "s5"];
export const weekdayOrder: WeekdayKey[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export function formatTimeInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

export function parseTimeInput(value: string): { hour: number; minute: number } | null {
  const digits = value.replace(":", "");
  if (digits.length !== 4) return null;

  const hour = Number(digits.slice(0, 2));
  const minute = Number(digits.slice(2, 4));
  if (Number.isNaN(hour) || Number.isNaN(minute) || hour > 23 || minute > 59) return null;
  return { hour, minute };
}

export function buildDrawCards(
  sequenceResult: SequenceResult,
  weekday: WeekdayKey,
  existingCards: DrawCard[] = [],
): DrawCard[] {
  const mappings = (weekdayMappings as WeekdayMappings)[weekday];

  return sequenceOrder.map((sequenceKey, index) => {
    const sequenceValue = sequenceResult.values[sequenceKey];
    const mapping = mappings.find((item) => item.sequence === sequenceValue);
    if (!mapping) throw new Error(`找不到 ${getWeekdayLabel(weekday)} 的序號 ${sequenceValue} 對照資料`);

    const existingCard = existingCards.find((card) => card.sequenceKey === sequenceKey);
    return {
      order: index + 1,
      sequenceKey,
      sequenceValue,
      formattedSequence: sequenceResult.formattedValues[sequenceKey],
      mapping,
      orientationResult: existingCard?.orientationResult ?? null,
    };
  });
}

export function buildDrawResult(
  drawTime: string,
  weekday: WeekdayKey,
  sequenceResult: SequenceResult,
  cards: DrawCard[],
  questions: ObservationQuestion[],
  completedAt = new Date().toISOString(),
): DrawResult {
  const orderedQuestions = [...questions].sort((a, b) => a.order - b.order);
  if (orderedQuestions.length !== 5 || cards.length !== 5) {
    throw new Error("抽牌結果必須包含五個問題與五張牌。");
  }
  if (cards.some((card) => !card.orientationResult?.locked)) {
    throw new Error("五張牌全部完成前不可建立 DrawResult。");
  }

  return {
    drawTime,
    selectedWeekday: weekdayOrder.indexOf(weekday),
    sequences: sequenceOrder.map((key) => sequenceResult.values[key]),
    completedAt,
    cards: cards.map((card, index) => {
      const orientation = card.orientationResult!;
      return {
        position: index + 1,
        questionId: orderedQuestions[index].id,
        sequence: card.sequenceValue,
        cardNumber: card.mapping.cardNumber,
        cardName: card.mapping.cardName,
        coinSide: orientation.coinSide,
        orientation: orientation.orientation,
        orientationLabel: orientation.orientation === "upright" ? "正位" : "逆位",
        startedAt: orientation.startedAt,
        stoppedAt: orientation.stoppedAt,
        durationMs: orientation.durationMs,
      };
    }),
  };
}

/** P2 / P4-R08：建立五連抽系統生成證據（來源／操作模式／公式模式／演算法版本嚴格分離，不修改 Plan B 公式） */
export function buildFiveCardDrawProvenance(input: {
  drawResultId: string | null;
  drawBatchId: string | null;
  sessionId: string | null;
  dateKey: string;
  drawTime: string;
  formulaMode: "fair_datetime" | "legacy_time";
  seedHex: string | null;
  cards: ReadonlyArray<DrawCard>;
  mappingTableSha256: string | null;
  timezone: string | null;
  orientationRngEventIds?: ReadonlyArray<string | null>;
}): DrawProvenanceEvidence {
  const isFair = input.formulaMode === "fair_datetime";
  const seedText = isFair ? `tarot2026:five:v1:${input.dateKey} ${input.drawTime}` : null;
  return {
    provenanceType: "system_generated",
    operationMode: "five_card_batch",
    formulaMode: input.formulaMode,
    algorithmVersion: isFair ? "five:v1" : "legacy_five",
    nativeDrawMethod: isFair ? "公平日期時間五序號抽牌" : "傳統時間五序號抽牌",
    drawBatchId: input.drawBatchId,
    sessionId: input.sessionId,
    sessionResetBoundary: "clean_single_session",
    mappingTableSha256: input.mappingTableSha256,
    timezone: input.timezone,
    perCardEvidence: input.cards.map((card, index) => ({
      position: index + 1,
      rawDate: input.dateKey,
      rawTime: input.drawTime,
      timePrecision: "minute",
      timezone: input.timezone,
      seedText,
      seedHex: input.seedHex,
      mappingTableSha256: input.mappingTableSha256,
      sequence: card.sequenceValue,
      chosenRank: index + 1,
      excludedSequencesSnapshot: input.cards.slice(0, index).map((c) => c.sequenceValue),
      perCardDrawResultId: input.drawResultId,
      orientation: card.orientationResult?.orientation ?? null,
      orientationRngMethod: card.orientationResult ? "crypto_uint32_parity_v1" : null,
      orientationRngEventId: input.orientationRngEventIds?.[index] ?? null,
    })),
    derivedReplay: null,
  };
}

export function buildCopyText(
  drawTime: string,
  weekday: WeekdayKey,
  cards: DrawCard[],
  observationDate: Date,
): string {
  const observationId = createObservationId(observationDate, drawTime);
  const cardLines = cards.map((card) => {
    const orientation = card.orientationResult?.orientation === "upright" ? "正位" : "逆位";
    return `${card.order}. 序號${card.formattedSequence}｜${card.mapping.cardName}${orientation}`;
  });

  return [
    "塔羅觀測抽牌結果",
    "",
    `觀測編號：${observationId}`,
    `觀測日期：${formatObservationDate(observationDate)}`,
    `抽牌時間：${drawTime}`,
    `星期對照：${getWeekdayLabel(weekday)}`,
    "",
    ...cardLines,
  ].join("\n");
}
