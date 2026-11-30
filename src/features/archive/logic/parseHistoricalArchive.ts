import { getTarotCardMetadata } from "../../../data/tarotCardCatalog";
import type {
  ParsedTarotRecord,
  TarotOrientation,
  TarotOrientationLabel,
  TarotRecordImportSource,
  TarotRecordType,
} from "../../records/types/tarotRecord";
import type { ParsedHistoricalArchiveResult } from "../types/archive";
import { formatExcelSerialDateTime } from "./readXlsxRows";

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** RFC-4180 compliant CSV parser supporting UTF-8 BOM, quoted fields, embedded commas & newlines. */
export function parseCsvMatrix(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function parseFlexibleDateTime(raw: string): {
  observationDate: string;
  observationTime: string;
  observationDateTime: string;
} | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Excel serial number (e.g. 46071.089583333334)
  if (/^\d{5}(?:\.\d+)?$/.test(trimmed)) {
    const converted = formatExcelSerialDateTime(Number(trimmed));
    if (converted) return parseFlexibleDateTime(converted);
  }

  // Standard YYYY-MM-DD HH:MM(:SS) or YYYY/MM/DD HH:MM(:SS) or ISO T separator
  const match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = match[4] !== undefined ? Number(match[4]) : 0;
  const minute = match[5] !== undefined ? Number(match[5]) : 0;
  const second = match[6] !== undefined ? Number(match[6]) : 0;

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  const observationDate = `${year}-${pad2(month)}-${pad2(day)}`;
  const observationTime = `${pad2(hour)}:${pad2(minute)}`;
  const observationDateTime = `${observationDate}T${observationTime}:${pad2(second)}`;
  return { observationDate, observationTime, observationDateTime };
}

function parseOrientation(raw: string): { orientation: TarotOrientation; label: TarotOrientationLabel } | null {
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === "正位" || cleaned === "upright" || cleaned === "正") {
    return { orientation: "upright", label: "正位" };
  }
  if (cleaned === "逆位" || cleaned === "reversed" || cleaned === "逆") {
    return { orientation: "reversed", label: "逆位" };
  }
  return null;
}

function headerIndex(headers: string[], candidates: string[]): number {
  const normalized = headers.map((item) => item.replace(/^\uFEFF/, "").trim().toLowerCase());
  for (const candidate of candidates) {
    const idx = normalized.indexOf(candidate.toLowerCase());
    if (idx >= 0) return idx;
  }
  return -1;
}

function extractHeadlineFromInterpretation(interpretation: string, fallbackOrder: number): string {
  const bracketMatch = /【([^】]{1,24})】/.exec(interpretation);
  if (bracketMatch) return `第 ${fallbackOrder} 牌位｜${bracketMatch[1].trim()}`;
  return `第 ${fallbackOrder} 牌位`;
}

function parseEarlyInterpretationRows(
  headers: string[],
  dataRows: string[][],
  archiveSetId: string,
): ParsedHistoricalArchiveResult {
  const timeIdx = headerIndex(headers, ["觀測時間", "日期時間", "抽牌時間"]);
  const groupIdx = headerIndex(headers, ["觀測組別", "題組", "組別"]);
  const cardIdx = headerIndex(headers, ["牌名", "牌卡", "卡名"]);
  const orientationIdx = headerIndex(headers, ["狀態分布", "正逆位", "狀態"]);
  const meaningIdx = headerIndex(headers, ["現實理論意義", "解讀", "意義", "備註"]);

  const warnings: string[] = [];
  let skippedRowCount = 0;

  type RawEntry = {
    rowNumber: number;
    observationDate: string;
    observationTime: string;
    observationDateTime: string;
    groupTitle: string;
    cardName: string;
    orientation: TarotOrientation;
    orientationLabel: TarotOrientationLabel;
    interpretation: string;
  };

  const entries: RawEntry[] = [];

  for (let i = 0; i < dataRows.length; i += 1) {
    const row = dataRows[i];
    const isEmpty = row.every((cell) => !cell || !cell.trim());
    if (isEmpty) continue;

    const rawTime = (row[timeIdx] ?? "").trim();
    const rawGroup = (row[groupIdx] ?? "").trim();
    const rawCard = (row[cardIdx] ?? "").trim();
    const rawOrientation = (row[orientationIdx] ?? "").trim();
    const rawMeaning = meaningIdx >= 0 ? (row[meaningIdx] ?? "").trim() : "";

    if (!rawCard && !rawTime) {
      skippedRowCount += 1;
      continue;
    }

    const dt = parseFlexibleDateTime(rawTime);
    const meta = getTarotCardMetadata(rawCard);
    const orient = parseOrientation(rawOrientation);

    if (!dt || !meta || !orient) {
      skippedRowCount += 1;
      if (warnings.length < 10) {
        warnings.push(
          `第 ${i + 2} 列資料不完整已略過（時間：${rawTime || "空"}、牌名：${rawCard || "空"}、正逆位：${rawOrientation || "空"}）。`,
        );
      }
      continue;
    }

    entries.push({
      rowNumber: i + 2,
      observationDate: dt.observationDate,
      observationTime: dt.observationTime,
      observationDateTime: dt.observationDateTime,
      groupTitle: rawGroup || "歷史觀測紀錄",
      cardName: meta.name,
      orientation: orient.orientation,
      orientationLabel: orient.label,
      interpretation: rawMeaning,
    });
  }

  // Group rows sharing (observationDateTime, groupTitle), splitting into 5-card batches if > 5.
  const groupedBuckets: RawEntry[][] = [];
  const openBucketIndexByKey = new Map<string, number>();

  for (const entry of entries) {
    const key = `${entry.observationDateTime}||${entry.groupTitle}`;
    const existingIndex = openBucketIndexByKey.get(key);
    if (existingIndex !== undefined && groupedBuckets[existingIndex].length < 5) {
      groupedBuckets[existingIndex].push(entry);
    } else {
      const nextIndex = groupedBuckets.length;
      groupedBuckets.push([entry]);
      openBucketIndexByKey.set(key, nextIndex);
    }
  }

  const records: ParsedTarotRecord[] = [];
  const usedGroupIds = new Set<string>();
  const nowIso = new Date().toISOString();

  groupedBuckets.forEach((bucket, bucketIdx) => {
    const head = bucket[0];
    const baseGroupId = `ARC-${head.observationDate.replace(/-/g, "")}-${head.observationTime.replace(":", "")}-${String(bucketIdx + 1).padStart(3, "0")}`;
    let groupId = baseGroupId;
    let suffix = 1;
    while (usedGroupIds.has(groupId)) {
      suffix += 1;
      groupId = `${baseGroupId}-${suffix}`;
    }
    usedGroupIds.add(groupId);

    bucket.forEach((item, index) => {
      const position = index + 1;
      const meta = getTarotCardMetadata(item.cardName)!;
      records.push({
        id: `${groupId}-${pad2(position)}`,
        groupId,
        observationDate: item.observationDate,
        observationTime: item.observationTime,
        observationDateTime: item.observationDateTime,
        groupTitle: item.groupTitle,
        questionOrder: position,
        position,
        questionText: extractHeadlineFromInterpretation(item.interpretation, position),
        recordType: "questioned",
        importSource: "manual_text",
        cardName: meta.name,
        normalizedCardName: meta.name,
        arcanaType: meta.arcanaType,
        suit: meta.suit,
        rank: meta.rank,
        orientation: item.orientation,
        orientationLabel: item.orientationLabel,
        interpretation: item.interpretation || undefined,
        archiveSetId,
        createdAt: `${item.observationDateTime}Z` || nowIso,
      });
    });
  });

  const dates = records.map((item) => item.observationDate).filter(Boolean).sort();
  return {
    format: "early_interpretation",
    records,
    groupCount: groupedBuckets.length,
    recordCount: records.length,
    dateFrom: dates[0] ?? "",
    dateTo: dates[dates.length - 1] ?? "",
    hasInterpretations: records.some((item) => Boolean(item.interpretation)),
    skippedRowCount,
    warnings,
  };
}

function parseStandardExportRows(
  headers: string[],
  dataRows: string[][],
  archiveSetId: string,
): ParsedHistoricalArchiveResult {
  const idIdx = headerIndex(headers, ["id"]);
  const groupIdIdx = headerIndex(headers, ["groupId"]);
  const recordTypeIdx = headerIndex(headers, ["recordType"]);
  const obsCodeIdx = headerIndex(headers, ["observationCode"]);
  const dateIdx = headerIndex(headers, ["observationDate"]);
  const timeIdx = headerIndex(headers, ["observationTime"]);
  const dateTimeIdx = headerIndex(headers, ["observationDateTime"]);
  const titleIdx = headerIndex(headers, ["groupTitle"]);
  const orderIdx = headerIndex(headers, ["questionOrder", "position"]);
  const questionIdx = headerIndex(headers, ["questionText"]);
  const cardIdx = headerIndex(headers, ["cardName", "normalizedCardName"]);
  const orientIdx = headerIndex(headers, ["orientation", "orientationLabel"]);
  const sourceIdx = headerIndex(headers, ["importSource"]);
  const createdIdx = headerIndex(headers, ["createdAt"]);

  const warnings: string[] = [];
  let skippedRowCount = 0;
  const records: ParsedTarotRecord[] = [];
  const groupIds = new Set<string>();

  for (let i = 0; i < dataRows.length; i += 1) {
    const row = dataRows[i];
    if (row.every((cell) => !cell || !cell.trim())) continue;

    const rawCard = (row[cardIdx] ?? "").trim();
    const rawOrient = (row[orientIdx] ?? "").trim();
    const rawDateTime = (row[dateTimeIdx] ?? "").trim()
      || `${(row[dateIdx] ?? "").trim()} ${(row[timeIdx] ?? "").trim()}`.trim();

    const meta = getTarotCardMetadata(rawCard);
    const orient = parseOrientation(rawOrient);
    const dt = parseFlexibleDateTime(rawDateTime);

    if (!meta || !orient || !dt) {
      skippedRowCount += 1;
      if (warnings.length < 10) {
        warnings.push(`第 ${i + 2} 列標準匯出格式欄位異常已略過（牌名：${rawCard || "空"}）。`);
      }
      continue;
    }

    const groupId = (row[groupIdIdx] ?? "").trim() || `ARC-${dt.observationDate.replace(/-/g, "")}-${dt.observationTime.replace(":", "")}`;
    const order = Math.max(1, Number(row[orderIdx]) || 1);
    const recordId = (row[idIdx] ?? "").trim() || `${groupId}-${pad2(order)}`;
    const rawType = (row[recordTypeIdx] ?? "").trim();
    const recordType: TarotRecordType = rawType === "open_observation" ? "open_observation" : "questioned";
    const rawSource = (row[sourceIdx] ?? "").trim();
    const importSource: TarotRecordImportSource | undefined = rawSource === "draw_result" || rawSource === "manual_text"
      ? rawSource
      : undefined;

    groupIds.add(groupId);
    records.push({
      id: recordId,
      groupId,
      recordType,
      observationCode: (row[obsCodeIdx] ?? "").trim() || undefined,
      observationDate: dt.observationDate,
      observationTime: dt.observationTime,
      observationDateTime: dt.observationDateTime,
      groupTitle: (row[titleIdx] ?? "").trim(),
      questionOrder: order,
      position: order,
      questionText: (row[questionIdx] ?? "").trim(),
      cardName: meta.name,
      normalizedCardName: meta.name,
      arcanaType: meta.arcanaType,
      suit: meta.suit,
      rank: meta.rank,
      orientation: orient.orientation,
      orientationLabel: orient.label,
      importSource,
      archiveSetId,
      createdAt: (row[createdIdx] ?? "").trim() || `${dt.observationDateTime}Z`,
    });
  }

  const dates = records.map((item) => item.observationDate).filter(Boolean).sort();
  return {
    format: "standard_export",
    records,
    groupCount: groupIds.size,
    recordCount: records.length,
    dateFrom: dates[0] ?? "",
    dateTo: dates[dates.length - 1] ?? "",
    hasInterpretations: false,
    skippedRowCount,
    warnings,
  };
}

export function parseHistoricalArchiveMatrix(
  matrix: string[][],
  archiveSetId = "preview",
): ParsedHistoricalArchiveResult {
  const firstNonEmptyIdx = matrix.findIndex((row) => row.some((cell) => cell && cell.trim()));
  if (firstNonEmptyIdx < 0) {
    throw new Error("檔案內容為空，無法解析任何歷史紀錄。");
  }

  const headers = matrix[firstNonEmptyIdx].map((cell) => cell.replace(/^\uFEFF/, "").trim());
  const dataRows = matrix.slice(firstNonEmptyIdx + 1);

  const isEarlyFormat = headerIndex(headers, ["觀測時間", "日期時間", "抽牌時間"]) >= 0
    && headerIndex(headers, ["牌名", "牌卡", "卡名"]) >= 0
    && headerIndex(headers, ["狀態分布", "正逆位", "狀態"]) >= 0;

  if (isEarlyFormat) {
    const result = parseEarlyInterpretationRows(headers, dataRows, archiveSetId);
    if (result.recordCount === 0) {
      throw new Error("已偵測為早期解讀格式，但找不到有效的牌卡資料列，請確認欄位內容。");
    }
    return result;
  }

  const isStandardFormat = headerIndex(headers, ["cardName", "normalizedCardName"]) >= 0
    && headerIndex(headers, ["observationDate", "observationDateTime"]) >= 0;

  if (isStandardFormat) {
    const result = parseStandardExportRows(headers, dataRows, archiveSetId);
    if (result.recordCount === 0) {
      throw new Error("已偵測為系統標準匯出 CSV 格式，但找不到有效的牌卡資料列。");
    }
    return result;
  }

  throw new Error(
    "無法辨識此檔案欄位。請確認表頭包含「觀測時間、觀測組別、牌名、狀態分布（可選：現實理論意義）」或系統標準匯出 CSV 表頭。",
  );
}

export function parseHistoricalArchiveCsv(
  csvText: string,
  archiveSetId = "preview",
): ParsedHistoricalArchiveResult {
  return parseHistoricalArchiveMatrix(parseCsvMatrix(csvText), archiveSetId);
}
