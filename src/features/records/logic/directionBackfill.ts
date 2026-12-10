import type {
  ParsedTarotRecord,
  TarotRecordGroupSummary,
  TarotResearchDirectionCode,
  TarotResearchDirectionCodingSource,
} from "../types/tarotRecord";
import {
  AC_RULE_VERSION,
  RNTC_RESEARCH_DIRECTION_CODES,
  makeAnswerCoverageEvaluatorSlotKey,
  makeAnswerCoverageSlotKey,
  type AnswerCoverageAssessment,
  type AnswerCoverageDraftInput,
} from "../../answerCoverage/types/answerCoverage";
import {
  buildAnswerCoverageContentFingerprint,
  normalizeReasonCodes,
  normalizeSecondaryDirections,
} from "../../answerCoverage/logic/answerCoverageValidation";
import {
  analyzeAcVersionGovernance,
  selectAssessmentsByVersionMode,
  type AcVersionGovernanceSummary,
} from "../../answerCoverage/logic/answerCoverageMetrics";

const DIRECTION_CODE_SET = new Set<string>(RNTC_RESEARCH_DIRECTION_CODES);
export const DIRECTION_BACKFILL_REVISION_NOTE =
  "2026-12-10 第三期研究面向事後補登（POST_HOC，依核定方案僅補齊研究面向欄位）";

export type DirectionBackfillSourceRecord = {
  id: string;
  groupId: string;
  recordType?: string;
  questionOrder?: number;
  primaryResearchDirection?: string | null;
  secondaryResearchDirections?: string[];
  researchDirectionCodingSource?: string | null;
};

export type DirectionBackfillSourceAssessment = {
  assessmentId: string;
  recordId: string;
  groupId: string;
  questionOrder?: number;
  archiveSetId?: string | null;
  evaluator?: string;
  primaryResearchDirection?: string | null;
  secondaryResearchDirections?: string[];
  researchDirectionCodingSource?: string | null;
};

export type DirectionBackfillSourcePayload = {
  exportedAt?: string;
  records: DirectionBackfillSourceRecord[];
  answerCoverageAssessments: DirectionBackfillSourceAssessment[];
};

export type DirectionBackfillRecordUpdate = {
  recordId: string;
  groupId: string;
  questionOrder: number;
  primaryResearchDirection: TarotResearchDirectionCode;
  secondaryResearchDirections: TarotResearchDirectionCode[];
  researchDirectionCodingSource: "POST_HOC";
  sourceFileCodingSource: string | null;
  correctedCodingSourceFromPreRegistered: boolean;
};

export type DirectionBackfillGroupUpdate = {
  groupId: string;
  recordIds: string[];
  needsGroupSummaryUpdate: boolean;
  primaryResearchDirection: TarotResearchDirectionCode;
  secondaryResearchDirections: TarotResearchDirectionCode[];
  researchDirectionCodingSource: "POST_HOC";
};

export type DirectionBackfillAcRevisionPlan = {
  targetPreviousAssessmentId: string;
  newAssessmentId: string;
  recordId: string;
  groupId: string;
  questionOrder: number;
  archiveSetId: string | null;
  evaluator: AnswerCoverageAssessment["evaluator"];
  nextRevisionNumber: number;
  newContentFingerprint: string;
  sourceFileCodingSource: string | null;
  correctedCodingSourceFromPreRegistered: boolean;
  inDuplicateInitialSlot: boolean;
  draft: AnswerCoverageDraftInput;
};

export type DirectionBackfillConflict = {
  layer: "record" | "ac";
  id: string;
  groupId: string;
  questionOrder?: number;
  reason: string;
  existing: {
    primary: string | null;
    secondary: string[];
    codingSource: string | null;
  };
  incoming: {
    primary: string | null;
    secondary: string[];
    codingSource: string | null;
  };
};

export type DirectionBackfillIssue = {
  layer: "record" | "ac";
  id: string;
  groupId?: string;
  message: string;
};

export type CodingSourceCorrectionEntry = {
  layer: "record" | "ac";
  id: string;
  groupId: string;
  questionOrder: number;
  sourceFileValue: "PRE_REGISTERED";
  enforcedValue: "POST_HOC";
};

export type DirectionBackfillPlan = {
  sourceExportedAt: string | null;
  sourceCounts: {
    records: number;
    questionedRecords: number;
    openObservationRecords: number;
    assessments: number;
  };
  liveCounts: {
    records: number;
    questionedRecords: number;
    openObservationRecords: number;
    groups: number;
    assessments: number;
  };
  recordUpdates: DirectionBackfillRecordUpdate[];
  groupUpdates: DirectionBackfillGroupUpdate[];
  acRevisions: DirectionBackfillAcRevisionPlan[];
  alreadyConsistentRecordIds: string[];
  openObservationUnclassifiedIds: string[];
  alreadyConsistentAssessmentIds: string[];
  alreadySupersededAssessmentIds: string[];
  codingSourceCorrections: CodingSourceCorrectionEntry[];
  conflicts: DirectionBackfillConflict[];
  unmatched: DirectionBackfillIssue[];
  schemaErrors: DirectionBackfillIssue[];
  newerInLiveDbUntouched: {
    recordIds: string[];
    assessmentIds: string[];
  };
  expectedCounts: {
    recordsTotalAfter: number;
    recordsInserted: 0;
    recordsDeleted: 0;
    recordsUpdated: number;
    groupSummariesUpdated: number;
    acTotalAfter: number;
    acAppendedRevisions: number;
    acDeleted: 0;
  };
  acVersionGovernanceBefore: AcVersionGovernanceSummary;
  acVersionGovernanceProjectedAfter: AcVersionGovernanceSummary;
  hasBlockingIssues: boolean;
};

export type DirectionBackfillVerificationReport = {
  passed: boolean;
  checks: Array<{
    name: string;
    passed: boolean;
    detail: string;
  }>;
  metrics: {
    recordsTotalBefore: number;
    recordsTotalAfter: number;
    questionedCount: number;
    questionedClassifiedCount: number;
    questionedCoveragePct: number;
    openObservationCount: number;
    openObservationUnclassifiedCount: number;
    acHistoryBefore: number;
    acHistoryAfter: number;
    acAppendedCount: number;
    acDeletedCount: number;
    acOriginalV1MutatedCount: number;
    acNewV2FingerprintMismatchCount: number;
    acNewV2BrokenSupersedesCount: number;
    effectiveLatestAcClassifiedCount: number;
    effectiveLatestAcTotalCount: number;
    effectiveLatestAcCoveragePct: number;
    recordNonDirectionMutationCount: number;
  };
  versionGovernanceAfter: AcVersionGovernanceSummary;
};

function normalizeDirection(raw: unknown): TarotResearchDirectionCode | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toUpperCase();
  return DIRECTION_CODE_SET.has(cleaned) ? (cleaned as TarotResearchDirectionCode) : null;
}

function validateDirectionTuple(
  primaryRaw: unknown,
  secondaryRaw: unknown,
  codingSourceRaw: unknown,
): {
  valid: boolean;
  error?: string;
  primary: TarotResearchDirectionCode | null;
  secondary: TarotResearchDirectionCode[];
  codingSource: TarotResearchDirectionCodingSource | null;
} {
  if (primaryRaw !== null && primaryRaw !== undefined && typeof primaryRaw !== "string") {
    return { valid: false, error: "primaryResearchDirection 型別錯誤", primary: null, secondary: [], codingSource: null };
  }
  const primaryStr = typeof primaryRaw === "string" ? primaryRaw.trim().toUpperCase() : "";
  const primary = primaryStr ? normalizeDirection(primaryStr) : null;
  if (primaryStr && !primary) {
    return { valid: false, error: `無效的 primaryResearchDirection：${primaryStr}`, primary: null, secondary: [], codingSource: null };
  }

  if (secondaryRaw !== undefined && secondaryRaw !== null && !Array.isArray(secondaryRaw)) {
    return { valid: false, error: "secondaryResearchDirections 必須為陣列", primary: null, secondary: [], codingSource: null };
  }
  const secArr = Array.isArray(secondaryRaw) ? secondaryRaw : [];
  const secondarySet = new Set<TarotResearchDirectionCode>();
  for (const item of secArr) {
    if (typeof item !== "string") {
      return { valid: false, error: "secondaryResearchDirections 含非字串項目", primary: null, secondary: [], codingSource: null };
    }
    const code = normalizeDirection(item);
    if (!code) {
      return { valid: false, error: `無效的 secondaryResearchDirections 代碼：${item}`, primary: null, secondary: [], codingSource: null };
    }
    if (primary && code === primary) {
      return { valid: false, error: `secondaryResearchDirections 重複包含主面向 ${primary}`, primary: null, secondary: [], codingSource: null };
    }
    secondarySet.add(code);
  }
  const secondary = [...secondarySet].sort();

  const srcStr = typeof codingSourceRaw === "string" ? codingSourceRaw.trim().toUpperCase() : "";
  let codingSource: TarotResearchDirectionCodingSource | null = null;
  if (srcStr) {
    if (srcStr !== "PRE_REGISTERED" && srcStr !== "POST_HOC") {
      return { valid: false, error: `無效的 researchDirectionCodingSource：${srcStr}`, primary: null, secondary: [], codingSource: null };
    }
    codingSource = srcStr;
  }

  return { valid: true, primary, secondary, codingSource };
}

function sameDirectionValues(
  aPrimary: string | null | undefined,
  aSecondary: ReadonlyArray<string> | undefined,
  bPrimary: string | null | undefined,
  bSecondary: ReadonlyArray<string> | undefined,
): boolean {
  const aSec = [...(aSecondary ?? [])].sort();
  const bSec = [...(bSecondary ?? [])].sort();
  return (aPrimary ?? null) === (bPrimary ?? null)
    && aSec.length === bSec.length
    && aSec.every((v, idx) => v === bSec[idx]);
}

export function buildDeterministicBackfillAssessmentId(
  previousAssessmentId: string,
  newContentFingerprint: string,
): string {
  const cleanPrev = previousAssessmentId.replace(/^aca_/, "").replace(/[^a-zA-Z0-9_-]/g, "");
  const fpTail = newContentFingerprint.replace(/^acf_/, "").slice(0, 8);
  return `aca_dirbf_${cleanPrev}_${fpTail}`;
}

export function parseDirectionBackfillSource(rawText: string): {
  ok: true;
  payload: DirectionBackfillSourcePayload;
} | {
  ok: false;
  error: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (reason) {
    return {
      ok: false,
      error: `JSON 解析失敗：${reason instanceof Error ? reason.message : "格式錯誤"}`,
    };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "補登檔案必須是完整研究資料 JSON 物件（包含 records 與 answerCoverageAssessments）。" };
  }
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.records) || !Array.isArray(obj.answerCoverageAssessments)) {
    return { ok: false, error: "補登檔案缺少必要的 records 或 answerCoverageAssessments 陣列。" };
  }
  return {
    ok: true,
    payload: {
      exportedAt: typeof obj.exportedAt === "string" ? obj.exportedAt : undefined,
      records: obj.records as DirectionBackfillSourceRecord[],
      answerCoverageAssessments: obj.answerCoverageAssessments as DirectionBackfillSourceAssessment[],
    },
  };
}

/**
 * 依據已核定治理規則產生研究面向補登 Dry Run 計畫：
 * - 選項 2：AC 層維持嚴格 Append-Only，僅針對原分類為空之評估追加 v2 修訂版（重新計算 contentFingerprint、保留原始 v1 與識別碼）。
 * - 選項 A：所有由空白補登之原始紀錄與 AC 修訂版一律強制標記 POST_HOC；既有合法 PRE_REGISTERED 維持不動。
 * - 不得覆寫既有非空白分類、不得寫入無題觀測、不得刪除或合併重複初始 AC 紀錄。
 */
export function planDirectionBackfill(params: {
  source: DirectionBackfillSourcePayload;
  liveRecords: ReadonlyArray<ParsedTarotRecord>;
  liveGroups?: ReadonlyArray<TarotRecordGroupSummary>;
  liveAssessments: ReadonlyArray<AnswerCoverageAssessment>;
}): DirectionBackfillPlan {
  const { source, liveRecords, liveGroups = [], liveAssessments } = params;

  const liveRecordById = new Map(liveRecords.map((rec) => [rec.id, rec]));
  const liveGroupById = new Map(liveGroups.map((grp) => [grp.groupId, grp]));
  const liveAcById = new Map(liveAssessments.map((ac) => [ac.assessmentId, ac]));

  const acChainsByEvalSlot = new Map<string, AnswerCoverageAssessment[]>();
  const supersededByMap = new Map<string, AnswerCoverageAssessment[]>();
  for (const ac of liveAssessments) {
    const key = makeAnswerCoverageEvaluatorSlotKey(ac.recordId, ac.archiveSetId, ac.evaluator);
    const list = acChainsByEvalSlot.get(key);
    if (list) list.push(ac);
    else acChainsByEvalSlot.set(key, [ac]);

    if (ac.supersedesAssessmentId) {
      const children = supersededByMap.get(ac.supersedesAssessmentId);
      if (children) children.push(ac);
      else supersededByMap.set(ac.supersedesAssessmentId, [ac]);
    }
  }

  const recordUpdates: DirectionBackfillRecordUpdate[] = [];
  const alreadyConsistentRecordIds: string[] = [];
  const openObservationUnclassifiedIds: string[] = [];
  const alreadyConsistentAssessmentIds: string[] = [];
  const alreadySupersededAssessmentIds: string[] = [];
  const codingSourceCorrections: CodingSourceCorrectionEntry[] = [];
  const conflicts: DirectionBackfillConflict[] = [];
  const unmatched: DirectionBackfillIssue[] = [];
  const schemaErrors: DirectionBackfillIssue[] = [];

  const seenSourceRecIds = new Set<string>();
  const targetDirByGroupId = new Map<
    string,
    { primary: TarotResearchDirectionCode; secondary: TarotResearchDirectionCode[] }
  >();

  for (const srcRec of source.records) {
    const id = typeof srcRec.id === "string" ? srcRec.id.trim() : "";
    if (!id) {
      schemaErrors.push({ layer: "record", id: "(missing)", message: "來源紀錄缺少 id。" });
      continue;
    }
    if (seenSourceRecIds.has(id)) {
      schemaErrors.push({ layer: "record", id, groupId: srcRec.groupId, message: "來源檔含重複 recordId。" });
      continue;
    }
    seenSourceRecIds.add(id);

    const liveRec = liveRecordById.get(id);
    if (!liveRec) {
      unmatched.push({ layer: "record", id, groupId: srcRec.groupId, message: "現行資料庫找不到對應原始紀錄 id。" });
      continue;
    }

    const parsedDir = validateDirectionTuple(
      srcRec.primaryResearchDirection,
      srcRec.secondaryResearchDirections,
      srcRec.researchDirectionCodingSource,
    );
    if (!parsedDir.valid) {
      schemaErrors.push({ layer: "record", id, groupId: liveRec.groupId, message: parsedDir.error ?? "欄位格式無效。" });
      continue;
    }

    if (liveRec.recordType === "open_observation") {
      if (parsedDir.primary || parsedDir.secondary.length > 0 || parsedDir.codingSource) {
        schemaErrors.push({
          layer: "record",
          id,
          groupId: liveRec.groupId,
          message: "無題觀測不得填入研究面向分類。",
        });
        continue;
      }
      if (liveRec.primaryResearchDirection || (liveRec.secondaryResearchDirections?.length ?? 0) > 0) {
        conflicts.push({
          layer: "record",
          id,
          groupId: liveRec.groupId,
          questionOrder: liveRec.questionOrder,
          reason: "現行無題觀測已有非空白分類，需人工檢核。",
          existing: {
            primary: liveRec.primaryResearchDirection ?? null,
            secondary: [...(liveRec.secondaryResearchDirections ?? [])],
            codingSource: liveRec.researchDirectionCodingSource ?? null,
          },
          incoming: { primary: null, secondary: [], codingSource: null },
        });
      } else {
        openObservationUnclassifiedIds.push(id);
        alreadyConsistentRecordIds.push(id);
      }
      continue;
    }

    if (!parsedDir.primary) {
      schemaErrors.push({
        layer: "record",
        id,
        groupId: liveRec.groupId,
        message: "有題觀測於補登來源檔仍缺少 primaryResearchDirection。",
      });
      continue;
    }

    const existingGroupDir = targetDirByGroupId.get(liveRec.groupId);
    if (existingGroupDir) {
      if (!sameDirectionValues(existingGroupDir.primary, existingGroupDir.secondary, parsedDir.primary, parsedDir.secondary)) {
        schemaErrors.push({
          layer: "record",
          id,
          groupId: liveRec.groupId,
          message: `同題組 ${liveRec.groupId} 補登檔內部研究面向不一致。`,
        });
        continue;
      }
    } else {
      targetDirByGroupId.set(liveRec.groupId, {
        primary: parsedDir.primary,
        secondary: parsedDir.secondary,
      });
    }

    const hasExistingRecDir =
      Boolean(liveRec.primaryResearchDirection)
      || (liveRec.secondaryResearchDirections?.length ?? 0) > 0
      || Boolean(liveRec.researchDirectionCodingSource);

    if (hasExistingRecDir) {
      if (sameDirectionValues(liveRec.primaryResearchDirection, liveRec.secondaryResearchDirections, parsedDir.primary, parsedDir.secondary)) {
        // 既有合法分類與補登檔面向一致，完整保留既有分類與來源不覆寫
        alreadyConsistentRecordIds.push(id);
      } else {
        conflicts.push({
          layer: "record",
          id,
          groupId: liveRec.groupId,
          questionOrder: liveRec.questionOrder,
          reason: "現行原始觀測已有非空白研究面向且與補登檔不一致，依規範禁止覆寫。",
          existing: {
            primary: liveRec.primaryResearchDirection ?? null,
            secondary: [...(liveRec.secondaryResearchDirections ?? [])],
            codingSource: liveRec.researchDirectionCodingSource ?? null,
          },
          incoming: {
            primary: parsedDir.primary,
            secondary: parsedDir.secondary,
            codingSource: "POST_HOC",
          },
        });
      }
      continue;
    }

    const correctedFromPre = parsedDir.codingSource === "PRE_REGISTERED";
    if (correctedFromPre) {
      codingSourceCorrections.push({
        layer: "record",
        id,
        groupId: liveRec.groupId,
        questionOrder: liveRec.questionOrder,
        sourceFileValue: "PRE_REGISTERED",
        enforcedValue: "POST_HOC",
      });
    }

    recordUpdates.push({
      recordId: id,
      groupId: liveRec.groupId,
      questionOrder: liveRec.questionOrder,
      primaryResearchDirection: parsedDir.primary,
      secondaryResearchDirections: parsedDir.secondary,
      researchDirectionCodingSource: "POST_HOC",
      sourceFileCodingSource: parsedDir.codingSource,
      correctedCodingSourceFromPreRegistered: correctedFromPre,
    });
  }

  // Group-level plan (combining records to update + group summaries missing directions)
  const recordIdsByGroup = new Map<string, string[]>();
  for (const upd of recordUpdates) {
    const list = recordIdsByGroup.get(upd.groupId);
    if (list) list.push(upd.recordId);
    else recordIdsByGroup.set(upd.groupId, [upd.recordId]);
  }

  const groupUpdates: DirectionBackfillGroupUpdate[] = [];
  for (const [groupId, dir] of [...targetDirByGroupId.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const liveGroup = liveGroupById.get(groupId);
    const hasExistingGroupDir = liveGroup
      ? (
        Boolean(liveGroup.primaryResearchDirection)
        || (liveGroup.secondaryResearchDirections?.length ?? 0) > 0
        || Boolean(liveGroup.researchDirectionCodingSource)
      )
      : false;
    const needsGroupSummaryUpdate = liveGroups.length > 0 ? !hasExistingGroupDir : true;
    const recIds = (recordIdsByGroup.get(groupId) ?? []).sort();
    if (recIds.length > 0 || (liveGroup && needsGroupSummaryUpdate)) {
      groupUpdates.push({
        groupId,
        recordIds: recIds,
        needsGroupSummaryUpdate: Boolean(liveGroup ? needsGroupSummaryUpdate : recIds.length > 0),
        primaryResearchDirection: dir.primary,
        secondaryResearchDirections: dir.secondary,
        researchDirectionCodingSource: "POST_HOC",
      });
    }
  }

  // AC Append-Only revision plan (Option 2 + Option A)
  const acRevisions: DirectionBackfillAcRevisionPlan[] = [];
  const seenSourceAcIds = new Set<string>();
  const projectedAddedAssessments: AnswerCoverageAssessment[] = [];

  for (const srcAc of source.answerCoverageAssessments) {
    const assessmentId = typeof srcAc.assessmentId === "string" ? srcAc.assessmentId.trim() : "";
    if (!assessmentId) {
      schemaErrors.push({ layer: "ac", id: "(missing)", message: "來源 AC 紀錄缺少 assessmentId。" });
      continue;
    }
    if (seenSourceAcIds.has(assessmentId)) {
      schemaErrors.push({ layer: "ac", id: assessmentId, groupId: srcAc.groupId, message: "來源檔含重複 assessmentId。" });
      continue;
    }
    seenSourceAcIds.add(assessmentId);

    const liveAc = liveAcById.get(assessmentId);
    if (!liveAc) {
      unmatched.push({ layer: "ac", id: assessmentId, groupId: srcAc.groupId, message: "現行 AC 儲存找不到對應 assessmentId。" });
      continue;
    }

    const parsedDir = validateDirectionTuple(
      srcAc.primaryResearchDirection,
      srcAc.secondaryResearchDirections,
      srcAc.researchDirectionCodingSource,
    );
    if (!parsedDir.valid || !parsedDir.primary) {
      schemaErrors.push({
        layer: "ac",
        id: assessmentId,
        groupId: liveAc.groupId,
        message: parsedDir.error ?? "補登檔 AC 紀錄缺少有效 primaryResearchDirection。",
      });
      continue;
    }

    const hasExistingAcDir =
      Boolean(liveAc.primaryResearchDirection)
      || (liveAc.secondaryResearchDirections?.length ?? 0) > 0;

    if (hasExistingAcDir) {
      if (sameDirectionValues(liveAc.primaryResearchDirection, liveAc.secondaryResearchDirections, parsedDir.primary, parsedDir.secondary)) {
        // 既有合法分類（含原本已存在的 13 筆合法 PRE_REGISTERED）完整保留不動
        alreadyConsistentAssessmentIds.push(assessmentId);
      } else {
        conflicts.push({
          layer: "ac",
          id: assessmentId,
          groupId: liveAc.groupId,
          questionOrder: liveAc.questionOrder,
          reason: "現行 AC 評估已有非空白研究面向且與補登檔不一致，依規範禁止覆寫。",
          existing: {
            primary: liveAc.primaryResearchDirection ?? null,
            secondary: [...(liveAc.secondaryResearchDirections ?? [])],
            codingSource: liveAc.researchDirectionCodingSource ?? null,
          },
          incoming: {
            primary: parsedDir.primary,
            secondary: parsedDir.secondary,
            codingSource: "POST_HOC",
          },
        });
      }
      continue;
    }

    // Check if this v1 assessment was already superseded by an existing revision (repeat-run / anti-branching guard)
    const existingChildren = supersededByMap.get(assessmentId) ?? [];
    if (existingChildren.length > 0) {
      const matchingChild = existingChildren.find((child) =>
        sameDirectionValues(child.primaryResearchDirection, child.secondaryResearchDirections, parsedDir.primary, parsedDir.secondary),
      );
      if (matchingChild) {
        alreadySupersededAssessmentIds.push(assessmentId);
      } else {
        conflicts.push({
          layer: "ac",
          id: assessmentId,
          groupId: liveAc.groupId,
          questionOrder: liveAc.questionOrder,
          reason: `該 AC 紀錄已由既有修訂版（${existingChildren[0].assessmentId}）取代，但分類與補登檔不同。`,
          existing: {
            primary: existingChildren[0].primaryResearchDirection ?? null,
            secondary: [...(existingChildren[0].secondaryResearchDirections ?? [])],
            codingSource: existingChildren[0].researchDirectionCodingSource ?? null,
          },
          incoming: {
            primary: parsedDir.primary,
            secondary: parsedDir.secondary,
            codingSource: "POST_HOC",
          },
        });
      }
      continue;
    }

    const evalSlotKey = makeAnswerCoverageEvaluatorSlotKey(liveAc.recordId, liveAc.archiveSetId, liveAc.evaluator);
    const chain = acChainsByEvalSlot.get(evalSlotKey) ?? [liveAc];
    const initialDocsInSlot = chain.filter(
      (item) => item.isInitialAssessment || (item.revisionNumber === 1 && !item.supersedesAssessmentId),
    );
    const maxRevInSlot = chain.reduce((m, item) => Math.max(m, item.revisionNumber), 1);

    const normalizedSecondary = normalizeSecondaryDirections(parsedDir.primary, parsedDir.secondary);
    const normalizedReasons = normalizeReasonCodes(liveAc.limitationReasonCodes);
    const newFp = buildAnswerCoverageContentFingerprint({
      recordId: liveAc.recordId,
      archiveSetId: liveAc.archiveSetId ?? null,
      evaluator: liveAc.evaluator,
      functionalRole: liveAc.functionalRole,
      postHocFunctionalRole: liveAc.postHocFunctionalRole ?? null,
      primaryResearchDirection: parsedDir.primary,
      secondaryResearchDirections: normalizedSecondary,
      researchDirectionCodingSource: "POST_HOC",
      coverageCode: liveAc.coverageCode,
      answeredContent: liveAc.answeredContent,
      unansweredContent: liveAc.unansweredContent,
      limitationReasonCodes: normalizedReasons,
      rationale: liveAc.rationale,
      verificationContent: liveAc.verificationContent,
      handlingRecommendation: liveAc.handlingRecommendation,
      reviewStatus: "REVISED",
      originalRegistrationQualification: liveAc.originalRegistrationQualification,
      assessmentStage: liveAc.assessmentStage,
      ruleVersion: liveAc.ruleVersion || AC_RULE_VERSION,
    });

    const deterministicId = buildDeterministicBackfillAssessmentId(liveAc.assessmentId, newFp);
    const alreadyExistsByIdOrFp =
      liveAcById.has(deterministicId)
      || chain.some((item) => item.contentFingerprint === newFp);
    if (alreadyExistsByIdOrFp) {
      alreadySupersededAssessmentIds.push(assessmentId);
      continue;
    }

    const correctedFromPre = parsedDir.codingSource === "PRE_REGISTERED";
    if (correctedFromPre) {
      codingSourceCorrections.push({
        layer: "ac",
        id: liveAc.assessmentId,
        groupId: liveAc.groupId,
        questionOrder: liveAc.questionOrder,
        sourceFileValue: "PRE_REGISTERED",
        enforcedValue: "POST_HOC",
      });
    }

    const draft: AnswerCoverageDraftInput = {
      assessmentId: deterministicId,
      observationId: liveAc.observationId,
      recordId: liveAc.recordId,
      groupId: liveAc.groupId,
      questionOrder: liveAc.questionOrder,
      archiveSetId: liveAc.archiveSetId ?? null,
      drawFormulaSnapshot: liveAc.drawFormulaSnapshot,
      functionalRole: liveAc.functionalRole,
      postHocFunctionalRole: liveAc.postHocFunctionalRole ?? null,
      primaryResearchDirection: parsedDir.primary,
      secondaryResearchDirections: normalizedSecondary,
      researchDirectionCodingSource: "POST_HOC",
      coverageCode: liveAc.coverageCode,
      answeredContent: liveAc.answeredContent,
      unansweredContent: liveAc.unansweredContent,
      limitationReasonCodes: normalizedReasons,
      rationale: liveAc.rationale,
      verificationContent: liveAc.verificationContent,
      handlingRecommendation: liveAc.handlingRecommendation,
      reviewStatus: "REVISED",
      originalRegistrationQualification: liveAc.originalRegistrationQualification,
      assessmentStage: liveAc.assessmentStage,
      evaluator: liveAc.evaluator,
      evaluatorModelLabel: liveAc.evaluatorModelLabel,
      ruleVersion: liveAc.ruleVersion || AC_RULE_VERSION,
      supersedesAssessmentId: liveAc.assessmentId,
      revisionNote: DIRECTION_BACKFILL_REVISION_NOTE,
      assessedAt: liveAc.assessedAt,
    };

    const nextRevisionNumber = maxRevInSlot + 1;
    acRevisions.push({
      targetPreviousAssessmentId: liveAc.assessmentId,
      newAssessmentId: deterministicId,
      recordId: liveAc.recordId,
      groupId: liveAc.groupId,
      questionOrder: liveAc.questionOrder,
      archiveSetId: liveAc.archiveSetId ?? null,
      evaluator: liveAc.evaluator,
      nextRevisionNumber,
      newContentFingerprint: newFp,
      sourceFileCodingSource: parsedDir.codingSource,
      correctedCodingSourceFromPreRegistered: correctedFromPre,
      inDuplicateInitialSlot: initialDocsInSlot.length > 1,
      draft,
    });

    projectedAddedAssessments.push({
      ...liveAc,
      assessmentId: deterministicId,
      primaryResearchDirection: parsedDir.primary,
      secondaryResearchDirections: normalizedSecondary,
      researchDirectionCodingSource: "POST_HOC",
      reviewStatus: "REVISED",
      revisionNumber: nextRevisionNumber,
      isInitialAssessment: false,
      supersedesAssessmentId: liveAc.assessmentId,
      revisionNote: DIRECTION_BACKFILL_REVISION_NOTE,
      contentFingerprint: newFp,
      createdAt: "9999-12-31T23:59:59.999Z",
    });
  }

  const newerRecordIds = liveRecords
    .filter((rec) => !seenSourceRecIds.has(rec.id))
    .map((rec) => rec.id);
  const newerAssessmentIds = liveAssessments
    .filter((ac) => !seenSourceAcIds.has(ac.assessmentId))
    .map((ac) => ac.assessmentId);

  const targetSlots = liveRecords
    .filter((rec) => rec.recordType !== "open_observation")
    .map((rec) => ({ recordId: rec.id, archiveSetId: rec.archiveSetId ?? null }));

  const acVersionGovernanceBefore = analyzeAcVersionGovernance(liveAssessments, targetSlots);
  const acVersionGovernanceProjectedAfter = analyzeAcVersionGovernance(
    [...liveAssessments, ...projectedAddedAssessments],
    targetSlots,
  );

  const sourceQuestioned = source.records.filter((r) => r.recordType !== "open_observation").length;
  const liveQuestioned = liveRecords.filter((r) => r.recordType !== "open_observation").length;

  return {
    sourceExportedAt: source.exportedAt ?? null,
    sourceCounts: {
      records: source.records.length,
      questionedRecords: sourceQuestioned,
      openObservationRecords: source.records.length - sourceQuestioned,
      assessments: source.answerCoverageAssessments.length,
    },
    liveCounts: {
      records: liveRecords.length,
      questionedRecords: liveQuestioned,
      openObservationRecords: liveRecords.length - liveQuestioned,
      groups: liveGroups.length,
      assessments: liveAssessments.length,
    },
    recordUpdates,
    groupUpdates,
    acRevisions,
    alreadyConsistentRecordIds,
    openObservationUnclassifiedIds,
    alreadyConsistentAssessmentIds,
    alreadySupersededAssessmentIds,
    codingSourceCorrections,
    conflicts,
    unmatched,
    schemaErrors,
    newerInLiveDbUntouched: {
      recordIds: newerRecordIds,
      assessmentIds: newerAssessmentIds,
    },
    expectedCounts: {
      recordsTotalAfter: liveRecords.length,
      recordsInserted: 0,
      recordsDeleted: 0,
      recordsUpdated: recordUpdates.length,
      groupSummariesUpdated: groupUpdates.filter((g) => g.needsGroupSummaryUpdate).length,
      acTotalAfter: liveAssessments.length + acRevisions.length,
      acAppendedRevisions: acRevisions.length,
      acDeleted: 0,
    },
    acVersionGovernanceBefore,
    acVersionGovernanceProjectedAfter,
    hasBlockingIssues: conflicts.length > 0 || unmatched.length > 0 || schemaErrors.length > 0,
  };
}

/**
 * Step 4 回存後差異驗證：
 * 核對原始觀測與 AC 歷史文件數量、欄位完整率、非授權欄位零變更、
 * AC contentFingerprint 正確性、supersedesAssessmentId 版本鏈完整度與有效版本完整率。
 */
export function verifyDirectionBackfillOutcome(params: {
  beforeRecords: ReadonlyArray<ParsedTarotRecord>;
  afterRecords: ReadonlyArray<ParsedTarotRecord>;
  beforeAssessments: ReadonlyArray<AnswerCoverageAssessment>;
  afterAssessments: ReadonlyArray<AnswerCoverageAssessment>;
  plan: DirectionBackfillPlan;
}): DirectionBackfillVerificationReport {
  const { beforeRecords, afterRecords, beforeAssessments, afterAssessments, plan } = params;

  const beforeRecMap = new Map(beforeRecords.map((r) => [r.id, r]));
  const afterRecMap = new Map(afterRecords.map((r) => [r.id, r]));
  const beforeAcMap = new Map(beforeAssessments.map((a) => [a.assessmentId, a]));
  const afterAcMap = new Map(afterAssessments.map((a) => [a.assessmentId, a]));

  const ALLOWED_REC_MUTATION_KEYS = new Set([
    "primaryResearchDirection",
    "secondaryResearchDirections",
    "researchDirectionCodingSource",
    "updatedAt",
  ]);

  let recordNonDirectionMutationCount = 0;
  for (const [id, prev] of beforeRecMap.entries()) {
    const next = afterRecMap.get(id);
    if (!next) {
      recordNonDirectionMutationCount += 1;
      continue;
    }
    const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
    for (const key of keys) {
      if (ALLOWED_REC_MUTATION_KEYS.has(key)) continue;
      const aVal = JSON.stringify((prev as Record<string, unknown>)[key] ?? null);
      const bVal = JSON.stringify((next as Record<string, unknown>)[key] ?? null);
      if (aVal !== bVal) {
        recordNonDirectionMutationCount += 1;
        break;
      }
    }
  }

  let acOriginalV1MutatedCount = 0;
  let acDeletedCount = 0;
  for (const [aid, prev] of beforeAcMap.entries()) {
    const next = afterAcMap.get(aid);
    if (!next) {
      acDeletedCount += 1;
      continue;
    }
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      acOriginalV1MutatedCount += 1;
    }
  }

  const newAssessments = afterAssessments.filter((a) => !beforeAcMap.has(a.assessmentId));
  let acNewV2FingerprintMismatchCount = 0;
  let acNewV2BrokenSupersedesCount = 0;
  for (const item of newAssessments) {
    const expectedFp = buildAnswerCoverageContentFingerprint({
      recordId: item.recordId,
      archiveSetId: item.archiveSetId ?? null,
      evaluator: item.evaluator,
      functionalRole: item.functionalRole,
      postHocFunctionalRole: item.postHocFunctionalRole ?? null,
      primaryResearchDirection: item.primaryResearchDirection ?? null,
      secondaryResearchDirections: item.secondaryResearchDirections ?? [],
      researchDirectionCodingSource: item.researchDirectionCodingSource ?? null,
      coverageCode: item.coverageCode,
      answeredContent: item.answeredContent,
      unansweredContent: item.unansweredContent,
      limitationReasonCodes: item.limitationReasonCodes,
      rationale: item.rationale,
      verificationContent: item.verificationContent,
      handlingRecommendation: item.handlingRecommendation,
      reviewStatus: item.reviewStatus,
      originalRegistrationQualification: item.originalRegistrationQualification,
      assessmentStage: item.assessmentStage,
      ruleVersion: item.ruleVersion || AC_RULE_VERSION,
    });
    if (item.contentFingerprint !== expectedFp) {
      acNewV2FingerprintMismatchCount += 1;
    }
    const prev = item.supersedesAssessmentId ? beforeAcMap.get(item.supersedesAssessmentId) : undefined;
    if (
      !prev
      || item.isInitialAssessment
      || item.revisionNumber < 2
      || item.researchDirectionCodingSource !== "POST_HOC"
      || item.coverageCode !== prev.coverageCode
      || item.evaluator !== prev.evaluator
      || item.rationale !== prev.rationale
      || JSON.stringify([...item.limitationReasonCodes].sort()) !== JSON.stringify([...prev.limitationReasonCodes].sort())
    ) {
      acNewV2BrokenSupersedesCount += 1;
    }
  }

  const questionedAfter = afterRecords.filter((r) => r.recordType !== "open_observation");
  const openAfter = afterRecords.filter((r) => r.recordType === "open_observation");
  const questionedClassifiedCount = questionedAfter.filter((r) => Boolean(r.primaryResearchDirection)).length;
  const openObservationUnclassifiedCount = openAfter.filter(
    (r) => !r.primaryResearchDirection && (r.secondaryResearchDirections?.length ?? 0) === 0 && !r.researchDirectionCodingSource,
  ).length;

  const latestEffectiveAc = selectAssessmentsByVersionMode(afterAssessments, "latest");
  const effectiveLatestAcClassifiedCount = latestEffectiveAc.filter((a) => Boolean(a.primaryResearchDirection)).length;
  const targetSlots = questionedAfter.map((r) => ({ recordId: r.id, archiveSetId: r.archiveSetId ?? null }));
  const versionGovernanceAfter = analyzeAcVersionGovernance(afterAssessments, targetSlots);

  // Exclude untouched newer-in-live records from strict 100% check if any exist
  const newerRecSet = new Set(plan.newerInLiveDbUntouched.recordIds);
  const scopedQuestionedAfter = questionedAfter.filter((r) => !newerRecSet.has(r.id));
  const scopedQuestionedClassified = scopedQuestionedAfter.filter((r) => Boolean(r.primaryResearchDirection)).length;
  const scopedAcSlotKeys = new Set(
    scopedQuestionedAfter.map((r) => makeAnswerCoverageSlotKey(r.id, r.archiveSetId ?? null)),
  );
  const scopedLatestAc = latestEffectiveAc.filter((a) =>
    scopedAcSlotKeys.has(makeAnswerCoverageSlotKey(a.recordId, a.archiveSetId ?? null)),
  );
  const scopedLatestAcClassified = scopedLatestAc.filter((a) => Boolean(a.primaryResearchDirection)).length;

  const checks: DirectionBackfillVerificationReport["checks"] = [
    {
      name: "原始觀測總數不變（新增 0 / 刪除 0）",
      passed: beforeRecords.length === afterRecords.length && beforeRecMap.size === afterRecMap.size,
      detail: `回存前 ${beforeRecords.length} 筆 → 回存後 ${afterRecords.length} 筆`,
    },
    {
      name: "有題觀測研究面向完整率（目標範圍）",
      passed: scopedQuestionedAfter.length > 0 && scopedQuestionedClassified === scopedQuestionedAfter.length,
      detail: `${scopedQuestionedClassified} / ${scopedQuestionedAfter.length}（${scopedQuestionedAfter.length ? ((scopedQuestionedClassified / scopedQuestionedAfter.length) * 100).toFixed(1) : "0.0"}%）`,
    },
    {
      name: "無題觀測維持未分類",
      passed: openObservationUnclassifiedCount === openAfter.length,
      detail: `${openObservationUnclassifiedCount} / ${openAfter.length} 維持未分類`,
    },
    {
      name: "原始牌卡非授權欄位零變更",
      passed: recordNonDirectionMutationCount === 0,
      detail: `異常筆數：${recordNonDirectionMutationCount}`,
    },
    {
      name: "AC 歷史文件 Append-Only（原始 v1 零刪除、零覆寫）",
      passed: acDeletedCount === 0 && acOriginalV1MutatedCount === 0 && afterAssessments.length === beforeAssessments.length + plan.acRevisions.length,
      detail: `回存前 ${beforeAssessments.length} → 回存後 ${afterAssessments.length}（追加 ${newAssessments.length}，刪除 ${acDeletedCount}，原 v1 變動 ${acOriginalV1MutatedCount}）`,
    },
    {
      name: "新增 AC 修訂版 contentFingerprint 與版本鏈完整",
      passed: acNewV2FingerprintMismatchCount === 0 && acNewV2BrokenSupersedesCount === 0,
      detail: `指紋不符：${acNewV2FingerprintMismatchCount}；版本關聯／內容異常：${acNewV2BrokenSupersedesCount}`,
    },
    {
      name: "有效 AC 評估（latest）研究面向完整率（目標範圍）",
      passed: scopedLatestAc.length > 0 && scopedLatestAcClassified === scopedLatestAc.length,
      detail: `${scopedLatestAcClassified} / ${scopedLatestAc.length}（${scopedLatestAc.length ? ((scopedLatestAcClassified / scopedLatestAc.length) * 100).toFixed(1) : "0.0"}%）`,
    },
  ];

  return {
    passed: checks.every((c) => c.passed),
    checks,
    metrics: {
      recordsTotalBefore: beforeRecords.length,
      recordsTotalAfter: afterRecords.length,
      questionedCount: questionedAfter.length,
      questionedClassifiedCount,
      questionedCoveragePct: questionedAfter.length ? Math.round((questionedClassifiedCount / questionedAfter.length) * 1000) / 10 : 0,
      openObservationCount: openAfter.length,
      openObservationUnclassifiedCount,
      acHistoryBefore: beforeAssessments.length,
      acHistoryAfter: afterAssessments.length,
      acAppendedCount: newAssessments.length,
      acDeletedCount,
      acOriginalV1MutatedCount,
      acNewV2FingerprintMismatchCount,
      acNewV2BrokenSupersedesCount,
      effectiveLatestAcClassifiedCount,
      effectiveLatestAcTotalCount: latestEffectiveAc.length,
      effectiveLatestAcCoveragePct: latestEffectiveAc.length
        ? Math.round((effectiveLatestAcClassifiedCount / latestEffectiveAc.length) * 1000) / 10
        : 0,
      recordNonDirectionMutationCount,
    },
    versionGovernanceAfter,
  };
}
