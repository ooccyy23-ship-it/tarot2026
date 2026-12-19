import {
  ANSWER_COVERAGE_CODES,
  ANSWER_COVERAGE_EVALUATORS,
  ANSWER_LIMITATION_REASON_CODES,
  makeAnswerCoverageEvaluatorSlotKey,
  makeAnswerCoverageSlotKey,
  type AcAdoptionDecision,
  type AnswerCoverageAssessment,
  type AnswerCoverageCode,
  type AnswerCoverageEvaluator,
  type AnswerLimitationReasonCode,
} from "../types/answerCoverage";

export type AnswerCoverageVersionMode = "initial" | "latest";

export type AnswerCoverageSlotRef = {
  recordId: string;
  archiveSetId?: string | null;
};

export type AnswerCoverageSummaryMetrics = {
  /** 總牌位數 */
  nTotal: number;
  /** 已評估牌位數（每張牌位最多計 1 次，絕不因多評估者或多版本重複計數） */
  nEval: number;
  /** 有效評估分母：AC-F + AC-P + AC-N 合計 */
  nValid: number;
  /** 未評估牌位數（絕不併入 AC-N） */
  unassessedCount: number;
  counts: Record<AnswerCoverageCode, number>;
  /** 完整回答比例：固定為 AC-F / N_valid；當 N_valid === 0 時為 null（顯示「不適用」，不顯示 0%） */
  fullCoverageRatePct: number | null;
  /** 各限制原因標記次數（同一牌位可複選） */
  reasonCounts: Record<AnswerLimitationReasonCode, number>;
};

export type DualAiInitialComparison = {
  sharedSlotCount: number;
  exactMatchCount: number;
  exactMatchRatePct: number | null;
  divergentSlots: Array<{
    slotKey: string;
    recordId: string;
    groupId: string;
    questionOrder: number;
    chatgpt: AnswerCoverageAssessment;
    gemini: AnswerCoverageAssessment;
  }>;
};

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export type AcBranchGraph = {
  nodesById: Map<string, AnswerCoverageAssessment>;
  childrenOf: Map<string, string[]>;
  tips: AnswerCoverageAssessment[];
  hasBrokenAncestor: boolean;
  hasDuplicateIds: boolean;
  hasCycle: boolean;
  hasCrossSlotItems: boolean;
};

/** P4-R02 / Addendum TASK-02：建構單一 (archiveSetId, recordId, evaluator) 之版本有向圖（含循環、重複ID、孤兒、跨槽檢核） */
export function buildAcBranchGraph(scopedChain: ReadonlyArray<AnswerCoverageAssessment>): AcBranchGraph {
  const nodesById = new Map<string, AnswerCoverageAssessment>();
  const childrenOf = new Map<string, string[]>();
  let hasDuplicateIds = false;
  let hasCrossSlotItems = false;
  const anchor = scopedChain[0];

  for (const item of scopedChain) {
    if (nodesById.has(item.assessmentId)) {
      hasDuplicateIds = true;
    } else {
      nodesById.set(item.assessmentId, item);
      childrenOf.set(item.assessmentId, []);
    }
    if (
      anchor
      && (
        item.recordId !== anchor.recordId
        || (item.archiveSetId ?? null) !== (anchor.archiveSetId ?? null)
        || item.evaluator !== anchor.evaluator
      )
    ) {
      hasCrossSlotItems = true;
    }
  }

  let hasBrokenAncestor = false;
  for (const item of nodesById.values()) {
    if (item.supersedesAssessmentId) {
      if (!nodesById.has(item.supersedesAssessmentId) || item.supersedesAssessmentId === item.assessmentId) {
        hasBrokenAncestor = true;
      } else {
        childrenOf.get(item.supersedesAssessmentId)!.push(item.assessmentId);
      }
    }
  }

  // 三色 DFS 偵測多節點循環
  const color = new Map<string, 0 | 1 | 2>();
  let hasCycle = false;
  const visit = (id: string) => {
    color.set(id, 1);
    for (const childId of childrenOf.get(id) ?? []) {
      const c = color.get(childId) ?? 0;
      if (c === 1) {
        hasCycle = true;
      } else if (c === 0) {
        visit(childId);
      }
    }
    color.set(id, 2);
  };
  for (const id of nodesById.keys()) {
    if ((color.get(id) ?? 0) === 0) visit(id);
  }

  const tips = [...nodesById.values()]
    .filter((item) => (childrenOf.get(item.assessmentId)?.length ?? 0) === 0)
    .sort((a, b) => a.assessmentId.localeCompare(b.assessmentId));
  return { nodesById, childrenOf, tips, hasBrokenAncestor, hasDuplicateIds, hasCycle, hasCrossSlotItems };
}

/** 沿 childrenOf 僅追蹤指定採用節點之直系後繼末端（絕不納入其他無關平行分支末端） */
export function findDescendantTips(graph: AcBranchGraph, rootAssessmentId: string): string[] {
  const tipSet = new Set(graph.tips.map((t) => t.assessmentId));
  const visited = new Set<string>([rootAssessmentId]);
  const queue: string[] = [...(graph.childrenOf.get(rootAssessmentId) ?? [])];
  const descendantTips: string[] = [];
  while (queue.length > 0) {
    const currentId = queue.shift()!;
    if (visited.has(currentId)) continue;
    visited.add(currentId);
    if (tipSet.has(currentId)) descendantTips.push(currentId);
    for (const childId of graph.childrenOf.get(currentId) ?? []) {
      if (!visited.has(childId)) queue.push(childId);
    }
  }
  return descendantTips.sort();
}

/** P4-R02：未決平行末端之逐欄一致摘要（絕不回傳 tips[0] 作為代表 AC） */
export type ParallelUndecidedAgreedSummary = {
  agreedCoverageCode: AnswerCoverageCode | null;
  agreedReasonCodes: AnswerLimitationReasonCode[] | null;
  agreedFunctionalRole: string | null;
  agreedPrimaryDirection: string | null;
  divergentFields: string[];
};

export function summarizeParallelTipsAgreement(
  tips: ReadonlyArray<AnswerCoverageAssessment>,
): ParallelUndecidedAgreedSummary {
  const divergentFields: string[] = [];
  const covSet = new Set(tips.map((t) => t.coverageCode));
  const agreedCoverageCode = covSet.size === 1 ? tips[0].coverageCode : null;
  if (covSet.size > 1) divergentFields.push("coverageCode");

  const reasonSigs = new Set(tips.map((t) => JSON.stringify([...t.limitationReasonCodes].sort())));
  const agreedReasonCodes = reasonSigs.size === 1 ? [...tips[0].limitationReasonCodes] : null;
  if (reasonSigs.size > 1) divergentFields.push("limitationReasonCodes");

  const roleSet = new Set(tips.map((t) => t.functionalRole));
  const agreedFunctionalRole = roleSet.size === 1 ? tips[0].functionalRole : null;
  if (roleSet.size > 1) divergentFields.push("functionalRole");

  const dirSet = new Set(tips.map((t) => t.primaryResearchDirection ?? null));
  const agreedPrimaryDirection = dirSet.size === 1 ? (tips[0].primaryResearchDirection ?? null) : null;
  if (dirSet.size > 1) divergentFields.push("primaryResearchDirection");

  return {
    agreedCoverageCode,
    agreedReasonCodes,
    agreedFunctionalRole,
    agreedPrimaryDirection,
    divergentFields,
  };
}

export type ResolvedSlotAdoptionStateV12 =
  | { status: "EMPTY"; tips: []; adoptedAssessment: null }
  | { status: "CORRUPTED_NO_VALID_TIP"; tips: []; adoptedAssessment: null; anomalyReason: string }
  | { status: "SINGLE_TIP_NATURAL"; tips: [AnswerCoverageAssessment]; adoptedAssessment: null; naturalTip: AnswerCoverageAssessment }
  | { status: "SINGLE_TIP_MANUALLY_ADOPTED"; tips: [AnswerCoverageAssessment]; adoptedAssessment: AnswerCoverageAssessment; decision: AcAdoptionDecision }
  | { status: "PARALLEL_UNDECIDED"; tips: AnswerCoverageAssessment[]; adoptedAssessment: null; agreedSummary: ParallelUndecidedAgreedSummary }
  | { status: "PARALLEL_MANUALLY_ADOPTED"; tips: AnswerCoverageAssessment[]; adoptedAssessment: AnswerCoverageAssessment; decision: AcAdoptionDecision }
  | {
      status: "ADOPTED_HAS_SUCCESSOR_REVISION";
      tips: AnswerCoverageAssessment[];
      adoptedAssessment: AnswerCoverageAssessment;
      successorTipIds: string[];
      otherParallelTipIds: string[];
      decision: AcAdoptionDecision;
    }
  | { status: "DECISION_CONFLICT"; tips: AnswerCoverageAssessment[]; conflictingDecisions: AcAdoptionDecision[]; adoptedAssessment: null };

/**
 * P4-R02 / Addendum TASK-02：嚴格結構化槽位解析
 * - 不以最新決議時間覆蓋多筆未撤銷決議（activeAdopts.length > 1 一律回傳 DECISION_CONFLICT）
 * - REVOKE 必須核對目標屬於同複合鍵且為 ADOPT
 * - 未決平行末端絕不回傳 tips[0] 作為代表 AC
 */
export function resolveSlotAdoptionStateV12(
  scopedChain: ReadonlyArray<AnswerCoverageAssessment>,
  scopedDecisions: ReadonlyArray<AcAdoptionDecision>,
): ResolvedSlotAdoptionStateV12 {
  if (scopedChain.length === 0) {
    return { status: "EMPTY", tips: [], adoptedAssessment: null };
  }
  const graph = buildAcBranchGraph(scopedChain);
  // P4-R02：只要存在重複 ID、多節點循環、孤兒父版、異槽混入或無有效末端，即不可視為健康單末端
  if (graph.hasDuplicateIds || graph.hasCycle || graph.hasBrokenAncestor || graph.hasCrossSlotItems || graph.tips.length === 0) {
    const reasons: string[] = [];
    if (graph.hasDuplicateIds) reasons.push("重複 assessmentId");
    if (graph.hasCycle) reasons.push("多節點循環指向");
    if (graph.hasBrokenAncestor) reasons.push("孤兒或自指父版本");
    if (graph.hasCrossSlotItems) reasons.push("跨槽位或跨評估者混入");
    if (graph.tips.length === 0) reasons.push("無任何有效末端");
    return {
      status: "CORRUPTED_NO_VALID_TIP",
      tips: [],
      adoptedAssessment: null,
      anomalyReason: `版本圖完整性異常（${reasons.join("、")}），禁止納入統計。`,
    };
  }

  const slotSample = scopedChain[0];
  const validScopedDecisions = scopedDecisions.filter(
    (d) =>
      d.recordId === slotSample.recordId
      && (d.archiveSetId ?? null) === (slotSample.archiveSetId ?? null)
      && d.evaluator === slotSample.evaluator,
  );
  const adoptById = new Map<string, AcAdoptionDecision>();
  for (const d of validScopedDecisions) {
    if (d.decisionAction === "ADOPT") adoptById.set(d.decisionId, d);
  }
  const revokedAdoptIds = new Set<string>();
  for (const d of validScopedDecisions) {
    if (d.decisionAction === "REVOKE") {
      if (d.supersedesDecisionId && adoptById.has(d.supersedesDecisionId)) {
        revokedAdoptIds.add(d.supersedesDecisionId);
      }
    } else if (d.decisionAction === "ADOPT") {
      if (d.supersedesDecisionId && adoptById.has(d.supersedesDecisionId)) {
        revokedAdoptIds.add(d.supersedesDecisionId);
      }
      for (const resolvedId of d.resolvedConflictDecisionIds ?? []) {
        if (adoptById.has(resolvedId)) revokedAdoptIds.add(resolvedId);
      }
    }
  }

  const activeAdopts = [...adoptById.values()].filter((d) => !revokedAdoptIds.has(d.decisionId));
  if (activeAdopts.length > 1) {
    return {
      status: "DECISION_CONFLICT",
      tips: graph.tips,
      conflictingDecisions: activeAdopts,
      adoptedAssessment: null,
    };
  }

  if (activeAdopts.length === 1) {
    const active = activeAdopts[0];
    const adoptedNode = active.adoptedAssessmentId ? graph.nodesById.get(active.adoptedAssessmentId) : undefined;
    // P4-R02：無效採用目標絕不可靜默落入自然末端，必須回報異常
    if (!adoptedNode) {
      return {
        status: "CORRUPTED_NO_VALID_TIP",
        tips: [],
        adoptedAssessment: null,
        anomalyReason: `生效採用決議 ${active.decisionId} 指向不存在的 assessmentId（${active.adoptedAssessmentId ?? "null"}）。`,
      };
    }
    const tipIds = graph.tips.map((t) => t.assessmentId);
    if (tipIds.includes(adoptedNode.assessmentId)) {
      if (graph.tips.length === 1) {
        return {
          status: "SINGLE_TIP_MANUALLY_ADOPTED",
          tips: [graph.tips[0]],
          adoptedAssessment: adoptedNode,
          decision: active,
        };
      }
      return {
        status: "PARALLEL_MANUALLY_ADOPTED",
        tips: graph.tips,
        adoptedAssessment: adoptedNode,
        decision: active,
      };
    }
    const successorTipIds = findDescendantTips(graph, adoptedNode.assessmentId);
    if (successorTipIds.length === 0) {
      return {
        status: "CORRUPTED_NO_VALID_TIP",
        tips: [],
        adoptedAssessment: null,
        anomalyReason: `已採用版本 ${adoptedNode.assessmentId} 非末端且無任何直系後繼末端（圖結構異常）。`,
      };
    }
    const otherParallelTipIds = tipIds.filter((id) => !successorTipIds.includes(id));
    return {
      status: "ADOPTED_HAS_SUCCESSOR_REVISION",
      tips: graph.tips,
      adoptedAssessment: adoptedNode,
      successorTipIds,
      otherParallelTipIds,
      decision: active,
    };
  }

  if (graph.tips.length === 1) {
    return {
      status: "SINGLE_TIP_NATURAL",
      tips: [graph.tips[0]],
      adoptedAssessment: null,
      naturalTip: graph.tips[0],
    };
  }
  return {
    status: "PARALLEL_UNDECIDED",
    tips: graph.tips,
    adoptedAssessment: null,
    agreedSummary: summarizeParallelTipsAgreement(graph.tips),
  };
}

/**
 * 依 (recordId, archiveSetId, evaluator) 取出具確定單一代表版本之評估；
 * P4-R02：未決平行末端、決議衝突、無有效末端異常絕不以 tips[0] 或時間自動裁決。
 */
export function selectAssessmentsByVersionMode(
  assessments: ReadonlyArray<AnswerCoverageAssessment>,
  versionMode: AnswerCoverageVersionMode = "initial",
  evaluatorFilter?: AnswerCoverageEvaluator,
  adoptionDecisions: ReadonlyArray<AcAdoptionDecision> = [],
): AnswerCoverageAssessment[] {
  const grouped = new Map<string, AnswerCoverageAssessment[]>();
  for (const item of assessments) {
    if (evaluatorFilter && item.evaluator !== evaluatorFilter) continue;
    const key = makeAnswerCoverageEvaluatorSlotKey(item.recordId, item.archiveSetId, item.evaluator);
    const list = grouped.get(key);
    if (list) list.push(item);
    else grouped.set(key, [item]);
  }

  const selected: AnswerCoverageAssessment[] = [];
  for (const chain of grouped.values()) {
    if (versionMode === "initial") {
      const roots = chain.filter((item) => item.isInitialAssessment || item.revisionNumber === 1);
      if (roots.length === 1) {
        selected.push(roots[0]);
      }
      // 多筆初始根節點屬平行未決，不靜默擇一
      continue;
    }

    const resolved = resolveSlotAdoptionStateV12(chain, adoptionDecisions);
    if (resolved.status === "SINGLE_TIP_NATURAL") {
      selected.push(resolved.naturalTip);
    } else if (
      resolved.status === "SINGLE_TIP_MANUALLY_ADOPTED"
      || resolved.status === "PARALLEL_MANUALLY_ADOPTED"
      || resolved.status === "ADOPTED_HAS_SUCCESSOR_REVISION"
    ) {
      selected.push(resolved.adoptedAssessment);
    }
    // PARALLEL_UNDECIDED / DECISION_CONFLICT / CORRUPTED_NO_VALID_TIP：不回傳代表 AC
  }
  return selected;
}

/**
 * P4-R02：整合未決平行末端共同欄位統計（每個 recordId 最多計 1 次；不自動採用完整 AC 版本）
 * - 自然單末端／已人工採用：計入其 coverageCode 與 limitationReasonCodes。
 * - PARALLEL_UNDECIDED：若所有末端在 coverageCode 一致，計入 coverageCode 一次；若 reasonCodes 一致，計入 reasonCodes 一次；
 *   分歧欄位不計入單一值，另以 divergentCoverageSlotCount / undecidedParallelSlotCount 明確揭露分母。
 */
export function computeSummaryMetricsWithParallelGovernance(
  slots: ReadonlyArray<AnswerCoverageSlotRef>,
  assessments: ReadonlyArray<AnswerCoverageAssessment>,
  evaluator: AnswerCoverageEvaluator,
  adoptionDecisions: ReadonlyArray<AcAdoptionDecision> = [],
): AnswerCoverageSummaryMetrics & {
  undecidedParallelSlotCount: number;
  divergentCoverageSlotCount: number;
  corruptedSlotCount: number;
  decisionConflictSlotCount: number;
} {
  const counts: Record<AnswerCoverageCode, number> = {
    "AC-F": 0, "AC-P": 0, "AC-N": 0, "AC-U": 0, "AC-X": 0,
  };
  const reasonCounts = Object.fromEntries(
    ANSWER_LIMITATION_REASON_CODES.map((c) => [c, 0]),
  ) as Record<AnswerLimitationReasonCode, number>;

  const bySlot = new Map<string, AnswerCoverageAssessment[]>();
  for (const item of assessments) {
    if (item.evaluator !== evaluator) continue;
    const key = makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId);
    const list = bySlot.get(key) ?? [];
    list.push(item);
    bySlot.set(key, list);
  }

  let nEval = 0;
  let undecidedParallelSlotCount = 0;
  let divergentCoverageSlotCount = 0;
  let corruptedSlotCount = 0;
  let decisionConflictSlotCount = 0;

  const uniqueSlotKeys = [...new Set(slots.map((s) => makeAnswerCoverageSlotKey(s.recordId, s.archiveSetId)))];
  for (const slotKey of uniqueSlotKeys) {
    const chain = bySlot.get(slotKey) ?? [];
    if (chain.length === 0) continue;
    const resolved = resolveSlotAdoptionStateV12(chain, adoptionDecisions);
    if (resolved.status === "CORRUPTED_NO_VALID_TIP") {
      corruptedSlotCount += 1;
      continue;
    }
    if (resolved.status === "DECISION_CONFLICT") {
      decisionConflictSlotCount += 1;
      continue;
    }
    if (resolved.status === "SINGLE_TIP_NATURAL") {
      nEval += 1;
      counts[resolved.naturalTip.coverageCode] += 1;
      for (const r of resolved.naturalTip.limitationReasonCodes) reasonCounts[r] += 1;
    } else if (
      resolved.status === "SINGLE_TIP_MANUALLY_ADOPTED"
      || resolved.status === "PARALLEL_MANUALLY_ADOPTED"
      || resolved.status === "ADOPTED_HAS_SUCCESSOR_REVISION"
    ) {
      nEval += 1;
      counts[resolved.adoptedAssessment.coverageCode] += 1;
      for (const r of resolved.adoptedAssessment.limitationReasonCodes) reasonCounts[r] += 1;
    } else if (resolved.status === "PARALLEL_UNDECIDED") {
      undecidedParallelSlotCount += 1;
      if (resolved.agreedSummary.agreedCoverageCode) {
        nEval += 1;
        counts[resolved.agreedSummary.agreedCoverageCode] += 1;
      } else {
        divergentCoverageSlotCount += 1;
      }
      if (resolved.agreedSummary.agreedReasonCodes) {
        for (const r of resolved.agreedSummary.agreedReasonCodes) reasonCounts[r] += 1;
      }
    }
  }

  const nTotal = uniqueSlotKeys.length;
  const nValid = counts["AC-F"] + counts["AC-P"] + counts["AC-N"];
  return {
    nTotal,
    nEval,
    nValid,
    unassessedCount: Math.max(0, nTotal - nEval - divergentCoverageSlotCount - corruptedSlotCount - decisionConflictSlotCount),
    counts,
    fullCoverageRatePct: nValid > 0 ? round1((counts["AC-F"] / nValid) * 100) : null,
    reasonCounts,
    undecidedParallelSlotCount,
    divergentCoverageSlotCount,
    corruptedSlotCount,
    decisionConflictSlotCount,
  };
}

export type UnresolvedDuplicateInitialSlot = {
  evaluatorSlotKey: string;
  slotKey: string;
  recordId: string;
  groupId: string;
  questionOrder: number;
  archiveSetId: string | null;
  evaluator: AnswerCoverageEvaluator;
  initialAssessmentIds: string[];
  totalDocsInChain: number;
  maxRevisionNumber: number;
  /** initial 模式下存在多筆 v1 初始評估競爭 */
  blocksInitialEffectiveVersion: boolean;
  /** latest 模式下最高修訂版仍存在多筆同版號競爭 */
  blocksLatestEffectiveVersion: boolean;
  hasCoverageCodeDivergence: boolean;
  hasDirectionDivergence: boolean;
};

export type EvaluatorVersionBreakdown = {
  evaluator: AnswerCoverageEvaluator;
  /** 該 AI 獨立有效評估題位數（不重複題位） */
  effectiveSlotCount: number;
  /** 該 AI 之 AC 歷史文件總數（含 v1、v2 及重複初始） */
  historyDocCount: number;
  /** 該 AI 的歷史修訂版本筆數（revisionNumber > 1 或具 supersedesAssessmentId） */
  historicalRevisionCount: number;
  /** 該 AI 尚未解決的重複初始評估題位數 */
  unresolvedDuplicateInitialSlotCount: number;
};

export type AcVersionGovernanceSummary = {
  /** 原始觀測題位數量（不重複 slotKey） */
  originalSlotCount: number;
  /** AC 歷史文件總數（含 v1、v2 及未解決重複初始） */
  acHistoryDocCount: number;
  /** 有效 AC 評估版本數（依 (slotKey, evaluator) 去重，不同 AI 獨立保留，不重複計入同 AI 的 v1/v2） */
  effectiveEvaluatorSlotCount: number;
  /** 至少被 1 位評估者評估之唯一題位數 */
  distinctAssessedSlotCount: number;
  /** 同一 AI 的歷史修訂版本筆數（不重複計入有效分母） */
  historicalRevisionCount: number;
  /** 不同 AI 各自獨立統計 */
  byEvaluator: EvaluatorVersionBreakdown[];
  /** 尚未解決的重複初始評估題位清冊（絕不自動刪除或合併） */
  unresolvedDuplicateInitialSlots: UnresolvedDuplicateInitialSlot[];
  /** 尚未解決重複初始評估造成的多餘 v1 文件數 */
  unresolvedDuplicateInitialExtraDocCount: number;
  /** 影響 initial 模式有效版本判定的重複初始題位數 */
  initialEffectiveVersionBlockerCount: number;
  /** 影響 latest 模式有效版本判定的重複初始題位數 */
  latestEffectiveVersionBlockerCount: number;
};

/**
 * 統計並稽核 AC 版本治理狀態：
 * 嚴格區分「原始觀測題位數」「AC 歷史文件總數」「有效 AC 評估版本」「不同 AI 獨立評估」
 * 「同一 AI 歷史修訂版本」與「尚未解決的重複初始評估」，不自行刪除或合併既有重複初始紀錄。
 */
export function analyzeAcVersionGovernance(
  assessments: ReadonlyArray<AnswerCoverageAssessment>,
  targetSlots?: ReadonlyArray<AnswerCoverageSlotRef>,
): AcVersionGovernanceSummary {
  const allowedSlotKeys = targetSlots
    ? new Set(targetSlots.map((slot) => makeAnswerCoverageSlotKey(slot.recordId, slot.archiveSetId)))
    : null;

  const scoped = allowedSlotKeys
    ? assessments.filter((item) => allowedSlotKeys.has(makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId)))
    : [...assessments];

  const groupedByEvalSlot = new Map<string, AnswerCoverageAssessment[]>();
  const assessedSlotKeys = new Set<string>();
  for (const item of scoped) {
    const slotKey = makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId);
    assessedSlotKeys.add(slotKey);
    const evalSlotKey = makeAnswerCoverageEvaluatorSlotKey(item.recordId, item.archiveSetId, item.evaluator);
    const list = groupedByEvalSlot.get(evalSlotKey);
    if (list) list.push(item);
    else groupedByEvalSlot.set(evalSlotKey, [item]);
  }

  const evalAcc = new Map<AnswerCoverageEvaluator, EvaluatorVersionBreakdown>(
    ANSWER_COVERAGE_EVALUATORS.map((ev) => [
      ev,
      {
        evaluator: ev,
        effectiveSlotCount: 0,
        historyDocCount: 0,
        historicalRevisionCount: 0,
        unresolvedDuplicateInitialSlotCount: 0,
      },
    ]),
  );

  const unresolvedDuplicateInitialSlots: UnresolvedDuplicateInitialSlot[] = [];
  let historicalRevisionCount = 0;
  let unresolvedDuplicateInitialExtraDocCount = 0;

  for (const [evalSlotKey, chain] of groupedByEvalSlot.entries()) {
    const ordered = [...chain].sort(
      (a, b) =>
        (a.revisionNumber - b.revisionNumber)
        || a.createdAt.localeCompare(b.createdAt)
        || a.assessmentId.localeCompare(b.assessmentId),
    );
    const head = ordered[0];
    const bucket = evalAcc.get(head.evaluator);
    const revDocs = ordered.filter((item) => item.revisionNumber > 1 || Boolean(item.supersedesAssessmentId));
    const initialDocs = ordered.filter((item) => item.isInitialAssessment || (item.revisionNumber === 1 && !item.supersedesAssessmentId));
    const maxRev = ordered.reduce((m, item) => Math.max(m, item.revisionNumber), 1);
    const topRevDocs = ordered.filter((item) => item.revisionNumber === maxRev);

    historicalRevisionCount += revDocs.length;
    if (bucket) {
      bucket.effectiveSlotCount += 1;
      bucket.historyDocCount += ordered.length;
      bucket.historicalRevisionCount += revDocs.length;
    }

    if (initialDocs.length > 1) {
      unresolvedDuplicateInitialExtraDocCount += initialDocs.length - 1;
      if (bucket) bucket.unresolvedDuplicateInitialSlotCount += 1;
      const distinctCodes = new Set(initialDocs.map((item) => item.coverageCode));
      const distinctDirs = new Set(
        initialDocs.map(
          (item) => `${item.primaryResearchDirection ?? ""}::${[...(item.secondaryResearchDirections ?? [])].sort().join(",")}`,
        ),
      );
      unresolvedDuplicateInitialSlots.push({
        evaluatorSlotKey: evalSlotKey,
        slotKey: makeAnswerCoverageSlotKey(head.recordId, head.archiveSetId),
        recordId: head.recordId,
        groupId: head.groupId,
        questionOrder: head.questionOrder,
        archiveSetId: head.archiveSetId ?? null,
        evaluator: head.evaluator,
        initialAssessmentIds: initialDocs.map((item) => item.assessmentId),
        totalDocsInChain: ordered.length,
        maxRevisionNumber: maxRev,
        blocksInitialEffectiveVersion: true,
        blocksLatestEffectiveVersion: topRevDocs.length > 1,
        hasCoverageCodeDivergence: distinctCodes.size > 1,
        hasDirectionDivergence: distinctDirs.size > 1,
      });
    }
  }

  unresolvedDuplicateInitialSlots.sort(
    (a, b) => a.groupId.localeCompare(b.groupId) || a.questionOrder - b.questionOrder || a.evaluator.localeCompare(b.evaluator),
  );

  return {
    originalSlotCount: allowedSlotKeys ? allowedSlotKeys.size : assessedSlotKeys.size,
    acHistoryDocCount: scoped.length,
    effectiveEvaluatorSlotCount: groupedByEvalSlot.size,
    distinctAssessedSlotCount: assessedSlotKeys.size,
    historicalRevisionCount,
    byEvaluator: ANSWER_COVERAGE_EVALUATORS.map((ev) => evalAcc.get(ev)!).filter((row) => row.historyDocCount > 0),
    unresolvedDuplicateInitialSlots,
    unresolvedDuplicateInitialExtraDocCount,
    initialEffectiveVersionBlockerCount: unresolvedDuplicateInitialSlots.filter((s) => s.blocksInitialEffectiveVersion).length,
    latestEffectiveVersionBlockerCount: unresolvedDuplicateInitialSlots.filter((s) => s.blocksLatestEffectiveVersion).length,
  };
}

/**
 * 計算單一評估者（或單一指定視角）之 AC 分母統計：
 * - N_total：目標母體不重複牌位數
 * - N_eval：已評估牌位數
 * - N_valid：AC-F + AC-P + AC-N
 * - 完整回答比例固定為 AC-F / N_valid（N_valid === 0 回傳 null）
 * - 嚴格以唯一牌位去重，絕不將同牌位多筆評估或修訂版誤計為多張牌
 */
export function calculateAnswerCoverageSummary(input: {
  targetSlots: ReadonlyArray<AnswerCoverageSlotRef>;
  assessments: ReadonlyArray<AnswerCoverageAssessment>;
  evaluator: AnswerCoverageEvaluator;
  versionMode?: AnswerCoverageVersionMode;
}): AnswerCoverageSummaryMetrics {
  const { targetSlots, assessments, evaluator, versionMode = "initial" } = input;
  const uniqueSlotKeys = new Set(
    targetSlots.map((slot) => makeAnswerCoverageSlotKey(slot.recordId, slot.archiveSetId)),
  );
  const nTotal = uniqueSlotKeys.size;

  const selected = selectAssessmentsByVersionMode(assessments, versionMode, evaluator);
  const bySlot = new Map<string, AnswerCoverageAssessment>();
  for (const item of selected) {
    const slotKey = makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId);
    if (uniqueSlotKeys.has(slotKey) && !bySlot.has(slotKey)) {
      bySlot.set(slotKey, item);
    }
  }

  const counts = Object.fromEntries(ANSWER_COVERAGE_CODES.map((code) => [code, 0])) as Record<AnswerCoverageCode, number>;
  const reasonCounts = Object.fromEntries(ANSWER_LIMITATION_REASON_CODES.map((code) => [code, 0])) as Record<
    AnswerLimitationReasonCode,
    number
  >;

  for (const item of bySlot.values()) {
    counts[item.coverageCode] += 1;
    for (const reason of item.limitationReasonCodes) {
      reasonCounts[reason] += 1;
    }
  }

  const nEval = bySlot.size;
  const nValid = counts["AC-F"] + counts["AC-P"] + counts["AC-N"];
  const unassessedCount = Math.max(0, nTotal - nEval);
  const fullCoverageRatePct = nValid === 0 ? null : round1((counts["AC-F"] / nValid) * 100);

  return {
    nTotal,
    nEval,
    nValid,
    unassessedCount,
    counts,
    fullCoverageRatePct,
    reasonCounts,
  };
}

/** 比較 ChatGPT 與 Gemini 在共同牌位上的首次評估一致度與分歧清單 */
export function compareDualAiInitialAssessments(
  assessments: ReadonlyArray<AnswerCoverageAssessment>,
): DualAiInitialComparison {
  const gptInitial = selectAssessmentsByVersionMode(assessments, "initial", "chatgpt");
  const gemInitial = selectAssessmentsByVersionMode(assessments, "initial", "gemini");

  const gptBySlot = new Map(
    gptInitial.map((item) => [makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId), item]),
  );

  let sharedSlotCount = 0;
  let exactMatchCount = 0;
  const divergentSlots: DualAiInitialComparison["divergentSlots"] = [];

  for (const gem of gemInitial) {
    const slotKey = makeAnswerCoverageSlotKey(gem.recordId, gem.archiveSetId);
    const gpt = gptBySlot.get(slotKey);
    if (!gpt) continue;
    sharedSlotCount += 1;
    if (gpt.coverageCode === gem.coverageCode) {
      exactMatchCount += 1;
    } else {
      divergentSlots.push({
        slotKey,
        recordId: gem.recordId,
        groupId: gem.groupId,
        questionOrder: gem.questionOrder,
        chatgpt: gpt,
        gemini: gem,
      });
    }
  }

  return {
    sharedSlotCount,
    exactMatchCount,
    exactMatchRatePct: sharedSlotCount === 0 ? null : round1((exactMatchCount / sharedSlotCount) * 100),
    divergentSlots,
  };
}

export function formatAcPercentage(value: number | null): string {
  return value === null ? "不適用" : `${value.toFixed(1)}%`;
}

export type GroupAcCompletionStatus = "complete" | "partial" | "unassessed" | "na";

export type GroupAcStatusSummary = {
  status: GroupAcCompletionStatus;
  totalSlots: number;
  assessedSlots: number;
  chatgptSlots: number;
  geminiSlots: number;
  humanSlots: number;
  isDualAiComplete: boolean;
  label: string;
  tooltip: string;
};

export function buildAcSlotEvaluatorMap(
  assessments: ReadonlyArray<AnswerCoverageAssessment>,
): Map<string, Set<AnswerCoverageEvaluator>> {
  const map = new Map<string, Set<AnswerCoverageEvaluator>>();
  for (const item of assessments) {
    const key = makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId);
    let set = map.get(key);
    if (!set) {
      set = new Set<AnswerCoverageEvaluator>();
      map.set(key, set);
    }
    set.add(item.evaluator);
  }
  return map;
}

export function summarizeGroupAcStatus(
  groupRecords: ReadonlyArray<{ id: string; archiveSetId?: string | null; recordType?: string }>,
  slotEvaluatorMap: ReadonlyMap<string, ReadonlySet<AnswerCoverageEvaluator>>,
): GroupAcStatusSummary {
  const totalSlots = groupRecords.length;
  const isOpenObservation = groupRecords[0]?.recordType === "open_observation";
  let assessedSlots = 0;
  let chatgptSlots = 0;
  let geminiSlots = 0;
  let humanSlots = 0;

  for (const rec of groupRecords) {
    const evaluators = slotEvaluatorMap.get(makeAnswerCoverageSlotKey(rec.id, rec.archiveSetId ?? null));
    if (!evaluators || evaluators.size === 0) continue;
    assessedSlots += 1;
    if (evaluators.has("chatgpt")) chatgptSlots += 1;
    if (evaluators.has("gemini")) geminiSlots += 1;
    if (evaluators.has("human")) humanSlots += 1;
  }

  const isDualAiComplete = totalSlots > 0 && chatgptSlots === totalSlots && geminiSlots === totalSlots;
  const detailText = `ChatGPT ${chatgptSlots}/${totalSlots} · Gemini ${geminiSlots}/${totalSlots}${humanSlots > 0 ? ` · 人工 ${humanSlots}/${totalSlots}` : ""}`;

  if (isOpenObservation && assessedSlots === 0) {
    return {
      status: "na",
      totalSlots,
      assessedSlots,
      chatgptSlots,
      geminiSlots,
      humanSlots,
      isDualAiComplete: false,
      label: "AC 不適用",
      tooltip: "無題觀測不適用有題回答涵蓋評估",
    };
  }

  if (assessedSlots === 0) {
    return {
      status: "unassessed",
      totalSlots,
      assessedSlots,
      chatgptSlots,
      geminiSlots,
      humanSlots,
      isDualAiComplete: false,
      label: "未評估 AC",
      tooltip: "尚未建立任何 AC 評估（點擊前往詳情頁建立或批次匯入 AC JSON）",
    };
  }

  if (assessedSlots < totalSlots) {
    return {
      status: "partial",
      totalSlots,
      assessedSlots,
      chatgptSlots,
      geminiSlots,
      humanSlots,
      isDualAiComplete: false,
      label: `AC 進行中 ${assessedSlots}/${totalSlots}`,
      tooltip: `已完成 ${assessedSlots}/${totalSlots} 題 AC 評估（${detailText}）`,
    };
  }

  return {
    status: "complete",
    totalSlots,
    assessedSlots,
    chatgptSlots,
    geminiSlots,
    humanSlots,
    isDualAiComplete,
    label: isDualAiComplete ? `✓ AC 雙評 ${totalSlots}/${totalSlots}` : `✓ 已完成 AC ${totalSlots}/${totalSlots}`,
    tooltip: `已完成全部 ${totalSlots} 題 AC 評估（${detailText}）`,
  };
}
