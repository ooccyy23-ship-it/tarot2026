import type { TarotBackupExportScope, TarotFullBackupPayload } from "./tarotRecordBackup";

export type BackupInspectionResult = {
  valid: boolean;
  errors: string[];
  warnings: string[];
  exportScope: TarotBackupExportScope;
  selectionLabel: string;
  exportedAt: string;
  schemaVersion: number;
  groupCount: number;
  recordCount: number;
  questionedGroupCount: number;
  openObservationGroupCount: number;
  timeAnalysisCount: number;
  answerCoverageCount: number;
  importedArchiveSetCount: number;
  importedArchiveGroupCount: number;
  importedArchiveRecordCount: number;
  totalGroupCount: number;
  totalRecordCount: number;
  dateFrom: string;
  dateTo: string;
  allDataDateFrom: string;
  allDataDateTo: string;
  localRngTotal: number;
  cloudRngTotal: number;
};

export function inspectTarotBackupJson(rawText: string): BackupInspectionResult {
  const emptyFail = (error: string): BackupInspectionResult => ({
    valid: false,
    errors: [error],
    warnings: [],
    exportScope: "full_backup",
    selectionLabel: "",
    exportedAt: "",
    schemaVersion: 0,
    groupCount: 0,
    recordCount: 0,
    questionedGroupCount: 0,
    openObservationGroupCount: 0,
    timeAnalysisCount: 0,
    answerCoverageCount: 0,
    importedArchiveSetCount: 0,
    importedArchiveGroupCount: 0,
    importedArchiveRecordCount: 0,
    totalGroupCount: 0,
    totalRecordCount: 0,
    dateFrom: "",
    dateTo: "",
    allDataDateFrom: "",
    allDataDateTo: "",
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

  const exportScope: TarotBackupExportScope = data.exportScope === "selected_eras" ? "selected_eras" : "full_backup";
  const selectionLabel = typeof data.selection?.label === "string" ? data.selection.label : "";
  const groups = data.groups!;
  const records = data.records!;
  const timeAnalyses = Array.isArray(data.timeAnalyses) ? data.timeAnalyses : [];
  const answerCoverageAssessments = Array.isArray(data.answerCoverageAssessments)
    ? data.answerCoverageAssessments
    : [];
  const importedArchiveSets = Array.isArray(data.archiveSettings?.archivedSets)
    ? data.archiveSettings!.archivedSets
    : [];
  const importedArchiveRecordsMap = data.importedArchiveRecords && typeof data.importedArchiveRecords === "object"
    ? data.importedArchiveRecords
    : {};
  const importedArchiveRecordList = Object.values(importedArchiveRecordsMap).flatMap((list) => (
    Array.isArray(list) ? list : []
  ));
  const importedArchiveRecordCount = importedArchiveRecordList.length;
  const importedArchiveGroupCount = new Set(
    importedArchiveRecordList
      .map((item) => (typeof item?.groupId === "string" ? item.groupId : ""))
      .filter(Boolean),
  ).size;

  const dates = records
    .map((item) => (typeof item?.observationDate === "string" ? item.observationDate : ""))
    .filter(Boolean)
    .sort();
  const allDates = [...records, ...importedArchiveRecordList]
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
  const expectedRecordTotal = groups.reduce((sum, group) => sum + (group.recordCount || 5), 0);
  if (records.length !== expectedRecordTotal) {
    warnings.push(`單牌數（${records.length}）與各題組加總牌數（${expectedRecordTotal}）不符，可能曾刪除個別單張牌。`);
  }
  if (
    exportScope === "full_backup"
    && importedArchiveSets.length > 0
    && importedArchiveRecordCount === 0
  ) {
    warnings.push(`封存設定記載有 ${importedArchiveSets.length} 份歷史封存集，但備份檔未包含任何封存單牌內容（可能匯出當時封存集讀取失敗）。`);
  }
  if (Array.isArray(data.summary?.failedArchiveSetIds) && data.summary!.failedArchiveSetIds.length > 0) {
    warnings.push(`匯出當時有 ${data.summary!.failedArchiveSetIds.length} 份歷史封存集讀取失敗，未納入此檔。`);
  }

  const questionedGroupCount = groups.filter((group) => group.recordType !== "open_observation").length;
  const openObservationGroupCount = groups.filter((group) => group.recordType === "open_observation").length;
  const totalGroupCount = exportScope === "selected_eras" ? groups.length : groups.length + importedArchiveGroupCount;
  const totalRecordCount = exportScope === "selected_eras" ? records.length : records.length + importedArchiveRecordCount;

  return {
    valid: true,
    errors,
    warnings,
    exportScope,
    selectionLabel,
    exportedAt: typeof data.exportedAt === "string" ? data.exportedAt : "",
    schemaVersion: 1,
    groupCount: groups.length,
    recordCount: records.length,
    questionedGroupCount,
    openObservationGroupCount,
    timeAnalysisCount: timeAnalyses.length,
    answerCoverageCount: answerCoverageAssessments.length,
    importedArchiveSetCount: exportScope === "selected_eras" ? 0 : importedArchiveSets.length,
    importedArchiveGroupCount: exportScope === "selected_eras" ? 0 : importedArchiveGroupCount,
    importedArchiveRecordCount: exportScope === "selected_eras" ? 0 : importedArchiveRecordCount,
    totalGroupCount,
    totalRecordCount,
    dateFrom: dates[0] ?? data.summary?.dateFrom ?? "",
    dateTo: dates[dates.length - 1] ?? data.summary?.dateTo ?? "",
    allDataDateFrom: allDates[0] ?? dates[0] ?? data.summary?.allDataDateFrom ?? "",
    allDataDateTo: allDates[allDates.length - 1] ?? dates[dates.length - 1] ?? data.summary?.allDataDateTo ?? "",
    localRngTotal: Number(data.rngAudit?.local?.total ?? 0) || 0,
    cloudRngTotal: Number(data.rngAudit?.cloud?.total ?? 0) || 0,
  };
}
