import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import {
  extractArchiveSetId,
  type ArchiveEraOption,
  type ArchiveEraSelection,
  type ArchiveSettings,
} from "../types/archive";

function formatShortRange(from: string, to: string): string {
  if (!from && !to) return "";
  if (from && to) return `${from.replace(/-/g, "/")}–${to.replace(/-/g, "/")}`;
  return (from || to).replace(/-/g, "/");
}

export function filterFirestoreRecordsByEra(
  records: ParsedTarotRecord[],
  settings: ArchiveSettings,
  era: ArchiveEraSelection,
): ParsedTarotRecord[] {
  if (!settings.cutoffEnabled) {
    if (era === "legacy_firestore") return [];
    return records;
  }

  if (era === "active") {
    return records.filter((record) => record.observationDate >= settings.activeEraStartDate);
  }

  if (era === "legacy_firestore") {
    return records.filter((record) => record.observationDate <= settings.legacyCutoffDate);
  }

  if (era === "all") {
    return records;
  }

  return [];
}

export function resolveEraRecords(input: {
  firestoreRecords: ParsedTarotRecord[];
  importedRecordsBySetId: Record<string, ParsedTarotRecord[]>;
  settings: ArchiveSettings;
  era: ArchiveEraSelection;
}): ParsedTarotRecord[] {
  const { firestoreRecords, importedRecordsBySetId, settings, era } = input;
  const archiveSetId = extractArchiveSetId(era);

  if (archiveSetId) {
    return importedRecordsBySetId[archiveSetId] ?? [];
  }

  if (era === "all") {
    const importedAll = settings.archivedSets.flatMap((meta) => importedRecordsBySetId[meta.id] ?? []);
    return [...firestoreRecords, ...importedAll];
  }

  return filterFirestoreRecordsByEra(firestoreRecords, settings, era);
}

export function countLegacyRecords(records: ParsedTarotRecord[], cutoffDate: string): {
  recordCount: number;
  groupCount: number;
  dateFrom: string;
  dateTo: string;
} {
  const legacy = records.filter((record) => record.observationDate <= cutoffDate);
  const dates = legacy.map((record) => record.observationDate).filter(Boolean).sort();
  return {
    recordCount: legacy.length,
    groupCount: new Set(legacy.map((record) => record.groupId)).size,
    dateFrom: dates[0] ?? "",
    dateTo: dates[dates.length - 1] ?? "",
  };
}

export function countActiveEraRecords(records: ParsedTarotRecord[], activeStartDate: string): {
  recordCount: number;
  groupCount: number;
  dateFrom: string;
  dateTo: string;
} {
  const active = records.filter((record) => record.observationDate >= activeStartDate);
  const dates = active.map((record) => record.observationDate).filter(Boolean).sort();
  return {
    recordCount: active.length,
    groupCount: new Set(active.map((record) => record.groupId)).size,
    dateFrom: dates[0] ?? "",
    dateTo: dates[dates.length - 1] ?? "",
  };
}

export function buildArchiveEraOptions(
  settings: ArchiveSettings,
  firestoreRecords: ParsedTarotRecord[],
): ArchiveEraOption[] {
  const options: ArchiveEraOption[] = [];

  if (settings.cutoffEnabled) {
    const activeStats = countActiveEraRecords(firestoreRecords, settings.activeEraStartDate);
    const legacyStats = countLegacyRecords(firestoreRecords, settings.legacyCutoffDate);

    options.push({
      id: "active",
      label: settings.activeEraLabel,
      shortLabel: `本期 Plan B（${settings.activeEraStartDate.slice(5).replace("-", "/")} 起）`,
      description: `僅統計 ${settings.activeEraStartDate.replace(/-/g, "/")} 起以 Plan B 公平公式抽取的正式紀錄。`,
      isHistorical: false,
      isReadOnly: false,
      dateRange: activeStats.dateFrom
        ? formatShortRange(activeStats.dateFrom, activeStats.dateTo)
        : `${settings.activeEraStartDate.replace(/-/g, "/")} 起`,
      recordCount: activeStats.recordCount,
      groupCount: activeStats.groupCount,
    });

    options.push({
      id: "legacy_firestore",
      label: settings.legacyEraLabel,
      shortLabel: `封存舊公式（≤ ${settings.legacyCutoffDate.slice(5).replace("-", "/")}）`,
      description: `封存於 ${settings.legacyCutoffDate.replace(/-/g, "/")}（含）以前的雲端舊公式紀錄，不納入本期 Plan B 統計。`,
      isHistorical: true,
      isReadOnly: false,
      dateRange: formatShortRange(legacyStats.dateFrom, legacyStats.dateTo),
      recordCount: legacyStats.recordCount,
      groupCount: legacyStats.groupCount,
    });
  } else {
    const allDates = firestoreRecords.map((record) => record.observationDate).filter(Boolean).sort();
    options.push({
      id: "active",
      label: "目前雲端全部紀錄",
      shortLabel: "目前雲端紀錄",
      description: "尚未啟用 2026/11/30 封存切點；目前顯示雲端全部正式紀錄。",
      isHistorical: false,
      isReadOnly: false,
      dateRange: formatShortRange(allDates[0] ?? "", allDates[allDates.length - 1] ?? ""),
      recordCount: firestoreRecords.length,
      groupCount: new Set(firestoreRecords.map((record) => record.groupId)).size,
    });
  }

  for (const setMeta of settings.archivedSets) {
    options.push({
      id: `archiveSet:${setMeta.id}`,
      label: setMeta.label,
      shortLabel: setMeta.label,
      description: setMeta.hasInterpretations
        ? "已匯入的早期歷史封存檔（唯讀回顧，保留單牌現實理論意義）。"
        : "已匯入的歷史封存檔（唯讀回顧，不影響本期 Plan B 統計）。",
      isHistorical: true,
      isReadOnly: true,
      dateRange: formatShortRange(setMeta.dateFrom, setMeta.dateTo),
      recordCount: setMeta.recordCount,
      groupCount: setMeta.groupCount,
    });
  }

  if (settings.cutoffEnabled || settings.archivedSets.length > 0) {
    const totalImportedRecords = settings.archivedSets.reduce((sum, item) => sum + item.recordCount, 0);
    const totalImportedGroups = settings.archivedSets.reduce((sum, item) => sum + item.groupCount, 0);
    const firestoreGroups = new Set(firestoreRecords.map((record) => record.groupId)).size;
    options.push({
      id: "all",
      label: "全部紀元合併檢視",
      shortLabel: "全部紀元合併",
      description: "合併所有雲端紀錄與歷史匯入封存檔，用於跨時期總體回顧。",
      isHistorical: true,
      isReadOnly: true,
      recordCount: firestoreRecords.length + totalImportedRecords,
      groupCount: firestoreGroups + totalImportedGroups,
    });
  }

  return options;
}

export function normalizeSelectedEra(
  selectedEra: ArchiveEraSelection,
  settings: ArchiveSettings,
): ArchiveEraSelection {
  if (selectedEra === "legacy_firestore" && !settings.cutoffEnabled) return "active";
  if (selectedEra === "all" && !settings.cutoffEnabled && settings.archivedSets.length === 0) return "active";
  const setId = extractArchiveSetId(selectedEra);
  if (setId && !settings.archivedSets.some((item) => item.id === setId)) return "active";
  return selectedEra;
}
