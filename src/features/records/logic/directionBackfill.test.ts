import fs from "node:fs";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ParsedTarotRecord, TarotRecordGroupSummary } from "../types/tarotRecord";
import type { AnswerCoverageAssessment } from "../../answerCoverage/types/answerCoverage";
import {
  appendAnswerCoverageAssessment,
  listAnswerCoverageAssessments,
  replaceLocalAnswerCoverageFromCloudMerge,
  resetLocalAnswerCoverageForTests,
} from "../../answerCoverage/storage/answerCoverageStorage";
import {
  analyzeAcVersionGovernance,
  compareDualAiInitialAssessments,
  selectAssessmentsByVersionMode,
} from "../../answerCoverage/logic/answerCoverageMetrics";
import {
  buildAcDashboardReport,
  DEFAULT_AC_DASHBOARD_FILTERS,
} from "../../answerCoverage/logic/answerCoverageDashboard";
import { calculateTarotRecordStatistics } from "./tarotRecordStatistics";
import { calculateTarotCardCentrality } from "./tarotRecordCentrality";
import { calculateTarotCardClusters } from "./tarotRecordClustering";
import { calculateTarotCooccurrenceMatrix } from "./tarotRecordCooccurrence";
import {
  parseDirectionBackfillSource,
  planDirectionBackfill,
  verifyDirectionBackfillOutcome,
} from "./directionBackfill";

const ROOT_DIR = path.resolve(__dirname, "../../../..");
const RULES_PATH = path.join(ROOT_DIR, "firestore.rules");
const LIVE_SNAPSHOT_PATH = path.join(ROOT_DIR, "系統建置", "tarot-research-20261210.json");
const COMPLETED_SOURCE_PATH = path.join(ROOT_DIR, "系統建置", "tarot-research-20261210-directions-completed.json");

const ALLOWED_UID = "JGvYos4FHLgTD7YQxT4dn4WVryd2";
const VALID_DIRS = new Set([
  "D01", "D02", "D03", "D04", "D05", "D06",
  "D07", "D08", "D09", "D10", "D11", "D12",
]);

/** 模擬 firestore.rules 中受控補登分支的精確規則判定（供單元測試驗證安全邊界） */
function evaluateControlledBackfillRule(params: {
  uid: string | null;
  collection: "tarotRecords" | "tarotRecordGroups" | "answerCoverageAssessments";
  operation: "update" | "delete";
  before: Record<string, unknown>;
  after?: Record<string, unknown>;
}): boolean {
  if (params.uid !== ALLOWED_UID) return false;
  if (params.collection === "answerCoverageAssessments") {
    // allow update, delete: if false;
    return false;
  }
  if (params.operation === "delete") return false;
  const after = params.after ?? {};
  if (params.before.recordType === "open_observation") return false;
  if (params.before.primaryResearchDirection != null) return false;
  if (Array.isArray(params.before.secondaryResearchDirections) && params.before.secondaryResearchDirections.length > 0) {
    return false;
  }
  if (params.before.researchDirectionCodingSource != null) return false;

  const allowedKeys = new Set([
    "primaryResearchDirection",
    "secondaryResearchDirections",
    "researchDirectionCodingSource",
    "updatedAt",
  ]);
  const allKeys = new Set([...Object.keys(params.before), ...Object.keys(after)]);
  for (const key of allKeys) {
    if (JSON.stringify(params.before[key]) !== JSON.stringify(after[key])) {
      if (!allowedKeys.has(key)) return false;
    }
  }

  const p = after.primaryResearchDirection;
  const s = after.secondaryResearchDirections;
  const src = after.researchDirectionCodingSource;
  if (typeof p !== "string" || !VALID_DIRS.has(p)) return false;
  if (!Array.isArray(s) || !s.every((c) => typeof c === "string" && VALID_DIRS.has(c))) return false;
  if (s.includes(p)) return false;
  if (src !== "POST_HOC") return false;
  return true;
}

describe("Firestore 規則與權限保護驗證", () => {
  it("確認 firestore.rules 保留 AC Append-Only 並嚴格限制原始觀測補登白名單", () => {
    const rules = fs.readFileSync(RULES_PATH, "utf-8");

    // 1. AC 集合嚴格維持 allow update, delete: if false;
    const acBlockMatch = rules.match(/match \/users\/\{userId\}\/answerCoverageAssessments\/\{assessmentId\}\s*\{[\s\S]*?\n\s*\}/);
    expect(acBlockMatch).not.toBeNull();
    expect(acBlockMatch?.[0]).toContain("allow update, delete: if false;");

    // 2. 受控補登函式強制原本為空白、僅限 3 欄位+updatedAt、且僅接受 POST_HOC
    expect(rules).toContain("function isControlledResearchDirectionBackfill()");
    expect(rules).toContain("resource.data.primaryResearchDirection == null");
    expect(rules).toContain("request.resource.data.researchDirectionCodingSource == 'POST_HOC'");
    expect(rules).toContain("'primaryResearchDirection'");
    expect(rules).toContain("'secondaryResearchDirections'");
    expect(rules).toContain("'researchDirectionCodingSource'");
    expect(rules).toContain("!existingRecordIsOpen()");
    expect(rules).toContain("resource.data.recordType == 'questioned'");
  });

  it("權限與資料保護模擬：拒絕未授權、覆寫已有分類、無題觀測、偽造 PRE_REGISTERED、非授權欄位與 AC 原地修改", () => {
    const blankQuestioned = {
      id: "GRP-20261210-1134-01",
      groupId: "GRP-20261210-1134",
      recordType: "questioned",
      cardName: "星星",
      primaryResearchDirection: null,
      secondaryResearchDirections: [],
      researchDirectionCodingSource: null,
      updatedAt: "t0",
    };

    // 合法受控補登 -> ALLOW
    expect(evaluateControlledBackfillRule({
      uid: ALLOWED_UID,
      collection: "tarotRecords",
      operation: "update",
      before: blankQuestioned,
      after: {
        ...blankQuestioned,
        primaryResearchDirection: "D10",
        secondaryResearchDirections: ["D03", "D06"],
        researchDirectionCodingSource: "POST_HOC",
        updatedAt: "t1",
      },
    })).toBe(true);

    // 一般未授權使用者 -> DENY
    expect(evaluateControlledBackfillRule({
      uid: "other-user-uid",
      collection: "tarotRecords",
      operation: "update",
      before: blankQuestioned,
      after: {
        ...blankQuestioned,
        primaryResearchDirection: "D10",
        secondaryResearchDirections: [],
        researchDirectionCodingSource: "POST_HOC",
        updatedAt: "t1",
      },
    })).toBe(false);

    // 覆寫既有非空白分類 -> DENY
    expect(evaluateControlledBackfillRule({
      uid: ALLOWED_UID,
      collection: "tarotRecords",
      operation: "update",
      before: { ...blankQuestioned, primaryResearchDirection: "D01", researchDirectionCodingSource: "POST_HOC" },
      after: { ...blankQuestioned, primaryResearchDirection: "D10", researchDirectionCodingSource: "POST_HOC", updatedAt: "t1" },
    })).toBe(false);

    // 無題觀測補登分類 -> DENY
    expect(evaluateControlledBackfillRule({
      uid: ALLOWED_UID,
      collection: "tarotRecords",
      operation: "update",
      before: { ...blankQuestioned, recordType: "open_observation" },
      after: { ...blankQuestioned, recordType: "open_observation", primaryResearchDirection: "D10", researchDirectionCodingSource: "POST_HOC", updatedAt: "t1" },
    })).toBe(false);

    // 事後補登偽造 PRE_REGISTERED -> DENY
    expect(evaluateControlledBackfillRule({
      uid: ALLOWED_UID,
      collection: "tarotRecords",
      operation: "update",
      before: blankQuestioned,
      after: { ...blankQuestioned, primaryResearchDirection: "D10", secondaryResearchDirections: [], researchDirectionCodingSource: "PRE_REGISTERED", updatedAt: "t1" },
    })).toBe(false);

    // 同時偷改非授權欄位（例如 cardName） -> DENY
    expect(evaluateControlledBackfillRule({
      uid: ALLOWED_UID,
      collection: "tarotRecords",
      operation: "update",
      before: blankQuestioned,
      after: { ...blankQuestioned, cardName: "愚者", primaryResearchDirection: "D10", secondaryResearchDirections: [], researchDirectionCodingSource: "POST_HOC", updatedAt: "t1" },
    })).toBe(false);

    // AC 集合原地 update / delete -> 一律 DENY（維持 Append-Only）
    expect(evaluateControlledBackfillRule({
      uid: ALLOWED_UID,
      collection: "answerCoverageAssessments",
      operation: "update",
      before: { assessmentId: "aca_1", primaryResearchDirection: null },
      after: { assessmentId: "aca_1", primaryResearchDirection: "D10", researchDirectionCodingSource: "POST_HOC" },
    })).toBe(false);
    expect(evaluateControlledBackfillRule({
      uid: ALLOWED_UID,
      collection: "answerCoverageAssessments",
      operation: "delete",
      before: { assessmentId: "aca_1" },
    })).toBe(false);
  });
});

const HAS_LOCAL_SNAPSHOT = fs.existsSync(LIVE_SNAPSHOT_PATH) && fs.existsSync(COMPLETED_SOURCE_PATH);

describe.runIf(HAS_LOCAL_SNAPSHOT)("真實資料新版 Dry Run、端對端測試環境補登、重複執行防護與版本篩選驗證", () => {
  let liveRaw: {
    records: ParsedTarotRecord[];
    groups: TarotRecordGroupSummary[];
    answerCoverageAssessments: AnswerCoverageAssessment[];
  };
  let completedText = "";

  beforeAll(() => {
    liveRaw = JSON.parse(fs.readFileSync(LIVE_SNAPSHOT_PATH, "utf-8")) as {
      records: ParsedTarotRecord[];
      groups: TarotRecordGroupSummary[];
      answerCoverageAssessments: AnswerCoverageAssessment[];
    };
    completedText = fs.readFileSync(COMPLETED_SOURCE_PATH, "utf-8");
  });

  beforeEach(() => {
    resetLocalAnswerCoverageForTests();
  });

  it("對真實 20261210 快照與補登檔執行新版 Dry Run、模擬回存、冪等重跑與全套統計版本篩選", () => {
    const parsed = parseDirectionBackfillSource(completedText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const plan = planDirectionBackfill({
      source: parsed.payload,
      liveRecords: liveRaw.records,
      liveGroups: liveRaw.groups,
      liveAssessments: liveRaw.answerCoverageAssessments,
    });

    // 1. 新版 Dry Run 精確筆數驗證
    expect(plan.hasBlockingIssues).toBe(false);
    expect(plan.conflicts).toHaveLength(0);
    expect(plan.unmatched).toHaveLength(0);
    expect(plan.schemaErrors).toHaveLength(0);
    expect(plan.expectedCounts).toEqual({
      recordsTotalAfter: 391,
      recordsInserted: 0,
      recordsDeleted: 0,
      recordsUpdated: 271,
      groupSummariesUpdated: 78,
      acTotalAfter: 509,
      acAppendedRevisions: 110,
      acDeleted: 0,
    });
    expect(plan.alreadyConsistentRecordIds).toHaveLength(120);
    expect(plan.openObservationUnclassifiedIds).toHaveLength(15);
    expect(plan.alreadyConsistentAssessmentIds).toHaveLength(289);

    // 2. 選項 A 分類來源補正驗證：13 筆原始 + 8 筆 AC 改標 POST_HOC，既有 13 筆合法 PRE_REGISTERED 保留不動
    const recCorrections = plan.codingSourceCorrections.filter((c) => c.layer === "record");
    const acCorrections = plan.codingSourceCorrections.filter((c) => c.layer === "ac");
    expect(recCorrections).toHaveLength(13);
    expect(acCorrections).toHaveLength(8);
    expect(plan.recordUpdates.every((u) => u.researchDirectionCodingSource === "POST_HOC")).toBe(true);
    expect(plan.acRevisions.every((u) => u.draft.researchDirectionCodingSource === "POST_HOC")).toBe(true);

    // 3. AC 版本關聯驗證：110 筆皆正確關聯前一版 v1，其中 8 筆位於既有雙 v1 題位（GRP-20261207-0938 & GRP-20261208-0259）
    expect(plan.acRevisions.every((r) => r.nextRevisionNumber === 2)).toBe(true);
    expect(plan.acRevisions.every((r) => r.draft.supersedesAssessmentId === r.targetPreviousAssessmentId)).toBe(true);
    const inDupSlots = plan.acRevisions.filter((r) => r.inDuplicateInitialSlot);
    expect(inDupSlots).toHaveLength(8);
    expect([...new Set(inDupSlots.map((r) => r.groupId))].sort()).toEqual([
      "GRP-20261207-0938",
      "GRP-20261208-0259",
    ]);

    // 4. 在隔離測試環境實際模擬執行回存（原始紀錄記憶體更新 + localStorage Append-Only AC 追加）
    replaceLocalAnswerCoverageFromCloudMerge(liveRaw.answerCoverageAssessments);
    const recUpdateMap = new Map(plan.recordUpdates.map((u) => [u.recordId, u]));
    const afterRecords: ParsedTarotRecord[] = liveRaw.records.map((rec) => {
      const upd = recUpdateMap.get(rec.id);
      if (!upd) return rec;
      return {
        ...rec,
        primaryResearchDirection: upd.primaryResearchDirection,
        secondaryResearchDirections: [...upd.secondaryResearchDirections],
        researchDirectionCodingSource: upd.researchDirectionCodingSource,
        updatedAt: "2026-12-10T06:00:00.000Z",
      };
    });
    const afterGroups: TarotRecordGroupSummary[] = liveRaw.groups.map((grp) => {
      const gUpd = plan.groupUpdates.find((g) => g.groupId === grp.groupId);
      if (!gUpd || !gUpd.needsGroupSummaryUpdate) return grp;
      return {
        ...grp,
        primaryResearchDirection: gUpd.primaryResearchDirection,
        secondaryResearchDirections: [...gUpd.secondaryResearchDirections],
        researchDirectionCodingSource: "POST_HOC",
        updatedAt: "2026-12-10T06:00:00.000Z",
      };
    });

    let appended = 0;
    for (const rev of plan.acRevisions) {
      const out = appendAnswerCoverageAssessment(rev.draft);
      expect(out.status).toBe("appended_revision");
      expect(out.assessment.supersedesAssessmentId).toBe(rev.targetPreviousAssessmentId);
      expect(out.assessment.revisionNumber).toBe(2);
      expect(out.assessment.isInitialAssessment).toBe(false);
      expect(out.assessment.researchDirectionCodingSource).toBe("POST_HOC");
      appended += 1;
    }
    expect(appended).toBe(110);
    const afterAssessments = listAnswerCoverageAssessments();
    expect(afterAssessments).toHaveLength(509);

    // 確認原有 13 筆合法 PRE_REGISTERED AC 紀錄一字未改
    const preservedPreCount = afterAssessments.filter((a) => a.researchDirectionCodingSource === "PRE_REGISTERED").length;
    expect(preservedPreCount).toBe(13);

    // 5. Step 4 差異驗證全部通過
    const verification = verifyDirectionBackfillOutcome({
      beforeRecords: liveRaw.records,
      afterRecords,
      beforeAssessments: liveRaw.answerCoverageAssessments,
      afterAssessments,
      plan,
    });
    expect(verification.passed).toBe(true);
    expect(verification.metrics.recordsTotalAfter).toBe(391);
    expect(verification.metrics.questionedCoveragePct).toBe(100);
    expect(verification.metrics.openObservationUnclassifiedCount).toBe(15);
    expect(verification.metrics.acHistoryAfter).toBe(509);
    expect(verification.metrics.acOriginalV1MutatedCount).toBe(0);
    expect(verification.metrics.acDeletedCount).toBe(0);
    expect(verification.metrics.acNewV2FingerprintMismatchCount).toBe(0);
    expect(verification.metrics.acNewV2BrokenSupersedesCount).toBe(0);
    expect(verification.metrics.effectiveLatestAcCoveragePct).toBe(100);
    expect(verification.metrics.recordNonDirectionMutationCount).toBe(0);

    // 6. 重複執行防護測試（對已回存結果再跑一次 Dry Run -> 全部 0 筆更新、0 筆新分支）
    const repeatPlan = planDirectionBackfill({
      source: parsed.payload,
      liveRecords: afterRecords,
      liveGroups: afterGroups,
      liveAssessments: afterAssessments,
    });
    expect(repeatPlan.hasBlockingIssues).toBe(false);
    expect(repeatPlan.expectedCounts.recordsUpdated).toBe(0);
    expect(repeatPlan.expectedCounts.groupSummariesUpdated).toBe(0);
    expect(repeatPlan.expectedCounts.acAppendedRevisions).toBe(0);
    expect(repeatPlan.alreadySupersededAssessmentIds).toHaveLength(110);

    // 7. Section 五：研究統計版本篩選與多 AI 獨立性驗證
    const questionedRecords = afterRecords.filter((r) => r.recordType !== "open_observation");
    const questionedSlots = questionedRecords.map((r) => ({ recordId: r.id, archiveSetId: r.archiveSetId ?? null }));
    const govAfter = analyzeAcVersionGovernance(afterAssessments, questionedSlots);
    expect(govAfter.originalSlotCount).toBe(376);
    expect(govAfter.acHistoryDocCount).toBe(509);
    expect(govAfter.effectiveEvaluatorSlotCount).toBe(376);
    expect(govAfter.historicalRevisionCount).toBe(110);
    expect(govAfter.unresolvedDuplicateInitialSlots).toHaveLength(23);
    expect(govAfter.unresolvedDuplicateInitialExtraDocCount).toBe(23);
    expect(govAfter.initialEffectiveVersionBlockerCount).toBe(23);
    // GRP-20261207-0938 (3) & GRP-20261208-0259 (5) 追加唯一 v2 後，latest 模式阻礙由 23 降為 15（其餘 3 組雙 v1 仍誠實標為阻礙）
    expect(govAfter.latestEffectiveVersionBlockerCount).toBe(15);

    // AC 儀表板在 initial 與 latest 模式下皆不得把 v1/v2 重複計入，且有題觀測未分類為 0
    for (const versionMode of ["initial", "latest"] as const) {
      const report = buildAcDashboardReport({
        records: questionedRecords,
        assessments: afterAssessments,
        filters: { ...DEFAULT_AC_DASHBOARD_FILTERS, evaluator: "chatgpt", versionMode },
      });
      expect(report.summary.nTotal).toBe(376);
      // Phase 4A：376 - 23 unresolved parallel AC slots = 353（排除未決平行分歧槽位出有效分母）
      expect(report.summary.nEval).toBe(353);
      expect(report.versionGovernance.unresolvedDuplicateInitialSlots).toHaveLength(23);
      expect(report.byResearchDirection.find((row) => row.key === "UNCLASSIFIED")).toBeUndefined();
      expect(report.versionGovernance.acHistoryDocCount).toBe(509);
      expect(report.versionGovernance.effectiveEvaluatorSlotCount).toBe(376);
    }

    // 多 AI 獨立評估驗證：追加 Gemini 獨立首評後，不因 ChatGPT 有 v2 而排除 Gemini，也不重複計數
    const sample5 = questionedRecords.slice(0, 5);
    const geminiMock: AnswerCoverageAssessment[] = sample5.map((rec, idx) => ({
      ...afterAssessments.find((a) => a.recordId === rec.id)!,
      assessmentId: `aca_gem_test_${idx + 1}`,
      evaluator: "gemini",
      revisionNumber: 1,
      isInitialAssessment: true,
      supersedesAssessmentId: null,
      reviewStatus: "INITIAL",
      contentFingerprint: `acf_gemtest0000000${idx + 1}`,
    }));
    const multiAiAssessments = [...afterAssessments, ...geminiMock];
    const multiGov = analyzeAcVersionGovernance(multiAiAssessments, questionedSlots);
    expect(multiGov.acHistoryDocCount).toBe(514);
    expect(multiGov.effectiveEvaluatorSlotCount).toBe(381); // 376 chatgpt + 5 gemini
    expect(multiGov.byEvaluator.map((b) => [b.evaluator, b.effectiveSlotCount, b.historyDocCount])).toEqual([
      ["chatgpt", 376, 509],
      ["gemini", 5, 5],
    ]);
    const dualComp = compareDualAiInitialAssessments(multiAiAssessments);
    expect(dualComp.sharedSlotCount).toBe(5);
    expect(selectAssessmentsByVersionMode(multiAiAssessments, "latest", "gemini")).toHaveLength(5);

    // 8. 高頻牌卡、中心性、構念集群與跨題組共現分析：回存前後 100% 逐位元一致（不受 AC 399 -> 509 影響）
    expect(calculateTarotRecordStatistics(afterRecords)).toEqual(calculateTarotRecordStatistics(liveRaw.records));
    expect(calculateTarotCardCentrality(afterRecords)).toEqual(calculateTarotCardCentrality(liveRaw.records));
    expect(calculateTarotCardClusters(afterRecords)).toEqual(calculateTarotCardClusters(liveRaw.records));
    expect(calculateTarotCooccurrenceMatrix(afterRecords)).toEqual(calculateTarotCooccurrenceMatrix(liveRaw.records));
  });

  it("衝突保護、無題保護與新增觀測保留測試", () => {
    const parsed = parseDirectionBackfillSource(completedText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    // 1. 製造既有非空白分類衝突（原始紀錄 & AC 各 1 筆）+ 1 筆現行資料庫更新的新觀測
    const modifiedRecords = liveRaw.records.map((rec, idx) =>
      idx === 0
        ? { ...rec, primaryResearchDirection: "D12" as const, researchDirectionCodingSource: "PRE_REGISTERED" as const }
        : rec,
    );
    const newerRecord: ParsedTarotRecord = {
      ...liveRaw.records[0],
      id: "GRP-20261210-1400-01",
      groupId: "GRP-20261210-1400",
      primaryResearchDirection: null,
      secondaryResearchDirections: [],
      researchDirectionCodingSource: null,
    };
    const modifiedAssessments = liveRaw.answerCoverageAssessments.map((ac, idx) =>
      idx === 0 ? { ...ac, primaryResearchDirection: "D12" as const } : ac,
    );

    const plan = planDirectionBackfill({
      source: parsed.payload,
      liveRecords: [...modifiedRecords, newerRecord],
      liveGroups: liveRaw.groups,
      liveAssessments: modifiedAssessments,
    });

    expect(plan.hasBlockingIssues).toBe(true);
    expect(plan.conflicts.filter((c) => c.layer === "record")).toHaveLength(1);
    expect(plan.conflicts.filter((c) => c.layer === "ac")).toHaveLength(1);
    expect(plan.newerInLiveDbUntouched.recordIds).toEqual(["GRP-20261210-1400-01"]);

    // 2. 若來源檔嘗試分類無題觀測 -> Schema 錯誤直接阻擋
    const badSource = {
      ...parsed.payload,
      records: parsed.payload.records.map((r) =>
        r.recordType === "open_observation" ? { ...r, primaryResearchDirection: "D01", researchDirectionCodingSource: "POST_HOC" } : r,
      ),
    };
    const badPlan = planDirectionBackfill({
      source: badSource,
      liveRecords: liveRaw.records,
      liveGroups: liveRaw.groups,
      liveAssessments: liveRaw.answerCoverageAssessments,
    });
    expect(badPlan.hasBlockingIssues).toBe(true);
    expect(badPlan.schemaErrors.length).toBe(15);
  });
});
