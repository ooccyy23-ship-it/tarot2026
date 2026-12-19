import { getTarotCardMetadata } from "../../../data/tarotCardCatalog";
import { buildFiveCardDrawProvenance } from "../../draw/logic/drawFlow";
import { buildSequentialSingleDrawProvenance, type SingleSessionHistoryItem } from "../../draw/logic/singleDraw";
import { createObservationId } from "../../draw/logic/observationMetadata";
import type { DrawCard, DrawFormulaMode, ObservationQuestion, WeekdayKey } from "../../../types/tarot";
import { getWeekdayLabel } from "../../../logic/weekday";
import type {
  ParsedTarotGroupDraft,
  TarotRecordParseIssue,
  TarotResearchDirectionCode,
  TarotResearchDirectionCodingSource,
} from "../types/tarotRecord";
import { createTarotRecordFingerprint } from "./tarotRecordFingerprint";

function localDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export type DrawResultImportInput = {
  observationDate: Date;
  drawTime: string;
  weekday: WeekdayKey;
  cards: DrawCard[];
  questions?: ObservationQuestion[];
  questionGroupId?: string;
  questionGroupName?: string;
  primaryResearchDirection?: TarotResearchDirectionCode | null;
  secondaryResearchDirections?: TarotResearchDirectionCode[];
  researchDirectionCodingSource?: TarotResearchDirectionCodingSource | null;
  /** P2 / P4-R08：實際抽牌公式與證據（選用向後相容） */
  formulaMode?: DrawFormulaMode;
  seedHex?: string | null;
  drawBatchId?: string | null;
  sessionId?: string | null;
  mappingTableSha256?: string | null;
  timezone?: string | null;
  orientationRngEventIds?: ReadonlyArray<string | null>;
};

export function createDrawResultImportDraft(input: DrawResultImportInput): ParsedTarotGroupDraft {
  const observationDate = localDate(input.observationDate);
  const drawResultId = createObservationId(input.observationDate, input.drawTime);
  const groupTitle = input.questionGroupName?.trim() || "待補充";
  const orderedQuestions = [...(input.questions ?? [])].sort((a, b) => a.order - b.order);
  const createdAt = new Date().toISOString();
  const records = input.cards.map((card, index) => {
    const orientationResult = card.orientationResult;
    if (!orientationResult?.locked || (orientationResult.orientation !== "upright" && orientationResult.orientation !== "reversed")) {
      throw new Error(`第${index + 1}張牌尚未完成並鎖定正逆位，無法建立匯入草稿。`);
    }
    const question = orderedQuestions[index];
    const questionText = question?.title.trim() || "待補充";
    const metadata = getTarotCardMetadata(card.mapping.cardName);
    const issues: TarotRecordParseIssue[] = [];
    if (!question) issues.push({
      code: "question_needs_confirmation",
      severity: "warning",
      field: "questionText",
      questionOrder: index + 1,
      message: `第${index + 1}題沒有正式題目，已標示為待補充。`,
    });
    return {
      id: `${drawResultId}-${String(index + 1).padStart(2, "0")}`,
      groupId: drawResultId,
      observationDate,
      observationTime: input.drawTime,
      observationDateTime: `${observationDate}T${input.drawTime}:00`,
      groupTitle,
      questionOrder: index + 1,
      questionText,
      sequence: card.sequenceValue,
      cardName: card.mapping.cardName,
      normalizedCardName: metadata?.name,
      arcanaType: metadata?.arcanaType,
      suit: metadata?.suit,
      rank: metadata?.rank,
      orientation: orientationResult.orientation,
      orientationLabel: orientationResult.orientation === "reversed" ? "逆位" as const : "正位" as const,
      createdAt,
      issues,
    };
  });
  const primaryResearchDirection = input.primaryResearchDirection ?? null;
  // P1 / P4-R05：保留次方向原始順序（不呼叫 .sort()）
  const secondaryResearchDirections = [...new Set(
    (input.secondaryResearchDirections ?? []).filter((code) => code && code !== primaryResearchDirection),
  )];
  const hasResearchDirection = Boolean(primaryResearchDirection) || secondaryResearchDirections.length > 0;
  const researchDirectionCodingSource = hasResearchDirection
    ? (input.researchDirectionCodingSource ?? null)
    : null;
  const drawProvenance = input.formulaMode
    ? buildFiveCardDrawProvenance({
        drawResultId,
        drawBatchId: input.drawBatchId ?? null,
        sessionId: input.sessionId ?? null,
        dateKey: observationDate,
        drawTime: input.drawTime,
        formulaMode: input.formulaMode,
        seedHex: input.seedHex ?? null,
        cards: input.cards,
        mappingTableSha256: input.mappingTableSha256 ?? null,
        timezone: input.timezone ?? null,
        orientationRngEventIds: input.orientationRngEventIds,
      })
    : null;
  const draft: ParsedTarotGroupDraft = {
    groupId: drawResultId,
    groupTitle,
    observationDate,
    observationTime: input.drawTime,
    observationDateTime: `${observationDate}T${input.drawTime}:00`,
    originalDateText: `${observationDate} ${input.drawTime}`,
    importSource: "draw_result",
    drawResultId,
    drawMethod: drawProvenance?.nativeDrawMethod ?? undefined,
    drawProvenance,
    sourceQuestionGroupId: input.questionGroupId,
    drawMode: "five",
    weekdayLabel: getWeekdayLabel(input.weekday),
    sequences: input.cards.map((card) => card.sequenceValue),
    primaryResearchDirection,
    secondaryResearchDirections,
    researchDirectionCodingSource,
    records: records.map((rec) => ({
      ...rec,
      drawMethod: drawProvenance?.nativeDrawMethod ?? undefined,
      drawResultId,
      drawProvenance,
      primaryResearchDirection,
      secondaryResearchDirections,
      researchDirectionCodingSource,
    })),
  };
  draft.fingerprint = createTarotRecordFingerprint(draft);
  return draft;
}

/**
 * P4-R08 / 4A-04C：受控連續單抽證據承接（3 張或 5 張）
 * 將 SingleCardDrawModule 的真實 sessionHistory（含逐牌秒級時間、排除集合、RNG eventId）轉為可匯入有題觀測草稿，
 * 不偽造批次公式，不將事後文字匯入充當系統原始抽牌。
 */
export function createSequentialSingleImportDraft(input: {
  items: ReadonlyArray<SingleSessionHistoryItem>;
  sessionId: string | null;
  drawBatchId: string | null;
  mappingTableSha256?: string | null;
  sessionWasReset?: boolean;
  questionGroupName?: string;
}): ParsedTarotGroupDraft {
  if (input.items.length !== 3 && input.items.length !== 5) {
    throw new Error("連續單抽匯入草稿必須正好包含 3 張或 5 張已完成正逆位之牌卡。");
  }
  const first = input.items[0];
  const observationDate = first.dateKey;
  const observationTime = first.drawTime.slice(0, 5);
  const groupId = `GRP-${observationDate.replace(/-/g, "")}-${observationTime.replace(":", "")}`;
  const groupTitle = input.questionGroupName?.trim() || "待補充";
  const createdAt = new Date().toISOString();
  const drawProvenance = buildSequentialSingleDrawProvenance({
    drawBatchId: input.drawBatchId,
    sessionId: input.sessionId,
    items: input.items,
    mappingTableSha256: input.mappingTableSha256 ?? null,
    sessionWasReset: input.sessionWasReset,
  });

  const records = input.items.map((item, index) => {
    const orientationResult = item.card.orientationResult;
    if (!orientationResult?.locked) {
      throw new Error(`第${index + 1}張單抽尚未完成並鎖定正逆位。`);
    }
    const metadata = getTarotCardMetadata(item.card.mapping.cardName);
    return {
      id: `${groupId}-${String(index + 1).padStart(2, "0")}`,
      groupId,
      observationDate,
      observationTime,
      observationDateTime: `${observationDate}T${observationTime}:00`,
      groupTitle,
      questionOrder: index + 1,
      questionText: "待補充",
      sequence: item.card.sequenceValue,
      drawMethod: drawProvenance.nativeDrawMethod ?? undefined,
      drawResultId: item.perCardDrawResultId ?? undefined,
      drawProvenance,
      cardName: item.card.mapping.cardName,
      normalizedCardName: metadata?.name,
      arcanaType: metadata?.arcanaType,
      suit: metadata?.suit,
      rank: metadata?.rank,
      orientation: orientationResult.orientation,
      orientationLabel: orientationResult.orientation === "reversed" ? ("逆位" as const) : ("正位" as const),
      createdAt,
      issues: [],
    };
  });

  const draft: ParsedTarotGroupDraft = {
    groupId,
    groupTitle,
    observationDate,
    observationTime,
    observationDateTime: `${observationDate}T${observationTime}:00`,
    originalDateText: `${observationDate} ${observationTime}`,
    importSource: "draw_result",
    drawMode: input.items.length === 3 ? "three" : "five",
    drawMethod: drawProvenance.nativeDrawMethod ?? undefined,
    drawProvenance,
    weekdayLabel: getWeekdayLabel(first.weekday),
    sequences: input.items.map((item) => item.card.sequenceValue),
    records,
  };
  draft.fingerprint = createTarotRecordFingerprint(draft);
  return draft;
}
