import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import {
  DEFAULT_ACTIVE_ERA_LABEL,
  extractArchiveSetId,
  type ArchiveEraOption,
  type ArchiveEraSelection,
  type ArchiveSettings,
  type SelectableArchiveEraId,
} from "../types/archive";

function formatShortRange(from: string, to: string): string {
  if (!from && !to) return "";
  if (from && to) return `${from.replace(/-/g, "/")}–${to.replace(/-/g, "/")}`;
  return (from || to).replace(/-/g, "/");
}

/** Normalize legacy display labels so previously saved era names match the latest naming rules. */
export function formatDisplayEraLabel(rawLabel: string, kind: "active" | "legacy" | "imported" = "imported"): string {
  const trimmed = rawLabel.trim();
  if (kind === "active") {
    if (!trimmed || trimmed.startsWith("本期｜Plan B") || trimmed.startsWith("本期 Plan B")) {
      return DEFAULT_ACTIVE_ERA_LABEL;
    }
    return trimmed;
  }
  if (!trimmed) return "";
  return trimmed.replace(/早期解讀時期/g, "舊公式時期");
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

export function resolveMultiEraRecords(input: {
  firestoreRecords: ParsedTarotRecord[];
  importedRecordsBySetId: Record<string, ParsedTarotRecord[]>;
  settings: ArchiveSettings;
  selectedEras: SelectableArchiveEraId[];
}): ParsedTarotRecord[] {
  const { firestoreRecords, importedRecordsBySetId, settings, selectedEras } = input;
  const normalized = normalizeSelectedEras(selectedEras, settings);
  const selectedSet = new Set(normalized);
  const merged: ParsedTarotRecord[] = [];
  const seenRecordKeys = new Set<string>();

  const pushUnique = (items: ParsedTarotRecord[], namespace: string) => {
    for (const item of items) {
      const key = `${namespace}:${item.id}`;
      if (seenRecordKeys.has(key)) continue;
      seenRecordKeys.add(key);
      merged.push(item);
    }
  };

  if (selectedSet.has("active") && selectedSet.has("legacy_firestore")) {
    pushUnique(firestoreRecords, "fs");
  } else if (selectedSet.has("active")) {
    pushUnique(filterFirestoreRecordsByEra(firestoreRecords, settings, "active"), "fs");
  } else if (selectedSet.has("legacy_firestore")) {
    pushUnique(filterFirestoreRecordsByEra(firestoreRecords, settings, "legacy_firestore"), "fs");
  }

  for (const meta of settings.archivedSets) {
    const eraId: SelectableArchiveEraId = `archiveSet:${meta.id}`;
    if (!selectedSet.has(eraId)) continue;
    pushUnique(importedRecordsBySetId[meta.id] ?? [], meta.id);
  }

  return merged;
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
    const activeLabel = formatDisplayEraLabel(settings.activeEraLabel, "active");
    const legacyLabel = formatDisplayEraLabel(settings.legacyEraLabel, "legacy");

    options.push({
      id: "active",
      label: activeLabel,
      shortLabel: activeLabel,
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
      label: legacyLabel,
      shortLabel: legacyLabel,
      description: `封存於 ${settings.legacyCutoffDate.replace(/-/g, "/")}（含）以前的雲端舊公式紀錄。`,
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
      label: DEFAULT_ACTIVE_ERA_LABEL,
      shortLabel: DEFAULT_ACTIVE_ERA_LABEL,
      description: "尚未啟用 2026/11/30 封存切點；目前顯示雲端全部正式紀錄。",
      isHistorical: false,
      isReadOnly: false,
      dateRange: formatShortRange(allDates[0] ?? "", allDates[allDates.length - 1] ?? ""),
      recordCount: firestoreRecords.length,
      groupCount: new Set(firestoreRecords.map((record) => record.groupId)).size,
    });
  }

  for (const setMeta of settings.archivedSets) {
    const displayLabel = formatDisplayEraLabel(setMeta.label, "imported");
    options.push({
      id: `archiveSet:${setMeta.id}`,
      label: displayLabel,
      shortLabel: displayLabel,
      description: setMeta.hasInterpretations
        ? "已匯入的歷史封存檔（唯讀回顧，保留單牌現實理論意義）。"
        : "已匯入的歷史封存檔（唯讀回顧，可自由勾選與其他紀元合併分析）。",
      isHistorical: true,
      isReadOnly: true,
      dateRange: formatShortRange(setMeta.dateFrom, setMeta.dateTo),
      recordCount: setMeta.recordCount,
      groupCount: setMeta.groupCount,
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

export function normalizeSelectedEras(
  selectedEras: SelectableArchiveEraId[],
  settings: ArchiveSettings,
): SelectableArchiveEraId[] {
  const validSetIds = new Set(settings.archivedSets.map((item) => item.id));
  const unique: SelectableArchiveEraId[] = [];
  for (const era of selectedEras) {
    if (unique.includes(era)) continue;
    if (era === "active") {
      unique.push(era);
    } else if (era === "legacy_firestore" && settings.cutoffEnabled) {
      unique.push(era);
    } else {
      const setId = extractArchiveSetId(era);
      if (setId && validSetIds.has(setId)) {
        unique.push(era);
      }
    }
  }
  return unique.length > 0 ? unique : ["active"];
}

export type SelectedEraSummary = {
  pillLabel: string;
  fullTitle: string;
  totalGroupCount: number;
  selectedCount: number;
  isMerged: boolean;
  isAllSelected: boolean;
  isOnlyActive: boolean;
  isHistoricalOnly: boolean;
  isReadOnlySelection: boolean;
  selectedOptions: ArchiveEraOption[];
};

export function summarizeSelectedEras(
  options: ArchiveEraOption[],
  selectedEras: SelectableArchiveEraId[],
): SelectedEraSummary {
  const selectedSet = new Set<ArchiveEraSelection>(selectedEras);
  const selectedOptions = options.filter((opt) => selectedSet.has(opt.id));
  const effectiveOptions = selectedOptions.length > 0 ? selectedOptions : options.slice(0, 1);
  const totalGroupCount = effectiveOptions.reduce((sum, opt) => sum + (opt.groupCount ?? 0), 0);
  const isMerged = effectiveOptions.length > 1;
  const isAllSelected = options.length > 1 && effectiveOptions.length === options.length;
  const isOnlyActive = effectiveOptions.length === 1 && effectiveOptions[0]?.id === "active";
  const isHistoricalOnly = effectiveOptions.every((opt) => opt.isHistorical);
  const isReadOnlySelection = effectiveOptions.every((opt) => opt.isReadOnly);

  let pillLabel = effectiveOptions[0]?.shortLabel ?? DEFAULT_ACTIVE_ERA_LABEL;
  if (isAllSelected) {
    pillLabel = `全部紀元合併（${effectiveOptions.length} 期）`;
  } else if (isMerged) {
    pillLabel = `已合併 ${effectiveOptions.length} 個紀元`;
  }

  const fullTitle = effectiveOptions.map((opt) => opt.label).join(" ＋ ");

  return {
    pillLabel,
    fullTitle,
    totalGroupCount,
    selectedCount: effectiveOptions.length,
    isMerged,
    isAllSelected,
    isOnlyActive,
    isHistoricalOnly,
    isReadOnlySelection,
    selectedOptions: effectiveOptions,
  };
}
