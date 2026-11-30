import type { ParsedTarotRecord } from "../../records/types/tarotRecord";

export const DEFAULT_LEGACY_CUTOFF_DATE = "2026-11-30";
export const DEFAULT_ACTIVE_ERA_START_DATE = "2026-12-01";
export const DEFAULT_ACTIVE_ERA_LABEL = "本期塔羅觀測資料";
export const DEFAULT_LEGACY_ERA_LABEL = "封存第 2 期｜2026/07–11 舊公式時期";
export const DEFAULT_IMPORTED_ERA_LABEL = "封存第 1 期｜2026/02–03 舊公式時期";

export type SelectableArchiveEraId =
  | "active"
  | "legacy_firestore"
  | `archiveSet:${string}`;

export type ArchiveEraSelection =
  | SelectableArchiveEraId
  | "all";

export type ImportedArchiveSetMeta = {
  id: string;
  label: string;
  fileName?: string;
  dateFrom: string;
  dateTo: string;
  groupCount: number;
  recordCount: number;
  hasInterpretations: boolean;
  chunkCount: number;
  importedAt: string;
};

export type ArchiveSettings = {
  schemaVersion: 1;
  cutoffEnabled: boolean;
  legacyCutoffDate: string;
  activeEraStartDate: string;
  activeEraLabel: string;
  legacyEraLabel: string;
  rngAuditResetAt?: string;
  archivedSets: ImportedArchiveSetMeta[];
  updatedAt: string;
};

export type ArchiveEraOption = {
  id: ArchiveEraSelection;
  label: string;
  shortLabel: string;
  description: string;
  isHistorical: boolean;
  isReadOnly: boolean;
  dateRange?: string;
  recordCount?: number;
  groupCount?: number;
};

export type ParsedHistoricalArchiveResult = {
  format: "early_interpretation" | "standard_export";
  records: ParsedTarotRecord[];
  groupCount: number;
  recordCount: number;
  dateFrom: string;
  dateTo: string;
  hasInterpretations: boolean;
  skippedRowCount: number;
  warnings: string[];
};

export function createDefaultArchiveSettings(): ArchiveSettings {
  return {
    schemaVersion: 1,
    cutoffEnabled: false,
    legacyCutoffDate: DEFAULT_LEGACY_CUTOFF_DATE,
    activeEraStartDate: DEFAULT_ACTIVE_ERA_START_DATE,
    activeEraLabel: DEFAULT_ACTIVE_ERA_LABEL,
    legacyEraLabel: DEFAULT_LEGACY_ERA_LABEL,
    archivedSets: [],
    updatedAt: "",
  };
}

export function isImportedArchiveEra(era: ArchiveEraSelection): era is `archiveSet:${string}` {
  return era.startsWith("archiveSet:");
}

export function extractArchiveSetId(era: ArchiveEraSelection): string | null {
  return isImportedArchiveEra(era) ? era.slice("archiveSet:".length) : null;
}
