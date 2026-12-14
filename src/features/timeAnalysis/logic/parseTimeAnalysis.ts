import {
  getTarotCardMetadata,
  tarotCardInputAliases,
} from "../../../data/tarotCardCatalog";
import { N_MODEL_CONSTRUCT_BY_NAME } from "../../trends/data/nModelConstructDictionary";
import { createTarotRecordFingerprint } from "../../records/logic/tarotRecordFingerprint";
import { parseObservationDateTime } from "../../records/parser/observationDateTime";
import type {
  ParsedTarotGroup,
  ParsedTarotRecord,
  TarotOrientation,
  TarotOrientationLabel,
} from "../../records/types/tarotRecord";
import {
  TIME_ANALYSIS_RULE_VERSION,
  type TimeAnalysisParseIssue,
  type TimeAnalysisParseResult,
  type TimeAnalysisRecord,
  type TimeAnalysisReserveCard,
  type TimeAnalysisSpreadType,
  type TimeAnalysisWindowItem,
  type TimeSymbolTag,
} from "../types/timeAnalysis";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const CARD_SUFFIX_PATTERN = new RegExp(
  `(${tarotCardInputAliases.map(escapeRegExp).join("|")})\\s*$`,
  "i",
);

const ORIENTATION_SUFFIX_PATTERN = /(正位|逆位)\s*$/;
const ITEM_PREFIX_PATTERN = /^\s*(?:第\s*([1-5一二三四五])\s*[題牌]\s*[｜|:：.、．]?|([0-9]+)\s*[.、．]|([①②③④⑤]))\s*(.*?)\s*$/;
const RESERVE_PREFIX_PATTERN = /^備用牌\s*[:：｜|]?\s*(.+)$/;
const WINDOW_DATE_PATTERN = /^(\d{3,4})[/-](\d{1,2})[/-](\d{1,2})\s*[－—–\-~～至]\s*(?:(\d{3,4})[/-])?(\d{1,2})[/-](\d{1,2})\s*[｜|：:]?\s*(.*)$/;
const STANDALONE_DATETIME_PATTERN = /^\d{2,4}\s*[/-]\s*\d{1,2}\s*[/-]\s*\d{1,2}(?:\s*[（(][^）)]*[）)])?\s+\d{1,2}:\d{2}$/;
const OBSERVATION_NOTE_PREFIX_PATTERN = /^(?:觀測|問題|題目|說明)\s*[:：｜|]\s*(.+)$/;

const CIRCLED_NUMBERS: Record<string, number> = {
  "①": 1,
  "②": 2,
  "③": 3,
  "④": 4,
  "⑤": 5,
};

const CHINESE_NUMERALS: Record<string, number> = {
  "一": 1,
  "二": 2,
  "三": 3,
  "四": 4,
  "五": 5,
};

function parseOrderToken(token: string | undefined): number | undefined {
  if (!token) return undefined;
  if (CHINESE_NUMERALS[token] !== undefined) return CHINESE_NUMERALS[token];
  const parsed = Number(token);
  return Number.isInteger(parsed) ? parsed : undefined;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return check.getUTCFullYear() === year
    && check.getUTCMonth() === month - 1
    && check.getUTCDate() === day;
}

function addDays(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + delta));
  return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`;
}

export function deriveDefaultCardSymbolism(
  normalizedCardName: string,
  orientation: TarotOrientation,
): {
  symbolTags: TimeSymbolTag[];
  symbolicTheme: string;
  balanceReminder: string;
  nonInference: string;
} {
  const entry = N_MODEL_CONSTRUCT_BY_NAME[normalizedCardName];
  const tags = new Set<TimeSymbolTag>();

  if (entry) {
    switch (entry.category) {
      case "ACTION_MOMENTUM":
        tags.add("action_communication");
        break;
      case "EMOTIONAL_CONNECTION":
        tags.add("emotion");
        if (entry.cardName.includes("騎士") || entry.cardName.includes("侍者")) {
          tags.add("action_communication");
        }
        break;
      case "EMOTIONAL_LOSS":
        tags.add("emotion");
        tags.add("obstacle_ending");
        break;
      case "RELATIONSHIP_STRUCTURE":
        tags.add("commitment");
        tags.add("life_arrangement");
        break;
      case "STABILITY_HOLDING":
        tags.add("life_arrangement");
        break;
      case "DEFENSE_LIMITATION":
      case "UNCERTAINTY":
        tags.add("obstacle_ending");
        break;
      case "TRANSFORMATION_CHANGE":
        tags.add("obstacle_ending");
        tags.add("life_arrangement");
        break;
      case "COGNITIVE_PROCESSING":
        tags.add("action_communication");
        break;
      case "WAITING_EVALUATION":
        tags.add("life_arrangement");
        break;
    }
    if (entry.domain === "EMOTION") tags.add("emotion");
    if (entry.domain === "REALITY_RESOURCE") tags.add("life_arrangement");
  }

  if (tags.size === 0) tags.add("life_arrangement");

  const symbolicTheme = entry
    ? `${entry.primaryConstruct}（系統基礎構念）`
    : `${normalizedCardName}（待補充象徵主題）`;

  const balanceReminder = orientation === "upright"
    ? "正位須同時留意陰影與預期落差風險；不將正位視為必然發生或時間提前。"
    : "逆位須同時檢視阻礙與可能轉機；不將逆位直接當成時間延後或必然無事件。";

  const nonInference = "象徵匹配不等於事件證據，不得據此宣稱此窗口的客觀事件機率較高，或直接指定特定行動者。";

  return {
    symbolTags: [...tags],
    symbolicTheme,
    balanceReminder,
    nonInference,
  };
}

function extractCardAndOrientation(text: string): {
  remainingText: string;
  cardName: string;
  normalizedCardName: string | null;
  orientation: TarotOrientation | null;
  orientationLabel: TarotOrientationLabel | null;
} {
  const cleaned = text.trim();
  const orientationMatch = ORIENTATION_SUFFIX_PATTERN.exec(cleaned);
  if (!orientationMatch) {
    return {
      remainingText: cleaned,
      cardName: "",
      normalizedCardName: null,
      orientation: null,
      orientationLabel: null,
    };
  }
  const orientationLabel = orientationMatch[1] as TarotOrientationLabel;
  const orientation: TarotOrientation = orientationLabel === "逆位" ? "reversed" : "upright";
  const withoutOrientation = cleaned.slice(0, orientationMatch.index).trim();
  const cardMatch = CARD_SUFFIX_PATTERN.exec(withoutOrientation);
  if (!cardMatch) {
    return {
      remainingText: withoutOrientation,
      cardName: "",
      normalizedCardName: null,
      orientation,
      orientationLabel,
    };
  }
  const rawCardName = cardMatch[1].trim();
  const metadata = getTarotCardMetadata(rawCardName);
  const remainingText = withoutOrientation
    .slice(0, cardMatch.index)
    .replace(/[｜|:：]\s*$/, "")
    .trim();

  return {
    remainingText,
    cardName: rawCardName,
    normalizedCardName: metadata?.name ?? null,
    orientation,
    orientationLabel,
  };
}

function normalizeWindowYear(rawYear: number): number {
  return rawYear >= 100 && rawYear < 1000 ? rawYear + 1911 : rawYear;
}

export function parseWindowRange(text: string): {
  startDate?: string;
  endDate?: string;
  rest: string;
  invalidDate?: boolean;
} {
  const match = WINDOW_DATE_PATTERN.exec(text.trim());
  if (!match) return { rest: text.trim() };

  const startYear = normalizeWindowYear(Number(match[1]));
  const startMonth = Number(match[2]);
  const startDay = Number(match[3]);
  const endMonth = Number(match[5]);
  const endDay = Number(match[6]);
  let endYear = match[4] ? normalizeWindowYear(Number(match[4])) : startYear;

  if (!match[4] && (endMonth < startMonth || (endMonth === startMonth && endDay < startDay))) {
    endYear = startYear + 1;
  }

  if (!isValidCalendarDate(startYear, startMonth, startDay) || !isValidCalendarDate(endYear, endMonth, endDay)) {
    return { rest: match[7].trim(), invalidDate: true };
  }

  return {
    startDate: `${startYear}-${pad2(startMonth)}-${pad2(startDay)}`,
    endDate: `${endYear}-${pad2(endMonth)}-${pad2(endDay)}`,
    rest: match[7].trim(),
  };
}

function detectSpreadType(
  title: string,
  windows: TimeAnalysisWindowItem[],
  reserveCards: TimeAnalysisReserveCard[],
): TimeAnalysisSpreadType {
  if (/傳統|占星|花色對應/.test(title)) return "traditional";
  const datedCount = windows.filter((item) => item.startDate && item.endDate).length;
  if (datedCount === 0) return "five_condition";
  if (windows.length === 3 && datedCount === 3) return "three_window";
  if (windows.length === 5 && datedCount === 5) return "five_window";
  if (windows.length === 5 && datedCount === 3 && reserveCards.length === 0) return "five_time_condition";
  return datedCount >= 4 ? "five_window" : "three_window";
}

function checkWindowContinuity(
  windows: TimeAnalysisWindowItem[],
  issues: TimeAnalysisParseIssue[],
): "continuous" | "gapped" | "overlapped" | "none" {
  const dated = windows.filter((item) => item.startDate && item.endDate);
  if (dated.length === 0) return "none";

  let overlapped = false;
  let gapped = false;

  for (let i = 0; i < dated.length; i += 1) {
    const current = dated[i];
    if (current.startDate! > current.endDate!) {
      overlapped = true;
      issues.push({
        severity: "error",
        message: `第 ${current.order} 窗口的開始日期晚於結束日期（${current.startDate} > ${current.endDate}）。`,
      });
    }
    if (i > 0) {
      const prev = dated[i - 1];
      if (current.startDate! <= prev.endDate!) {
        overlapped = true;
        issues.push({
          severity: "error",
          message: `第 ${prev.order} 與第 ${current.order} 時間窗口重疊（${prev.endDate} vs ${current.startDate}）。`,
        });
      } else if (addDays(prev.endDate!, 1) !== current.startDate!) {
        gapped = true;
        issues.push({
          severity: "warning",
          message: `第 ${prev.order} 與第 ${current.order} 時間窗口之間有間隔（${prev.endDate} → ${current.startDate}），請確認是否為刻意設定。`,
        });
      }
    }
  }

  if (overlapped) return "overlapped";
  if (gapped) return "gapped";
  return "continuous";
}

export function createTimeAnalysisGroupId(observationDate: string, observationTime: string): string {
  return `GRP-${observationDate.replace(/-/g, "")}-${observationTime.replace(":", "")}`;
}

export function parseTimeAnalysisText(input: string, now = new Date()): TimeAnalysisParseResult {
  const normalized = input.trim().replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n").map((line) => line.trim()).filter(Boolean);
  const issues: TimeAnalysisParseIssue[] = [];

  if (lines.length === 0) {
    return {
      record: null,
      issues: [{ severity: "error", message: "請貼上 T 模型觀測文字。" }],
      windowContinuity: "none",
      hasDuplicateCards: false,
    };
  }

  const title = lines[0];
  if (ITEM_PREFIX_PATTERN.test(title) || STANDALONE_DATETIME_PATTERN.test(title)) {
    issues.push({ severity: "error", message: "第一行需為觀測標題（例如：一、T模型｜近期新緣時間觀測）。" });
  }

  const standaloneDateLine = [...lines].reverse().find((line) => STANDALONE_DATETIME_PATTERN.test(line));
  const dateTime = parseObservationDateTime(standaloneDateLine ?? normalized);
  if (!dateTime) {
    issues.push({ severity: "error", message: "找不到抽牌日期與時間（例如：2026/11/20 23:44）。" });
  }

  const windows: TimeAnalysisWindowItem[] = [];
  const reserveCards: TimeAnalysisReserveCard[] = [];
  const bodyLines = lines.slice(1);

  for (let lineIndex = 0; lineIndex < bodyLines.length; lineIndex += 1) {
    const line = bodyLines[lineIndex];
    if (STANDALONE_DATETIME_PATTERN.test(line)) continue;

    // Standalone reserve line without numeric prefix (e.g. 備用牌：④ 06｜寶劍侍者正位；⑤ 15｜聖杯6正位)
    const directReserve = RESERVE_PREFIX_PATTERN.exec(line);
    if (directReserve) {
      const segments = directReserve[1].split(/[;；]/).map((seg) => seg.trim()).filter(Boolean);
      segments.forEach((segment) => {
        const orderMatch = ITEM_PREFIX_PATTERN.exec(segment);
        const order = orderMatch
          ? (parseOrderToken(orderMatch[1]) ?? parseOrderToken(orderMatch[2]) ?? CIRCLED_NUMBERS[orderMatch[3]] ?? (windows.length + reserveCards.length + 1))
          : windows.length + reserveCards.length + 1;
        const body = orderMatch ? orderMatch[4] : segment;
        const parsedCard = extractCardAndOrientation(body);
        if (!parsedCard.normalizedCardName || !parsedCard.orientation || !parsedCard.orientationLabel) {
          issues.push({ severity: "error", message: `備用牌「${segment}」缺少標準牌名或正逆位。` });
          return;
        }
        reserveCards.push({
          order,
          cardName: parsedCard.normalizedCardName,
          normalizedCardName: parsedCard.normalizedCardName,
          orientation: parsedCard.orientation,
          orientationLabel: parsedCard.orientationLabel,
        });
      });
      continue;
    }

    const prefixMatch = ITEM_PREFIX_PATTERN.exec(line);
    if (!prefixMatch) continue;

    const order =
      parseOrderToken(prefixMatch[1])
      ?? parseOrderToken(prefixMatch[2])
      ?? CIRCLED_NUMBERS[prefixMatch[3]]
      ?? (windows.length + reserveCards.length + 1);
    const content = prefixMatch[4].trim();

    // Numbered reserve line: e.g. 4.備用牌：權杖2逆位
    const numberedReserve = RESERVE_PREFIX_PATTERN.exec(content);
    if (numberedReserve) {
      const parsedCard = extractCardAndOrientation(numberedReserve[1]);
      if (!parsedCard.normalizedCardName || !parsedCard.orientation || !parsedCard.orientationLabel) {
        issues.push({ severity: "error", message: `第 ${order} 項備用牌無法辨識牌名或正逆位。` });
        continue;
      }
      reserveCards.push({
        order,
        cardName: parsedCard.normalizedCardName,
        normalizedCardName: parsedCard.normalizedCardName,
        orientation: parsedCard.orientation,
        orientationLabel: parsedCard.orientationLabel,
      });
      continue;
    }

    let parsedDate = parseWindowRange(content);
    let parsedCard = extractCardAndOrientation(parsedDate.rest);
    const extraNotes: string[] = [];

    // Multi-line card block support (e.g. 第一牌｜第一時間窗口 \n 2026/12/14–2026/12/15｜權杖3正位 \n 觀測：...)
    if (!parsedCard.normalizedCardName || !parsedCard.orientation || !parsedCard.orientationLabel) {
      const headerLabel = parsedDate.startDate ? parsedDate.rest : content;
      while (lineIndex + 1 < bodyLines.length) {
        const nextLine = bodyLines[lineIndex + 1];
        if (
          STANDALONE_DATETIME_PATTERN.test(nextLine)
          || RESERVE_PREFIX_PATTERN.test(nextLine)
          || ITEM_PREFIX_PATTERN.test(nextLine)
        ) {
          break;
        }
        lineIndex += 1;

        const obsMatch = OBSERVATION_NOTE_PREFIX_PATTERN.exec(nextLine);
        if (obsMatch) {
          extraNotes.push(obsMatch[1].trim());
          continue;
        }

        const nextDate = parseWindowRange(nextLine);
        if (nextDate.invalidDate) {
          parsedDate = nextDate;
          continue;
        }
        if (nextDate.startDate && nextDate.endDate && !parsedDate.startDate) {
          parsedDate = nextDate;
        }

        const candidateText = nextDate.startDate ? nextDate.rest : nextLine;
        const nextCard = extractCardAndOrientation(candidateText);
        if (nextCard.normalizedCardName && nextCard.orientation && nextCard.orientationLabel) {
          parsedCard = {
            ...nextCard,
            remainingText: [headerLabel, nextCard.remainingText].filter(Boolean).join("｜"),
          };
        } else if (candidateText) {
          extraNotes.push(candidateText);
        }
      }
    } else {
      // Also attach an immediately following 觀測：... line if present after a single-line item
      while (lineIndex + 1 < bodyLines.length) {
        const nextLine = bodyLines[lineIndex + 1];
        const obsMatch = OBSERVATION_NOTE_PREFIX_PATTERN.exec(nextLine);
        if (!obsMatch) break;
        lineIndex += 1;
        extraNotes.push(obsMatch[1].trim());
      }
    }

    if (parsedDate.invalidDate) {
      issues.push({ severity: "error", message: `第 ${order} 題的時間窗口日期無效，請確認日曆日期是否正確。` });
      continue;
    }

    if (!parsedCard.normalizedCardName || !parsedCard.orientation || !parsedCard.orientationLabel) {
      issues.push({ severity: "error", message: `第 ${order} 題缺少標準牌名或正逆位（需以「正位」或「逆位」結尾）。` });
      continue;
    }

    const combinedQuestion = [parsedCard.remainingText, ...extraNotes].filter(Boolean).join("｜");
    const defaults = deriveDefaultCardSymbolism(parsedCard.normalizedCardName, parsedCard.orientation);
    windows.push({
      order,
      startDate: parsedDate.startDate,
      endDate: parsedDate.endDate,
      questionText: combinedQuestion || `第 ${order} 牌位`,
      cardName: parsedCard.normalizedCardName,
      normalizedCardName: parsedCard.normalizedCardName,
      orientation: parsedCard.orientation,
      orientationLabel: parsedCard.orientationLabel,
      symbolTags: defaults.symbolTags,
      symbolicTheme: defaults.symbolicTheme,
      balanceReminder: defaults.balanceReminder,
      nonInference: defaults.nonInference,
      outcomeCode: "",
      outcomeDate: "",
      outcomeNote: "",
    });
  }

  windows.sort((a, b) => a.order - b.order);
  reserveCards.sort((a, b) => a.order - b.order);

  if (windows.length === 0) {
    issues.push({ severity: "error", message: "未辨識到任何主牌項目（請以 1.、2.、3. 或 第一牌、第二牌、第三牌 開頭並標示牌名與正逆位）。" });
  }

  const totalCards = windows.length + reserveCards.length;
  if (totalCards !== 3 && totalCards !== 5) {
    issues.push({
      severity: "error",
      message: `目前辨識到 ${totalCards} 張牌（主牌 ${windows.length} 張＋備用牌 ${reserveCards.length} 張）；加入全站統計需包含 3 張牌（三牌陣）或 5 張牌（例如 3 張主牌＋2 張備用牌，或 5 張主牌）。`,
    });
  }

  const allCardNames = [
    ...windows.map((item) => item.normalizedCardName),
    ...reserveCards.map((item) => item.normalizedCardName),
  ];
  const hasDuplicateCards = new Set(allCardNames).size !== allCardNames.length;
  if (hasDuplicateCards) {
    issues.push({
      severity: "warning",
      message: "偵測到同一輪有重複牌名；依 T 模型 V1.0 應為 78 張同輪不放回，請確認原始紀錄。",
    });
  }

  const windowContinuity = checkWindowContinuity(windows, issues);
  const blocking = issues.filter((item) => item.severity === "error");

  if (!dateTime || blocking.length > 0) {
    return {
      record: null,
      issues,
      windowContinuity,
      hasDuplicateCards,
    };
  }

  const createdAt = now.toISOString();
  const groupId = createTimeAnalysisGroupId(dateTime.observationDate, dateTime.observationTime);
  const spreadType = detectSpreadType(title, windows, reserveCards);

  const record: TimeAnalysisRecord = {
    groupId,
    ruleVersion: TIME_ANALYSIS_RULE_VERSION,
    spreadType,
    title,
    observationDate: dateTime.observationDate,
    observationTime: dateTime.observationTime,
    observationDateTime: dateTime.observationDateTime,
    windows,
    reserveCards,
    overallSummary: "",
    analysisSource: "system",
    rawInput: normalized,
    linkedToTarotRecords: true,
    createdAt,
    updatedAt: createdAt,
  };

  return {
    record,
    issues,
    windowContinuity,
    hasDuplicateCards,
  };
}

export function buildTarotGroupFromTimeAnalysis(analysis: TimeAnalysisRecord): ParsedTarotGroup {
  const combined: Array<{
    order: number;
    questionText: string;
    cardName: string;
    orientation: TarotOrientation;
    orientationLabel: TarotOrientationLabel;
  }> = [
    ...analysis.windows.map((item) => ({
      order: item.order,
      questionText: item.startDate && item.endDate
        ? `${item.startDate.replace(/-/g, "/")}－${item.endDate.replace(/-/g, "/")}｜${item.questionText}`
        : item.questionText,
      cardName: item.normalizedCardName,
      orientation: item.orientation,
      orientationLabel: item.orientationLabel,
    })),
    ...analysis.reserveCards.map((item) => ({
      order: item.order,
      questionText: "備用牌（T模型未納入時間窗口分析）",
      cardName: item.normalizedCardName,
      orientation: item.orientation,
      orientationLabel: item.orientationLabel,
    })),
  ].sort((a, b) => a.order - b.order);

  const records: ParsedTarotRecord[] = combined.map((item, index) => {
    const position = index + 1;
    const metadata = getTarotCardMetadata(item.cardName);
    if (!metadata) throw new Error(`第 ${position} 張牌「${item.cardName}」不在標準 78 張牌中。`);
    return {
      id: `${analysis.groupId}-${pad2(position)}`,
      groupId: analysis.groupId,
      observationDate: analysis.observationDate,
      observationTime: analysis.observationTime,
      observationDateTime: analysis.observationDateTime,
      groupTitle: analysis.title,
      questionOrder: position,
      position,
      questionText: item.questionText,
      recordType: "questioned",
      importSource: "manual_text",
      cardName: metadata.name,
      normalizedCardName: metadata.name,
      arcanaType: metadata.arcanaType,
      suit: metadata.suit,
      rank: metadata.rank,
      orientation: item.orientation,
      orientationLabel: item.orientationLabel,
      createdAt: analysis.createdAt,
    };
  });

  const group: ParsedTarotGroup = {
    groupId: analysis.groupId,
    groupTitle: analysis.title,
    observationDate: analysis.observationDate,
    observationTime: analysis.observationTime,
    observationDateTime: analysis.observationDateTime,
    originalDateText: `${analysis.observationDate} ${analysis.observationTime}`,
    importSource: "manual_text",
    recordType: "questioned",
    records,
  };
  group.fingerprint = createTarotRecordFingerprint(group);
  return group;
}

export function extractTimeAnalysesFromTarotRecords(records: ParsedTarotRecord[]): TimeAnalysisRecord[] {
  const byGroup = new Map<string, ParsedTarotRecord[]>();
  for (const record of records) {
    if (record.recordType === "open_observation") continue;
    const list = byGroup.get(record.groupId) ?? [];
    list.push(record);
    byGroup.set(record.groupId, list);
  }

  const derived: TimeAnalysisRecord[] = [];
  for (const [groupId, groupRecords] of byGroup.entries()) {
    const ordered = [...groupRecords].sort((a, b) => a.questionOrder - b.questionOrder);
    const head = ordered[0];
    if (!head) continue;

    const hasWindowText = ordered.some((item) => WINDOW_DATE_PATTERN.test(item.questionText));
    const hasTModelTitle = /T\s*模型|時間觀測|時間窗口/i.test(head.groupTitle);
    if (!hasWindowText && !hasTModelTitle) continue;

    const windows: TimeAnalysisWindowItem[] = [];
    const reserveCards: TimeAnalysisReserveCard[] = [];

    for (const item of ordered) {
      const parsedDate = parseWindowRange(item.questionText);
      const isReserveText = !parsedDate.startDate && /備用牌|不納入(?:時間窗口)?分析|^備用\b|^預備牌/.test(item.questionText.trim());
      if (isReserveText) {
        reserveCards.push({
          order: item.questionOrder,
          cardName: item.normalizedCardName,
          normalizedCardName: item.normalizedCardName,
          orientation: item.orientation,
          orientationLabel: item.orientationLabel,
        });
        continue;
      }
      const defaults = deriveDefaultCardSymbolism(item.normalizedCardName, item.orientation);
      windows.push({
        order: item.questionOrder,
        startDate: parsedDate.startDate,
        endDate: parsedDate.endDate,
        questionText: parsedDate.rest || item.questionText,
        cardName: item.normalizedCardName,
        normalizedCardName: item.normalizedCardName,
        orientation: item.orientation,
        orientationLabel: item.orientationLabel,
        symbolTags: defaults.symbolTags,
        symbolicTheme: defaults.symbolicTheme,
        balanceReminder: defaults.balanceReminder,
        nonInference: defaults.nonInference,
        outcomeCode: "",
        outcomeDate: "",
        outcomeNote: "",
      });
    }

    if (windows.length === 0) continue;

    derived.push({
      groupId,
      ruleVersion: TIME_ANALYSIS_RULE_VERSION,
      spreadType: detectSpreadType(head.groupTitle, windows, reserveCards),
      title: head.groupTitle,
      observationDate: head.observationDate,
      observationTime: head.observationTime,
      observationDateTime: head.observationDateTime,
      windows,
      reserveCards,
      overallSummary: "",
      analysisSource: "system",
      linkedToTarotRecords: true,
      createdAt: head.createdAt,
      updatedAt: head.updatedAt ?? head.createdAt,
    });
  }

  return derived.sort((a, b) => b.observationDateTime.localeCompare(a.observationDateTime));
}
