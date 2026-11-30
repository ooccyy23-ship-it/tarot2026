import type { TarotFullBackupPayload } from "./tarotRecordBackup";

export type BackupInspectionResult = {
  valid: boolean;
  errors: string[];
  warnings: string[];
  exportedAt: string;
  schemaVersion: number;
  groupCount: number;
  recordCount: number;
  questionedGroupCount: number;
  openObservationGroupCount: number;
  timeAnalysisCount: number;
  importedArchiveSetCount: number;
  importedArchiveRecordCount: number;
  dateFrom: string;
  dateTo: string;
  localRngTotal: number;
  cloudRngTotal: number;
};

export function inspectTarotBackupJson(rawText: string): BackupInspectionResult {
  const emptyFail = (error: string): BackupInspectionResult => ({
    valid: false,
    errors: [error],
    warnings: [],
    exportedAt: "",
    schemaVersion: 0,
    groupCount: 0,
    recordCount: 0,
    questionedGroupCount: 0,
    openObservationGroupCount: 0,
    timeAnalysisCount: 0,
    importedArchiveSetCount: 0,
    importedArchiveRecordCount: 0,
    dateFrom: "",
    dateTo: "",
    localRngTotal: 0,
    cloudRngTotal: 0,
  });

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return emptyFail("無法解析 JSON 格式，請確認檔案未損毀且為本系統匯出的 .json 備份檔。");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return emptyFail("備份檔最外層必須為 JSON 物件。");
  }

  const data = parsed as Partial<TarotFullBackupPayload>;
  const errors: string[] = [];
  const warnings: string[] = [];

  if (data.app !== "tarot2026") {
    errors.push("檔案缺少 app: \"tarot2026\" 識別欄位，可能不是本系統的備份檔。");
  }
  if (data.schemaVersion !== 1) {
    errors.push(`不支援的備份檔版本（schemaVersion: ${String(data.schemaVersion ?? "缺少")}）。`);
  }
  if (!Array.isArray(data.groups)) {
    errors.push("缺少 groups 陣列欄位。");
  }
  if (!Array.isArray(data.records)) {
    errors.push("缺少 records 陣列欄位。");
  }

  if (errors.length > 0) {
    return {
      ...emptyFail(errors[0]),
      errors,
    };
  }

  const groups = data.groups!;
  const records = data.records!;
  const timeAnalyses = Array.isArray(data.timeAnalyses) ? data.timeAnalyses : [];
  const importedArchiveSets = Array.isArray(data.archiveSettings?.archivedSets)
    ? data.archiveSettings!.archivedSets
    : [];
  const importedArchiveRecordsMap = data.importedArchiveRecords && typeof data.importedArchiveRecords === "object"
    ? data.importedArchiveRecords
    : {};
  const importedArchiveRecordCount = Object.values(importedArchiveRecordsMap).reduce(
    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
    0,
  );

  const dates = records
    .map((item) => (typeof item?.observationDate === "string" ? item.observationDate : ""))
    .filter(Boolean)
    .sort();

  const summaryGroupCount = data.summary?.groupCount;
  const summaryRecordCount = data.summary?.recordCount;
  if (typeof summaryGroupCount === "number" && summaryGroupCount !== groups.length) {
    warnings.push(`摘要題組數（${summaryGroupCount}）與實際 groups 筆數（${groups.length}）略有出入。`);
  }
  if (typeof summaryRecordCount === "number" && summaryRecordCount !== records.length) {
    warnings.push(`摘要單牌數（${summaryRecordCount}）與實際 records 筆數（${records.length}）略有出入。`);
  }
  if (records.length !== groups.length * 5) {
    warnings.push(`單牌數（${records.length}）非題組數 × 5（${groups.length * 5}），可能曾刪除個別單張牌。`);
  }

  const questionedGroupCount = groups.filter((group) => group.recordType !== "open_observation").length;
  const openObservationGroupCount = groups.filter((group) => group.recordType === "open_observation").length;

  return {
    valid: true,
    errors,
    warnings,
    exportedAt: typeof data.exportedAt === "string" ? data.exportedAt : "",
    schemaVersion: 1,
    groupCount: groups.length,
    recordCount: records.length,
    questionedGroupCount,
    openObservationGroupCount,
    timeAnalysisCount: timeAnalyses.length,
    importedArchiveSetCount: importedArchiveSets.length,
    importedArchiveRecordCount,
    dateFrom: dates[0] ?? data.summary?.dateFrom ?? "",
    dateTo: dates[dates.length - 1] ?? data.summary?.dateTo ?? "",
    localRngTotal: Number(data.rngAudit?.local?.total ?? 0) || 0,
    cloudRngTotal: Number(data.rngAudit?.cloud?.total ?? 0) || 0,
  };
}
