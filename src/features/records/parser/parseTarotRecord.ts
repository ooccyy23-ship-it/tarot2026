import {
  getTarotCardMetadata,
  normalizeTarotCardName,
  tarotCardInputAliases,
} from "../../../data/tarotCardCatalog";
import type {
  ParsedTarotGroup,
  ParsedTarotGroupDraft,
  ParsedTarotRecord,
  ParsedTarotRecordDraft,
  TarotOrientationLabel,
  TarotRecordParseIssue,
  TarotRecordParseResult,
} from "../types/tarotRecord";
import { TarotRecordParseError } from "../types/tarotRecord";
import { createTarotRecordFingerprint } from "../logic/tarotRecordFingerprint";
import { parseObservationDateTime } from "./observationDateTime";

const SUPPORTED_QUESTION_COUNTS = [3, 5] as const;

function isSupportedQuestionCount(count: number): count is 3 | 5 {
  return count === 3 || count === 5;
}

function hasValidSequentialOrders(orders: number[], expectedCount: number): boolean {
  if (orders.length !== expectedCount || new Set(orders).size !== expectedCount) return false;
  for (let i = 1; i <= expectedCount; i += 1) {
    if (!orders.includes(i)) return false;
  }
  return true;
}

const questionPrefixPattern = /^\s*(?:第\s*(\d+)\s*題|([0-9]+)\s*[.、．])\s*(.*?)\s*$/;
const orientationPattern = /(正位|逆位)\s*$/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const cardSuffixPattern = new RegExp(
  `(${tarotCardInputAliases.map(escapeRegExp).join("|")})\\s*$`,
  "i",
);

function createGroupId(observationDate: string, observationTime: string): string {
  return `GRP-${observationDate.replace(/-/g, "")}-${observationTime.replace(":", "")}`;
}

function inferUnknownCardText(value: string): string {
  const punctuationIndex = Math.max(
    value.lastIndexOf("？"),
    value.lastIndexOf("?"),
    value.lastIndexOf("。"),
    value.lastIndexOf("！"),
    value.lastIndexOf("!"),
  );
  if (punctuationIndex >= 0) return value.slice(punctuationIndex + 1).trim();
  const likelyCard = /((?:聖杯|寶劍|權杖|星幣|錢幣|金幣)[^\s，。！？?]{1,8}|[^\s，。！？?]{1,6})$/.exec(value);
  return likelyCard?.[1]?.trim() ?? "";
}

function buildQuestionDraft(
  rawLine: string,
  groupId: string,
  groupTitle: string,
  dateTime: NonNullable<ReturnType<typeof parseObservationDateTime>>,
  createdAt: string,
): ParsedTarotRecordDraft | null {
  const prefixMatch = questionPrefixPattern.exec(rawLine);
  if (!prefixMatch) return null;

  const questionOrder = Number(prefixMatch[1] ?? prefixMatch[2]);
  const content = prefixMatch[3].trim();
  const issues: TarotRecordParseIssue[] = [];
  const orientationMatch = orientationPattern.exec(content);
  const orientationLabel = orientationMatch?.[1] as TarotOrientationLabel | undefined;
  const withoutOrientation = orientationMatch ? content.slice(0, orientationMatch.index).trim() : content;
  if (!orientationLabel) {
    issues.push({
      code: "missing_orientation",
      message: `第${questionOrder}題缺少正逆位。`,
      questionOrder,
    });
  }

  const cardMatch = cardSuffixPattern.exec(withoutOrientation);
  const cardName = cardMatch?.[1]?.trim() || inferUnknownCardText(withoutOrientation);
  const questionText = cardMatch
    ? withoutOrientation.slice(0, cardMatch.index).trim()
    : cardName && withoutOrientation.endsWith(cardName)
      ? withoutOrientation.slice(0, -cardName.length).trim()
      : withoutOrientation;
  const metadata = getTarotCardMetadata(cardName);

  if (!cardName) {
    issues.push({ code: "missing_card", message: `第${questionOrder}題缺少牌卡。`, questionOrder });
  } else if (!metadata) {
    issues.push({
      code: "unknown_card",
      message: `第${questionOrder}題牌名「${cardName}」不在標準78張牌中。`,
      questionOrder,
    });
  }

  return {
    id: `${groupId}-${String(questionOrder).padStart(2, "0")}`,
    groupId,
    observationDate: dateTime.observationDate,
    observationTime: dateTime.observationTime,
    observationDateTime: dateTime.observationDateTime,
    groupTitle,
    questionOrder,
    questionText,
    cardName,
    normalizedCardName: metadata?.name,
    arcanaType: metadata?.arcanaType,
    suit: metadata?.suit,
    rank: metadata?.rank,
    orientation: orientationLabel === "逆位" ? "reversed" : "upright",
    orientationLabel: orientationLabel ?? "正位",
    createdAt,
    issues,
  };
}

export function parseTarotRecordDraft(input: string): TarotRecordParseResult {
  const normalizedInput = input.trim().replace(/\r\n?/g, "\n");
  const lines = normalizedInput.split("\n").map((line) => line.trim()).filter(Boolean);
  const issues: TarotRecordParseIssue[] = [];
  if (lines.length === 0 || questionPrefixPattern.test(lines[0]) || parseObservationDateTime(lines[0])) {
    return { group: null, issues: [{ code: "missing_title", message: "找不到題組標題。" }] };
  }

  const groupTitle = lines[0].trim();
  const dateTime = parseObservationDateTime(normalizedInput);
  if (!dateTime) {
    const hasDateLikeText = /\d{2,4}\s*\/\s*\d{1,2}\s*\/\s*\d{1,2}/.test(normalizedInput);
    issues.push({
      code: hasDateLikeText ? "invalid_datetime" : "missing_datetime",
      message: hasDateLikeText ? "日期格式無法辨識。" : "找不到日期時間。",
    });
    return { group: null, issues };
  }

  const groupId = createGroupId(dateTime.observationDate, dateTime.observationTime);
  const createdAt = new Date().toISOString();
  const records = lines
    .map((line) => buildQuestionDraft(line, groupId, groupTitle, dateTime, createdAt))
    .filter((record): record is ParsedTarotRecordDraft => record !== null);

  if (!isSupportedQuestionCount(records.length)) {
    issues.push({
      code: "invalid_question_count",
      message: `辨識到${records.length}題，必須正好為 3 題（三牌陣）或 5 題（五牌陣）。`,
    });
  }

  const orders = records.map((record) => record.questionOrder);
  if (isSupportedQuestionCount(orders.length) && !hasValidSequentialOrders(orders, orders.length)) {
    issues.push({
      code: "invalid_question_order",
      message: `題序必須完整且固定為 1 至 ${orders.length}。`,
    });
  }
  records.forEach((record) => issues.push(...record.issues));

  const orderedRecords = records.sort((a, b) => a.questionOrder - b.questionOrder);
  const group: ParsedTarotGroupDraft = {
    groupId,
    groupTitle,
    observationDate: dateTime.observationDate,
    observationTime: dateTime.observationTime,
    observationDateTime: dateTime.observationDateTime,
    originalDateText: dateTime.originalDateText,
    importSource: "manual_text",
    drawMode: orderedRecords.length === 3 ? "three" : orderedRecords.length === 5 ? "five" : undefined,
    // P2 / P4-R08：文字貼上路徑顯式標記 manual_input，不偽造公式模式、drawResultId 或時區
    drawProvenance: {
      provenanceType: "manual_input",
      operationMode: "manual_entry",
      formulaMode: null,
      algorithmVersion: null,
      nativeDrawMethod: null,
      drawBatchId: null,
      sessionId: null,
      sessionResetBoundary: "reset_or_unknown",
      mappingTableSha256: null,
      timezone: null,
      perCardEvidence: orderedRecords.map((rec) => ({
        position: rec.questionOrder,
        rawDate: dateTime.observationDate,
        rawTime: dateTime.observationTime,
        timePrecision: "minute",
        timezone: null,
        seedText: null,
        seedHex: null,
        mappingTableSha256: null,
        sequence: rec.sequence ?? null,
        chosenRank: null,
        excludedSequencesSnapshot: null,
        perCardDrawResultId: null,
        orientation: rec.orientation,
        orientationRngMethod: "manual_input",
        orientationRngEventId: null,
      })),
      derivedReplay: null,
    },
    records: orderedRecords,
  };
  group.fingerprint = createTarotRecordFingerprint(group);
  return { group, issues };
}

export function validateParsedTarotGroup(group: ParsedTarotGroupDraft): TarotRecordParseIssue[] {
  const issues: TarotRecordParseIssue[] = [];
  const count = group.records.length;
  if (!isSupportedQuestionCount(count)) {
    issues.push({
      code: "invalid_question_count",
      message: `辨識到${count}題，必須正好為 3 題（三牌陣）或 5 題（五牌陣）。`,
    });
  }
  const orders = group.records.map((record) => record.questionOrder);
  if (isSupportedQuestionCount(count) && !hasValidSequentialOrders(orders, count)) {
    issues.push({ code: "invalid_question_order", message: `題序必須完整且固定為 1 至 ${count}。` });
  }
  for (const record of group.records) {
    if (!record.questionText.trim()) {
      issues.push({ code: "missing_question", message: `第${record.questionOrder}題缺少題目文字。`, questionOrder: record.questionOrder });
    }
    const metadata = getTarotCardMetadata(record.cardName);
    if (!metadata) {
      issues.push({ code: "unknown_card", message: `第${record.questionOrder}題牌名「${record.cardName}」不在標準78張牌中。`, questionOrder: record.questionOrder });
    }
    if (!(["正位", "逆位"] as string[]).includes(record.orientationLabel)) {
      issues.push({ code: "missing_orientation", message: `第${record.questionOrder}題缺少正逆位。`, questionOrder: record.questionOrder });
    }
    if (record.questionText.trim().length > 0 && record.questionText.trim().length < 4) {
      issues.push({ code: "short_question", severity: "warning", field: "questionText", message: `第${record.questionOrder}題題目文字較短，建議確認內容。`, questionOrder: record.questionOrder });
    }
  }
  if (group.sequences && isSupportedQuestionCount(count) && group.sequences.length !== count) {
    issues.push({ code: "invalid_sequence_count", message: `序號若有保存，必須正好包含 ${count} 個序號。`, field: "sequence" });
  }
  return issues;
}

export function finalizeParsedTarotGroup(group: ParsedTarotGroupDraft): ParsedTarotGroup {
  const validationIssues = validateParsedTarotGroup(group);
  const blockingIssues = validationIssues.filter((issue) => issue.severity !== "warning");
  if (blockingIssues.length > 0) throw new TarotRecordParseError(blockingIssues);
  const records: ParsedTarotRecord[] = group.records.map((record) => {
    const metadata = getTarotCardMetadata(record.cardName);
    if (!metadata) throw new Error(`第${record.questionOrder}題牌名無效。`);
    const { issues: _issues, ...recordWithoutIssues } = record;
    void _issues;
    return {
      ...recordWithoutIssues,
      normalizedCardName: metadata.name,
      arcanaType: metadata.arcanaType,
      suit: metadata.suit,
      rank: metadata.rank,
      orientation: record.orientationLabel === "正位" ? "upright" : "reversed",
    };
  });
  const primaryResearchDirection = group.primaryResearchDirection ?? null;
  // P1 / P4-R05：保留次方向原序（不呼叫 .sort()）
  const secondaryResearchDirections = [...new Set(
    (group.secondaryResearchDirections ?? []).filter((code) => code && code !== primaryResearchDirection),
  )];
  const hasResearchDirection = Boolean(primaryResearchDirection) || secondaryResearchDirections.length > 0;
  const researchDirectionCodingSource = hasResearchDirection
    ? (group.researchDirectionCodingSource ?? null)
    : null;

  const recordsWithDirections = records.map((rec) => ({
    ...rec,
    primaryResearchDirection,
    secondaryResearchDirections,
    researchDirectionCodingSource,
  }));
  const finalized = {
    ...group,
    primaryResearchDirection,
    secondaryResearchDirections,
    researchDirectionCodingSource,
    records: recordsWithDirections,
  };
  finalized.fingerprint = createTarotRecordFingerprint(finalized);
  return finalized;
}

export function parseTarotRecordText(input: string): ParsedTarotGroup {
  const result = parseTarotRecordDraft(input);
  const parseErrors = result.issues.filter((issue) => issue.severity !== "warning");
  if (!result.group || parseErrors.length > 0) throw new TarotRecordParseError(parseErrors);
  const validationIssues = validateParsedTarotGroup(result.group);
  const validationErrors = validationIssues.filter((issue) => issue.severity !== "warning");
  if (validationErrors.length > 0) throw new TarotRecordParseError(validationErrors);
  return finalizeParsedTarotGroup(result.group);
}

export function updateDraftCardName(record: ParsedTarotRecordDraft, cardName: string): ParsedTarotRecordDraft {
  const normalizedCardName = normalizeTarotCardName(cardName);
  const metadata = normalizedCardName ? getTarotCardMetadata(normalizedCardName) : null;
  const remainingIssues = record.issues.filter((issue) => issue.code !== "unknown_card" && issue.code !== "missing_card");
  return {
    ...record,
    cardName,
    normalizedCardName: metadata?.name,
    arcanaType: metadata?.arcanaType,
    suit: metadata?.suit,
    rank: metadata?.rank,
    issues: metadata ? remainingIssues : [...remainingIssues, {
      code: "unknown_card",
      message: `第${record.questionOrder}題牌名「${cardName}」不在標準78張牌中。`,
      questionOrder: record.questionOrder,
    }],
  };
}
