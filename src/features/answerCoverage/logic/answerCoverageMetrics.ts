import {
  ANSWER_COVERAGE_CODES,
  ANSWER_LIMITATION_REASON_CODES,
  makeAnswerCoverageEvaluatorSlotKey,
  makeAnswerCoverageSlotKey,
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

/** 依 (recordId, archiveSetId, evaluator) 取出每位評估者的「首次評估（預設）」或「最新有效修訂版」 */
export function selectAssessmentsByVersionMode(
  assessments: ReadonlyArray<AnswerCoverageAssessment>,
  versionMode: AnswerCoverageVersionMode = "initial",
  evaluatorFilter?: AnswerCoverageEvaluator,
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
    const ordered = [...chain].sort(
      (a, b) => (a.revisionNumber - b.revisionNumber) || a.createdAt.localeCompare(b.createdAt),
    );
    if (versionMode === "initial") {
      const initial = ordered.find((item) => item.isInitialAssessment) ?? ordered[0];
      selected.push(initial);
    } else {
      selected.push(ordered[ordered.length - 1]);
    }
  }
  return selected;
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
