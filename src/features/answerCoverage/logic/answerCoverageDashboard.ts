import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import {
  ANSWER_LIMITATION_REASON_CODES,
  ANSWER_LIMITATION_REASON_LABELS,
  RNTC_FUNCTIONAL_ROLES,
  RNTC_RESEARCH_DIRECTIONS,
  RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE,
  makeAnswerCoverageSlotKey,
  type AcAdoptionDecision,
  type AnswerCoverageAssessment,
  type AnswerCoverageEvaluator,
  type AnswerLimitationReasonCode,
  type RntcFunctionalRoleCode,
  type RntcResearchDirectionCode,
} from "../types/answerCoverage";
import {
  analyzeAcVersionGovernance,
  calculateAnswerCoverageSummary,
  compareDualAiInitialAssessments,
  computeSummaryMetricsWithParallelGovernance,
  selectAssessmentsByVersionMode,
  type AcVersionGovernanceSummary,
  type AnswerCoverageSummaryMetrics,
  type AnswerCoverageVersionMode,
  type DualAiInitialComparison,
} from "./answerCoverageMetrics";
import { resolveReadOnlyFunctionalRole } from "./answerCoverageValidation";

export type AcFormulaFilter = "all" | "plan_b" | "plan_a" | "unknown";
export type AcDirectionFilter = "all" | RntcResearchDirectionCode | "UNCLASSIFIED";

export type AcDashboardFilters = {
  evaluator: AnswerCoverageEvaluator;
  versionMode: AnswerCoverageVersionMode;
  formula: AcFormulaFilter;
  functionalRole: "all" | RntcFunctionalRoleCode;
  researchDirection: AcDirectionFilter;
  orientation: "all" | "upright" | "reversed";
  cardName: string;
};

export const DEFAULT_AC_DASHBOARD_FILTERS: AcDashboardFilters = {
  evaluator: "chatgpt",
  versionMode: "initial",
  formula: "all",
  functionalRole: "all",
  researchDirection: "all",
  orientation: "all",
  cardName: "",
};

export type AcBreakdownRow = {
  key: string;
  label: string;
  summary: AnswerCoverageSummaryMetrics;
};

export type AcLimitationRankRow = {
  code: AnswerLimitationReasonCode;
  label: string;
  count: number;
};

export type AcDualAiDivergentRow = DualAiInitialComparison["divergentSlots"][number] & {
  archiveSetId: string | null;
  groupTitle: string;
  cardName: string;
  orientationLabel: string;
  functionalRole: RntcFunctionalRoleCode;
  chatgptCode: AnswerCoverageAssessment["coverageCode"];
  geminiCode: AnswerCoverageAssessment["coverageCode"];
};

export type AcDashboardReport = {
  scopedRecordCount: number;
  scopedGroupCount: number;
  summary: AnswerCoverageSummaryMetrics;
  byFunctionalRole: AcBreakdownRow[];
  byResearchDirection: AcBreakdownRow[];
  byOrientation: AcBreakdownRow[];
  byArcana: AcBreakdownRow[];
  byFormula: AcBreakdownRow[];
  reasonRanking: AcLimitationRankRow[];
  dualAi: {
    sharedSlotCount: number;
    exactMatchCount: number;
    exactMatchRatePct: number | null;
    divergentRows: AcDualAiDivergentRow[];
  };
  versionGovernance: AcVersionGovernanceSummary;
  /** FIX-05：正式接入平行版本治理統計（不自動裁決未決平行末端，保留共同欄位、分歧、損壞鏈與決議衝突分母） */
  parallelGovernance: ReturnType<typeof computeSummaryMetricsWithParallelGovernance>;
};

const ROLE_DISPLAY_LABELS: Record<RntcFunctionalRoleCode, string> = {
  STATE: "STATE 狀態定位",
  OBSTACLE: "OBSTACLE 阻力擔憂",
  CONDITION: "CONDITION 條件突破",
  ACTION: "ACTION 行動轉化",
  VERIFY: "VERIFY 現實驗證",
  UNSPECIFIED: "UNSPECIFIED 未標記",
};

const FORMULA_LABELS: Record<Exclude<AcFormulaFilter, "all">, string> = {
  plan_b: "Plan B 公平公式",
  plan_a: "Plan A 舊公式",
  unknown: "未標記公式",
};

export function inferRecordDrawFormula(
  record: ParsedTarotRecord,
  legacyCutoffDate?: string,
): Exclude<AcFormulaFilter, "all"> {
  const method = (record.drawMethod ?? "").toLowerCase();
  if (method.includes("公平") || method.includes("plan b") || method.includes("plan_b")) {
    return "plan_b";
  }
  const archiveId = (record.archiveSetId ?? "").toLowerCase();
  if (archiveId) {
    if (archiveId.includes("planb") || archiveId.includes("plan_b") || archiveId.includes("new")) {
      return "plan_b";
    }
    if (archiveId.includes("plana") || archiveId.includes("plan_a") || archiveId.includes("legacy") || archiveId.includes("old")) {
      return "plan_a";
    }
    return "unknown";
  }
  if (legacyCutoffDate && record.observationDate) {
    return record.observationDate > legacyCutoffDate ? "plan_b" : "plan_a";
  }
  return "unknown";
}

function getSlotDirections(
  record: ParsedTarotRecord,
  assessment: AnswerCoverageAssessment | undefined,
  fallbackDirections?: ReadonlyArray<RntcResearchDirectionCode>,
): RntcResearchDirectionCode[] {
  const set = new Set<RntcResearchDirectionCode>();
  if (record.primaryResearchDirection) set.add(record.primaryResearchDirection);
  for (const code of record.secondaryResearchDirections ?? []) set.add(code);
  if (assessment) {
    if (assessment.primaryResearchDirection) set.add(assessment.primaryResearchDirection);
    for (const code of assessment.secondaryResearchDirections ?? []) set.add(code);
  }
  if (set.size === 0 && fallbackDirections) {
    for (const code of fallbackDirections) set.add(code);
  }
  return [...set].sort();
}

function buildFallbackDirectionsBySlot(
  assessments: ReadonlyArray<AnswerCoverageAssessment>,
): Map<string, RntcResearchDirectionCode[]> {
  const latestAll = selectAssessmentsByVersionMode(assessments, "latest");
  const bySlot = new Map<string, Set<RntcResearchDirectionCode>>();
  for (const item of latestAll) {
    const hasDir = Boolean(item.primaryResearchDirection) || (item.secondaryResearchDirections?.length ?? 0) > 0;
    if (!hasDir) continue;
    const key = makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId);
    let set = bySlot.get(key);
    if (!set) {
      set = new Set<RntcResearchDirectionCode>();
      bySlot.set(key, set);
    }
    if (item.primaryResearchDirection) set.add(item.primaryResearchDirection);
    for (const code of item.secondaryResearchDirections ?? []) set.add(code);
  }
  return new Map([...bySlot.entries()].map(([k, v]) => [k, [...v].sort()]));
}

export function buildAcDashboardReport(params: {
  records: ReadonlyArray<ParsedTarotRecord>;
  assessments: ReadonlyArray<AnswerCoverageAssessment>;
  filters: AcDashboardFilters;
  legacyCutoffDate?: string;
  adoptionDecisions?: ReadonlyArray<AcAdoptionDecision>;
}): AcDashboardReport {
  const { records, assessments, filters, legacyCutoffDate, adoptionDecisions = [] } = params;

  const selectedList = selectAssessmentsByVersionMode(
    assessments,
    filters.versionMode,
    filters.evaluator,
    adoptionDecisions,
  );
  const selectedBySlot = new Map<string, AnswerCoverageAssessment>(
    selectedList.map((item) => [makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId), item]),
  );
  const fallbackDirectionsBySlot = buildFallbackDirectionsBySlot(assessments);

  type EnrichedSlot = {
    record: ParsedTarotRecord;
    slotKey: string;
    formula: Exclude<AcFormulaFilter, "all">;
    functionalRole: RntcFunctionalRoleCode;
    directions: RntcResearchDirectionCode[];
  };

  const enriched: EnrichedSlot[] = [];
  for (const record of records) {
    const slotKey = makeAnswerCoverageSlotKey(record.id, record.archiveSetId ?? null);
    const assessment = selectedBySlot.get(slotKey);
    const formula = assessment?.drawFormulaSnapshot ?? inferRecordDrawFormula(record, legacyCutoffDate);
    const functionalRole = resolveReadOnlyFunctionalRole(
      record.questionText,
      record.recordType === "open_observation",
      record.functionalRole,
    );
    const directions = getSlotDirections(record, assessment, fallbackDirectionsBySlot.get(slotKey));

    if (filters.formula !== "all" && formula !== filters.formula) continue;
    if (filters.functionalRole !== "all" && functionalRole !== filters.functionalRole) continue;
    if (filters.orientation !== "all" && record.orientation !== filters.orientation) continue;
    if (filters.cardName && record.normalizedCardName !== filters.cardName) continue;
    if (filters.researchDirection !== "all") {
      if (filters.researchDirection === "UNCLASSIFIED") {
        if (directions.length > 0) continue;
      } else if (!directions.includes(filters.researchDirection)) {
        continue;
      }
    }

    enriched.push({ record, slotKey, formula, functionalRole, directions });
  }

  const toTargetSlots = (items: ReadonlyArray<EnrichedSlot>) =>
    items.map((item) => ({
      recordId: item.record.id,
      archiveSetId: item.record.archiveSetId ?? null,
    }));

  const summarizeBucket = (items: ReadonlyArray<EnrichedSlot>) =>
    calculateAnswerCoverageSummary({
      targetSlots: toTargetSlots(items),
      assessments,
      evaluator: filters.evaluator,
      versionMode: filters.versionMode,
    });

  const summary = summarizeBucket(enriched);
  const scopedGroupCount = new Set(enriched.map((item) => `${item.record.archiveSetId ?? "main"}::${item.record.groupId}`)).size;

  const byFunctionalRole: AcBreakdownRow[] = RNTC_FUNCTIONAL_ROLES
    .map((role) => {
      const subset = enriched.filter((item) => item.functionalRole === role);
      return { key: role, label: ROLE_DISPLAY_LABELS[role], summary: summarizeBucket(subset) };
    })
    .filter((row) => row.summary.nTotal > 0);

  const byResearchDirection: AcBreakdownRow[] = [
    ...RNTC_RESEARCH_DIRECTIONS.map((dir) => {
      const subset = enriched.filter((item) => item.directions.includes(dir.code));
      return {
        key: dir.code,
        label: `${dir.code} ${RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[dir.code]}`,
        summary: summarizeBucket(subset),
      };
    }),
    {
      key: "UNCLASSIFIED",
      label: "未分類（null）",
      summary: summarizeBucket(enriched.filter((item) => item.directions.length === 0)),
    },
  ]
    .filter((row) => row.summary.nTotal > 0)
    .sort((a, b) => b.summary.nEval - a.summary.nEval || b.summary.nTotal - a.summary.nTotal);

  const byOrientation: AcBreakdownRow[] = [
    {
      key: "upright",
      label: "正位（Upright）",
      summary: summarizeBucket(enriched.filter((item) => item.record.orientation === "upright")),
    },
    {
      key: "reversed",
      label: "逆位（Reversed）",
      summary: summarizeBucket(enriched.filter((item) => item.record.orientation === "reversed")),
    },
  ].filter((row) => row.summary.nTotal > 0);

  const byArcana: AcBreakdownRow[] = [
    {
      key: "major",
      label: "大阿爾克那（Major）",
      summary: summarizeBucket(enriched.filter((item) => item.record.arcanaType === "major")),
    },
    {
      key: "minor",
      label: "小阿爾克那（Minor）",
      summary: summarizeBucket(enriched.filter((item) => item.record.arcanaType === "minor")),
    },
  ].filter((row) => row.summary.nTotal > 0);

  const byFormula: AcBreakdownRow[] = (["plan_b", "plan_a", "unknown"] as const)
    .map((formula) => ({
      key: formula,
      label: FORMULA_LABELS[formula],
      summary: summarizeBucket(enriched.filter((item) => item.formula === formula)),
    }))
    .filter((row) => row.summary.nTotal > 0);

  const reasonRanking: AcLimitationRankRow[] = ANSWER_LIMITATION_REASON_CODES
    .map((code) => ({
      code,
      label: ANSWER_LIMITATION_REASON_LABELS[code],
      count: summary.reasonCounts[code] ?? 0,
    }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));

  const enrichedBySlotKey = new Map(enriched.map((item) => [item.slotKey, item]));
  const scopedAssessments = assessments.filter((item) =>
    enrichedBySlotKey.has(makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId)),
  );
  const rawDual = compareDualAiInitialAssessments(scopedAssessments);
  const versionGovernance = analyzeAcVersionGovernance(assessments, toTargetSlots(enriched));
  const parallelGovernance = computeSummaryMetricsWithParallelGovernance(
    toTargetSlots(enriched),
    assessments,
    filters.evaluator,
    adoptionDecisions,
  );
  const divergentRows: AcDualAiDivergentRow[] = rawDual.divergentSlots.map((slot) => {
    const info = enrichedBySlotKey.get(slot.slotKey);
    return {
      ...slot,
      archiveSetId: slot.chatgpt.archiveSetId ?? null,
      groupId: info?.record.groupId ?? slot.groupId,
      groupTitle: info?.record.recordType === "open_observation"
        ? (info.record.observationCode ?? "無題觀測")
        : (info?.record.groupTitle ?? slot.groupId),
      questionOrder: info?.record.questionOrder ?? slot.questionOrder,
      cardName: info?.record.cardName ?? "—",
      orientationLabel: info?.record.orientationLabel ?? "",
      functionalRole: info?.functionalRole ?? "UNSPECIFIED",
      chatgptCode: slot.chatgpt.coverageCode,
      geminiCode: slot.gemini.coverageCode,
    };
  });

  return {
    scopedRecordCount: enriched.length,
    scopedGroupCount,
    summary,
    byFunctionalRole,
    byResearchDirection,
    byOrientation,
    byArcana,
    byFormula,
    reasonRanking,
    dualAi: {
      sharedSlotCount: rawDual.sharedSlotCount,
      exactMatchCount: rawDual.exactMatchCount,
      exactMatchRatePct: rawDual.exactMatchRatePct,
      divergentRows,
    },
    versionGovernance,
    parallelGovernance,
  };
}
