import type { ArchiveSettings } from "../../archive/types/archive";
import type { RngAuditSummary } from "../../draw/storage/rngAuditStorage";
import type { TimeAnalysisRecord } from "../../timeAnalysis/types/timeAnalysis";
import type { ParsedTarotRecord, TarotRecordGroupSummary } from "../types/tarotRecord";
import { sortTarotRecordsNewest } from "./tarotRecordCollection";

export type TarotFullBackupPayload = {
  schemaVersion: 1;
  app: "tarot2026";
  exportedAt: string;
  summary: {
    groupCount: number;
    recordCount: number;
    questionedGroupCount: number;
    openObservationGroupCount: number;
    timeAnalysisCount: number;
    importedArchiveSetCount?: number;
    dateFrom: string;
    dateTo: string;
  };
  rngAudit: {
    local: RngAuditSummary;
    cloud?: RngAuditSummary | null;
  };
  archiveSettings?: ArchiveSettings;
  importedArchiveRecords?: Record<string, ParsedTarotRecord[]>;
  groups: TarotRecordGroupSummary[];
  records: ParsedTarotRecord[];
  timeAnalyses: TimeAnalysisRecord[];
};

export function createTarotBackupPayload(input: {
  groups: TarotRecordGroupSummary[];
  records: ParsedTarotRecord[];
  localRngAudit: RngAuditSummary;
  cloudRngAudit?: RngAuditSummary | null;
  timeAnalyses?: TimeAnalysisRecord[];
  archiveSettings?: ArchiveSettings;
  importedArchiveRecords?: Record<string, ParsedTarotRecord[]>;
  exportedAt?: Date;
}): TarotFullBackupPayload {
  const sortedRecords = sortTarotRecordsNewest(input.records);
  const sortedGroups = [...input.groups].sort((left, right) =>
    right.observationDateTime.localeCompare(left.observationDateTime),
  );
  const sortedTimeAnalyses = [...(input.timeAnalyses ?? [])].sort((left, right) =>
    right.observationDateTime.localeCompare(left.observationDateTime),
  );
  const dates = sortedRecords.map((record) => record.observationDate).filter(Boolean).sort();
  const questionedGroupCount = sortedGroups.filter((group) => group.recordType !== "open_observation").length;
  const openObservationGroupCount = sortedGroups.filter((group) => group.recordType === "open_observation").length;

  return {
    schemaVersion: 1,
    app: "tarot2026",
    exportedAt: (input.exportedAt ?? new Date()).toISOString(),
    summary: {
      groupCount: sortedGroups.length,
      recordCount: sortedRecords.length,
      questionedGroupCount,
      openObservationGroupCount,
      timeAnalysisCount: sortedTimeAnalyses.length,
      ...(input.archiveSettings ? { importedArchiveSetCount: input.archiveSettings.archivedSets.length } : {}),
      dateFrom: dates[0] ?? "",
      dateTo: dates[dates.length - 1] ?? "",
    },
    rngAudit: {
      local: input.localRngAudit,
      cloud: input.cloudRngAudit ?? null,
    },
    ...(input.archiveSettings ? { archiveSettings: input.archiveSettings } : {}),
    ...(input.importedArchiveRecords ? { importedArchiveRecords: input.importedArchiveRecords } : {}),
    groups: sortedGroups,
    records: sortedRecords,
    timeAnalyses: sortedTimeAnalyses,
  };
}

export function serializeTarotBackupJson(payload: TarotFullBackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

export function tarotBackupFilename(date = new Date()): string {
  const dateKey = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => (index === 0 ? String(part) : String(part).padStart(2, "0")))
    .join("");
  return `tarot-backup-${dateKey}.json`;
}

export function downloadTarotBackupJson(payload: TarotFullBackupPayload, date = new Date()): void {
  const blob = new Blob([serializeTarotBackupJson(payload)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = tarotBackupFilename(date);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
