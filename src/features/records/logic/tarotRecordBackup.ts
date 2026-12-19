import type {
  AcAdoptionDecision,
  AcSlotHead,
  AnswerCoverageAssessment,
} from "../../answerCoverage/types/answerCoverage";
import type { SelfReflectionSupplement } from "../../selfReflection/types/selfReflection";
import { makeAnswerCoverageSlotKey } from "../../answerCoverage/types/answerCoverage";
import { computeSummaryMetricsWithParallelGovernance } from "../../answerCoverage/logic/answerCoverageMetrics";
import type { ArchiveSettings, SelectableArchiveEraId } from "../../archive/types/archive";
import type { RngAuditSummary } from "../../draw/storage/rngAuditStorage";
import type { TimeAnalysisRecord } from "../../timeAnalysis/types/timeAnalysis";
import type {
  GovernanceOperationLog,
  ParsedTarotRecord,
  ResearchDirectionSupplementRecord,
  TarotRecordGroupSummary,
} from "../types/tarotRecord";
import { compareSecondaryReadOnly } from "./researchDirectionSupplements";
import { sortTarotRecordsNewest } from "./tarotRecordCollection";

export type TarotBackupExportScope = "full_backup" | "selected_eras" | "research_export";

export type ResearchAcExportTier = "all" | "chatgpt" | "gemini" | "dual_shared";

export type TarotBackupEraBreakdownItem = {
  eraId: string;
  label: string;
  source: "firestore_active" | "firestore_legacy" | "firestore_all" | "imported_archive";
  groupCount: number;
  recordCount: number;
  dateFrom: string;
  dateTo: string;
};

export type TarotBackupSelectionMeta = {
  selectedEraIds: SelectableArchiveEraId[];
  label: string;
  eraLabels: string[];
  acExportTier?: ResearchAcExportTier;
};

export type TarotFullBackupPayload = {
  schemaVersion: 1;
  app: "tarot2026";
  exportScope?: TarotBackupExportScope;
  exportedAt: string;
  selection?: TarotBackupSelectionMeta;
  summary: {
    groupCount: number;
    recordCount: number;
    questionedGroupCount: number;
    openObservationGroupCount: number;
    timeAnalysisCount: number;
    answerCoverageCount?: number;
    selfReflectionSupplementCount?: number;
    importedArchiveSetCount?: number;
    importedArchiveGroupCount?: number;
    importedArchiveRecordCount?: number;
    totalGroupCount?: number;
    totalRecordCount?: number;
    dateFrom: string;
    dateTo: string;
    allDataDateFrom?: string;
    allDataDateTo?: string;
    eraBreakdown?: TarotBackupEraBreakdownItem[];
    failedArchiveSetIds?: string[];
    /** FIX-05：匯出層正式納入平行版本治理統計摘要（不自動裁決未決末端） */
    parallelGovernanceSummary?: Partial<Record<"chatgpt" | "gemini" | "human", ReturnType<typeof computeSummaryMetricsWithParallelGovernance>>>;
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
  answerCoverageAssessments?: AnswerCoverageAssessment[];
  selfReflectionSupplements?: SelfReflectionSupplement[];
  /** P4-R10：分開保存研究追加層、AC 採用決議、版本頭與批次操作日誌（全庫還原器另案處理） */
  researchDirectionSupplements?: ResearchDirectionSupplementRecord[];
  acAdoptionDecisions?: AcAdoptionDecision[];
  acSlotHeads?: AcSlotHead[];
  governanceOperationLogs?: GovernanceOperationLog[];
};

function countDistinctGroups(records: ParsedTarotRecord[]): number {
  return new Set(records.map((record) => record.groupId).filter(Boolean)).size;
}

function getDateBounds(records: ParsedTarotRecord[]): { dateFrom: string; dateTo: string } {
  const dates = records.map((record) => record.observationDate).filter(Boolean).sort();
  return {
    dateFrom: dates[0] ?? "",
    dateTo: dates[dates.length - 1] ?? "",
  };
}

export function buildGroupSummariesFromRecords(records: ParsedTarotRecord[]): TarotRecordGroupSummary[] {
  const byGroupId = new Map<string, ParsedTarotRecord[]>();
  for (const record of records) {
    const list = byGroupId.get(record.groupId) ?? [];
    list.push(record);
    byGroupId.set(record.groupId, list);
  }

  const summaries: TarotRecordGroupSummary[] = [];
  for (const [groupId, groupRecords] of byGroupId.entries()) {
    const ordered = [...groupRecords].sort(
      (left, right) => (left.position ?? left.questionOrder) - (right.position ?? right.questionOrder),
    );
    const first = ordered[0];
    // P1 / P4-R05：不得以第一張牌代表整組分類；必須檢查全組牌卡一致性，不一致標記衝突並置空群組摘要
    const basePrimary = first.primaryResearchDirection ?? null;
    // P1 規則 7：去重且排除主方向，但保留原始順序（不呼叫 .sort()）
    const baseSecondary = [...new Set(
      (first.secondaryResearchDirections ?? []).filter((code) => code && code !== basePrimary),
    )];
    const baseSource = first.researchDirectionCodingSource ?? null;
    const hasIntraGroupDirectionConflict = ordered.some((rec) => {
      const recPrimary = rec.primaryResearchDirection ?? null;
      const recSecondary = [...new Set(
        (rec.secondaryResearchDirections ?? []).filter((code) => code && code !== recPrimary),
      )];
      const cmp = compareSecondaryReadOnly(baseSecondary, recSecondary);
      return (
        recPrimary !== basePrimary
        || !cmp.sameSet
        || (rec.researchDirectionCodingSource ?? null) !== baseSource
      );
    });
    const primaryResearchDirection = hasIntraGroupDirectionConflict ? null : basePrimary;
    const secondaryResearchDirections = hasIntraGroupDirectionConflict ? [] : baseSecondary;
    const hasDirection = Boolean(primaryResearchDirection) || secondaryResearchDirections.length > 0;
    summaries.push({
      groupId,
      groupTitle: first.groupTitle,
      recordType: first.recordType ?? "questioned",
      observationCode: first.observationCode,
      observationDate: first.observationDate,
      observationTime: first.observationTime,
      observationDateTime: first.observationDateTime,
      recordCount: ordered.length,
      importSource: first.importSource,
      drawResultId: first.drawResultId,
      drawMethod: first.drawMethod,
      drawProvenance: first.drawProvenance ?? null,
      note: first.note,
      primaryResearchDirection,
      secondaryResearchDirections,
      researchDirectionCodingSource: hasDirection ? baseSource : null,
      researchDirectionConflictFlag: hasIntraGroupDirectionConflict,
      fingerprint: first.fingerprint,
      createdAt: first.createdAt,
      updatedAt: first.updatedAt,
    });
  }

  return summaries.sort((left, right) =>
    right.observationDateTime.localeCompare(left.observationDateTime)
    || right.groupId.localeCompare(left.groupId),
  );
}

function buildFullBackupEraBreakdown(
  mainRecords: ParsedTarotRecord[],
  archiveSettings?: ArchiveSettings,
  importedArchiveRecords?: Record<string, ParsedTarotRecord[]>,
): TarotBackupEraBreakdownItem[] {
  const items: TarotBackupEraBreakdownItem[] = [];
  if (archiveSettings?.cutoffEnabled) {
    const activeRecords = mainRecords.filter((record) => record.observationDate >= archiveSettings.activeEraStartDate);
    const legacyRecords = mainRecords.filter((record) => record.observationDate <= archiveSettings.legacyCutoffDate);
    const activeBounds = getDateBounds(activeRecords);
    const legacyBounds = getDateBounds(legacyRecords);
    items.push({
      eraId: "active",
      label: archiveSettings.activeEraLabel,
      source: "firestore_active",
      groupCount: countDistinctGroups(activeRecords),
      recordCount: activeRecords.length,
      dateFrom: activeBounds.dateFrom,
      dateTo: activeBounds.dateTo,
    });
    items.push({
      eraId: "legacy_firestore",
      label: archiveSettings.legacyEraLabel,
      source: "firestore_legacy",
      groupCount: countDistinctGroups(legacyRecords),
      recordCount: legacyRecords.length,
      dateFrom: legacyBounds.dateFrom,
      dateTo: legacyBounds.dateTo,
    });
  } else {
    const mainBounds = getDateBounds(mainRecords);
    items.push({
      eraId: "active",
      label: archiveSettings?.activeEraLabel || "雲端主庫全部紀錄",
      source: "firestore_all",
      groupCount: countDistinctGroups(mainRecords),
      recordCount: mainRecords.length,
      dateFrom: mainBounds.dateFrom,
      dateTo: mainBounds.dateTo,
    });
  }

  if (archiveSettings && importedArchiveRecords) {
    for (const meta of archiveSettings.archivedSets) {
      const setRecords = importedArchiveRecords[meta.id] ?? [];
      const bounds = getDateBounds(setRecords);
      items.push({
        eraId: `archiveSet:${meta.id}`,
        label: meta.label,
        source: "imported_archive",
        groupCount: countDistinctGroups(setRecords),
        recordCount: setRecords.length,
        dateFrom: bounds.dateFrom || meta.dateFrom,
        dateTo: bounds.dateTo || meta.dateTo,
      });
    }
  }

  return items;
}

export function createTarotBackupPayload(input: {
  groups: TarotRecordGroupSummary[];
  records: ParsedTarotRecord[];
  localRngAudit: RngAuditSummary;
  cloudRngAudit?: RngAuditSummary | null;
  timeAnalyses?: TimeAnalysisRecord[];
  answerCoverageAssessments?: AnswerCoverageAssessment[];
  selfReflectionSupplements?: SelfReflectionSupplement[];
  researchDirectionSupplements?: ResearchDirectionSupplementRecord[];
  acAdoptionDecisions?: AcAdoptionDecision[];
  acSlotHeads?: AcSlotHead[];
  governanceOperationLogs?: GovernanceOperationLog[];
  archiveSettings?: ArchiveSettings;
  importedArchiveRecords?: Record<string, ParsedTarotRecord[]>;
  failedArchiveSetIds?: string[];
  exportedAt?: Date;
}): TarotFullBackupPayload {
  const sortedRecords = sortTarotRecordsNewest(input.records);
  const sortedGroups = [...input.groups].sort((left, right) =>
    right.observationDateTime.localeCompare(left.observationDateTime),
  );
  const sortedTimeAnalyses = [...(input.timeAnalyses ?? [])].sort((left, right) =>
    right.observationDateTime.localeCompare(left.observationDateTime),
  );
  const acList = [...(input.answerCoverageAssessments ?? [])];
  const srfList = [...(input.selfReflectionSupplements ?? [])];
  const { dateFrom, dateTo } = getDateBounds(sortedRecords);
  const questionedGroupCount = sortedGroups.filter((group) => group.recordType !== "open_observation").length;
  const openObservationGroupCount = sortedGroups.filter((group) => group.recordType === "open_observation").length;

  const hasArchiveContext = Boolean(input.archiveSettings || input.importedArchiveRecords);
  const flatImportedRecords = input.importedArchiveRecords
    ? Object.values(input.importedArchiveRecords).flat()
    : [];
  const importedArchiveGroupCount = countDistinctGroups(flatImportedRecords);
  const importedArchiveRecordCount = flatImportedRecords.length;
  const allCombinedRecords = hasArchiveContext
    ? [...sortedRecords, ...flatImportedRecords]
    : sortedRecords;
  const allBounds = getDateBounds(allCombinedRecords);
  const eraBreakdown = hasArchiveContext
    ? buildFullBackupEraBreakdown(sortedRecords, input.archiveSettings, input.importedArchiveRecords)
    : undefined;

  return {
    schemaVersion: 1,
    app: "tarot2026",
    ...(hasArchiveContext ? { exportScope: "full_backup" as const } : {}),
    exportedAt: (input.exportedAt ?? new Date()).toISOString(),
    summary: {
      groupCount: sortedGroups.length,
      recordCount: sortedRecords.length,
      questionedGroupCount,
      openObservationGroupCount,
      timeAnalysisCount: sortedTimeAnalyses.length,
      ...(acList.length > 0 ? { answerCoverageCount: acList.length } : {}),
      ...(srfList.length > 0 ? { selfReflectionSupplementCount: srfList.length } : {}),
      ...(input.archiveSettings ? { importedArchiveSetCount: input.archiveSettings.archivedSets.length } : {}),
      ...(hasArchiveContext
        ? {
          importedArchiveGroupCount,
          importedArchiveRecordCount,
          totalGroupCount: sortedGroups.length + importedArchiveGroupCount,
          totalRecordCount: sortedRecords.length + importedArchiveRecordCount,
        }
        : {}),
      dateFrom,
      dateTo,
      ...(hasArchiveContext
        ? {
          allDataDateFrom: allBounds.dateFrom,
          allDataDateTo: allBounds.dateTo,
          eraBreakdown,
        }
        : {}),
      ...(input.failedArchiveSetIds && input.failedArchiveSetIds.length > 0
        ? { failedArchiveSetIds: input.failedArchiveSetIds }
        : {}),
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
    ...(acList.length > 0 ? { answerCoverageAssessments: acList } : {}),
    ...(srfList.length > 0 ? { selfReflectionSupplements: srfList } : {}),
    ...(input.researchDirectionSupplements?.length ? { researchDirectionSupplements: [...input.researchDirectionSupplements] } : {}),
    ...(input.acAdoptionDecisions?.length ? { acAdoptionDecisions: [...input.acAdoptionDecisions] } : {}),
    ...(input.acSlotHeads?.length ? { acSlotHeads: [...input.acSlotHeads] } : {}),
    ...(input.governanceOperationLogs?.length ? { governanceOperationLogs: [...input.governanceOperationLogs] } : {}),
  };
}

export function createSelectedErasResearchJsonPayload(input: {
  records: ParsedTarotRecord[];
  selectedEraIds: SelectableArchiveEraId[];
  selectionLabel: string;
  eraLabels: string[];
  eraBreakdown?: TarotBackupEraBreakdownItem[];
  localRngAudit: RngAuditSummary;
  cloudRngAudit?: RngAuditSummary | null;
  timeAnalyses?: TimeAnalysisRecord[];
  answerCoverageAssessments?: AnswerCoverageAssessment[];
  selfReflectionSupplements?: SelfReflectionSupplement[];
  researchDirectionSupplements?: ResearchDirectionSupplementRecord[];
  acAdoptionDecisions?: AcAdoptionDecision[];
  acSlotHeads?: AcSlotHead[];
  governanceOperationLogs?: GovernanceOperationLog[];
  archiveSettings?: ArchiveSettings;
  acExportTier?: ResearchAcExportTier;
  exportedAt?: Date;
}): TarotFullBackupPayload {
  const acTier: ResearchAcExportTier = input.acExportTier ?? "all";
  const allSortedRecords = sortTarotRecordsNewest(input.records);
  const allSelectedSlotKeys = new Set(
    allSortedRecords.map((record) => makeAnswerCoverageSlotKey(record.id, record.archiveSetId ?? null)),
  );
  const scopedAcAssessments = [...(input.answerCoverageAssessments ?? [])].filter((item) =>
    allSelectedSlotKeys.has(makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId)),
  );

  let sortedRecords = allSortedRecords;
  let matchedAcAssessments = scopedAcAssessments;

  if (acTier === "chatgpt") {
    matchedAcAssessments = scopedAcAssessments.filter((item) => item.evaluator === "chatgpt");
  } else if (acTier === "gemini") {
    matchedAcAssessments = scopedAcAssessments.filter((item) => item.evaluator === "gemini");
  } else if (acTier === "dual_shared") {
    const evaluatorsBySlot = new Map<string, Set<string>>();
    for (const item of scopedAcAssessments) {
      if (item.evaluator !== "chatgpt" && item.evaluator !== "gemini") continue;
      const slotKey = makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId);
      let set = evaluatorsBySlot.get(slotKey);
      if (!set) {
        set = new Set<string>();
        evaluatorsBySlot.set(slotKey, set);
      }
      set.add(item.evaluator);
    }
    const dualSlotKeys = new Set<string>();
    for (const [slotKey, set] of evaluatorsBySlot.entries()) {
      if (set.has("chatgpt") && set.has("gemini")) {
        dualSlotKeys.add(slotKey);
      }
    }
    const dualGroupKeys = new Set<string>();
    for (const record of allSortedRecords) {
      if (dualSlotKeys.has(makeAnswerCoverageSlotKey(record.id, record.archiveSetId ?? null))) {
        dualGroupKeys.add(`${record.archiveSetId ?? "main"}::${record.groupId}`);
      }
    }
    sortedRecords = allSortedRecords.filter((record) =>
      dualGroupKeys.has(`${record.archiveSetId ?? "main"}::${record.groupId}`),
    );
    matchedAcAssessments = scopedAcAssessments.filter((item) =>
      (item.evaluator === "chatgpt" || item.evaluator === "gemini")
      && dualSlotKeys.has(makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId)),
    );
  }

  const groups = buildGroupSummariesFromRecords(sortedRecords);
  const selectedGroupIds = new Set(groups.map((group) => group.groupId));
  const matchedTimeAnalyses = [...(input.timeAnalyses ?? [])]
    .filter((item) => selectedGroupIds.has(item.groupId))
    .sort((left, right) => right.observationDateTime.localeCompare(left.observationDateTime));
  const selectedObsCodes = new Set(
    groups.map((group) => group.observationCode).filter((code): code is string => Boolean(code)),
  );
  const matchedSupplements = [...(input.selfReflectionSupplements ?? [])].filter((item) =>
    selectedGroupIds.has(item.relatedObservationId) || selectedObsCodes.has(item.relatedObservationId),
  );
  // P4-R10：依選定期別、觀測範圍與評估者分層嚴格過濾 4 個治理集合，絕不洩漏其他期別或其他 AI 評估層資料
  const selectedSlotKeys = new Set(
    sortedRecords.map((record) => makeAnswerCoverageSlotKey(record.id, record.archiveSetId ?? null)),
  );
  const allowedEvaluators =
    acTier === "chatgpt"
      ? new Set(["chatgpt"])
      : acTier === "gemini"
        ? new Set(["gemini"])
        : acTier === "dual_shared"
          ? new Set(["chatgpt", "gemini"])
          : null;
  const scopedDirectionSupplements = [...(input.researchDirectionSupplements ?? [])].filter((item) =>
    selectedGroupIds.has(item.groupId),
  );
  const scopedAdoptionDecisions = [...(input.acAdoptionDecisions ?? [])].filter((item) =>
    selectedSlotKeys.has(makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId))
    && (!allowedEvaluators || allowedEvaluators.has(item.evaluator)),
  );
  const scopedSlotHeads = [...(input.acSlotHeads ?? [])].filter((item) =>
    selectedSlotKeys.has(makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId))
    && (!allowedEvaluators || allowedEvaluators.has(item.evaluator)),
  );
  const scopedAffectedIds = new Set<string>([
    ...selectedGroupIds,
    ...sortedRecords.map((r) => r.id),
    ...scopedDirectionSupplements.map((s) => s.supplementId),
    ...scopedAdoptionDecisions.map((d) => d.decisionId),
  ]);
  const scopedGovernanceLogs = [...(input.governanceOperationLogs ?? [])].filter((log) =>
    log.affectedIds.some((id) => scopedAffectedIds.has(id)),
  );
  const { dateFrom, dateTo } = getDateBounds(sortedRecords);
  const questionedGroupCount = groups.filter((group) => group.recordType !== "open_observation").length;
  const openObservationGroupCount = groups.filter((group) => group.recordType === "open_observation").length;

  const parallelGovernanceSummary: NonNullable<TarotFullBackupPayload["summary"]["parallelGovernanceSummary"]> = {};
  if (matchedAcAssessments.length > 0) {
    const slotRefs = sortedRecords.map((r) => ({ recordId: r.id, archiveSetId: r.archiveSetId ?? null }));
    for (const ev of ["chatgpt", "gemini", "human"] as const) {
      if (matchedAcAssessments.some((a) => a.evaluator === ev)) {
        parallelGovernanceSummary[ev] = computeSummaryMetricsWithParallelGovernance(
          slotRefs,
          matchedAcAssessments,
          ev,
          scopedAdoptionDecisions,
        );
      }
    }
  }

  return {
    schemaVersion: 1,
    app: "tarot2026",
    exportScope: "selected_eras",
    exportedAt: (input.exportedAt ?? new Date()).toISOString(),
    selection: {
      selectedEraIds: [...input.selectedEraIds],
      label: input.selectionLabel,
      eraLabels: [...input.eraLabels],
      ...(acTier !== "all" ? { acExportTier: acTier } : {}),
    },
    summary: {
      groupCount: groups.length,
      recordCount: sortedRecords.length,
      questionedGroupCount,
      openObservationGroupCount,
      timeAnalysisCount: matchedTimeAnalyses.length,
      ...(matchedAcAssessments.length > 0 ? { answerCoverageCount: matchedAcAssessments.length } : {}),
      ...(matchedSupplements.length > 0 ? { selfReflectionSupplementCount: matchedSupplements.length } : {}),
      totalGroupCount: groups.length,
      totalRecordCount: sortedRecords.length,
      dateFrom,
      dateTo,
      allDataDateFrom: dateFrom,
      allDataDateTo: dateTo,
      ...(input.eraBreakdown && input.eraBreakdown.length > 0 ? { eraBreakdown: input.eraBreakdown } : {}),
      ...(Object.keys(parallelGovernanceSummary).length > 0 ? { parallelGovernanceSummary } : {}),
    },
    rngAudit: {
      local: input.localRngAudit,
      cloud: input.cloudRngAudit ?? null,
    },
    ...(input.archiveSettings ? { archiveSettings: input.archiveSettings } : {}),
    groups,
    records: sortedRecords,
    timeAnalyses: matchedTimeAnalyses,
    ...(matchedAcAssessments.length > 0 ? { answerCoverageAssessments: matchedAcAssessments } : {}),
    ...(matchedSupplements.length > 0 ? { selfReflectionSupplements: matchedSupplements } : {}),
    ...(scopedDirectionSupplements.length > 0 ? { researchDirectionSupplements: scopedDirectionSupplements } : {}),
    ...(scopedAdoptionDecisions.length > 0 ? { acAdoptionDecisions: scopedAdoptionDecisions } : {}),
    ...(scopedSlotHeads.length > 0 ? { acSlotHeads: scopedSlotHeads } : {}),
    ...(scopedGovernanceLogs.length > 0 ? { governanceOperationLogs: scopedGovernanceLogs } : {}),
  };
}

export function serializeTarotBackupJson(payload: TarotFullBackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

function formatBackupDateKey(date = new Date()): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => (index === 0 ? String(part) : String(part).padStart(2, "0")))
    .join("");
}

export function tarotBackupFilename(date = new Date()): string {
  return `tarot-backup-${formatBackupDateKey(date)}.json`;
}

export function tarotSelectedErasJsonFilename(
  date = new Date(),
  acExportTier: ResearchAcExportTier = "all",
): string {
  const suffix = acExportTier === "chatgpt"
    ? "-chatgpt"
    : acExportTier === "gemini"
      ? "-gemini"
      : acExportTier === "dual_shared"
        ? "-dual"
        : "";
  return `tarot-research${suffix}-${formatBackupDateKey(date)}.json`;
}

function triggerJsonDownload(payload: TarotFullBackupPayload, filename: string): void {
  const blob = new Blob([serializeTarotBackupJson(payload)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function downloadTarotBackupJson(payload: TarotFullBackupPayload, date = new Date()): void {
  triggerJsonDownload(payload, tarotBackupFilename(date));
}

export function downloadSelectedErasResearchJson(
  payload: TarotFullBackupPayload,
  date = new Date(),
): void {
  const tier = payload.selection?.acExportTier ?? "all";
  triggerJsonDownload(payload, tarotSelectedErasJsonFilename(date, tier));
}
