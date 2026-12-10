import { useState } from "react";
import { getAllowedUid, isAllowedUid } from "../../auth/authAccess";
import { getFirebaseAuth } from "../../../lib/firebase";
import { loadRngAuditSummary } from "../../draw/storage/rngAuditStorage";
import { fetchCloudRngAuditSummary } from "../../draw/storage/rngAuditCloudSync";
import { getTarotRecordService } from "../storage/tarotRecordService";
import {
  createTarotBackupPayload,
  downloadTarotBackupJson,
} from "../logic/tarotRecordBackup";
import {
  appendAnswerCoverageAssessment,
  listAnswerCoverageAssessments,
} from "../../answerCoverage/storage/answerCoverageStorage";
import { syncAnswerCoverageWithCloud } from "../../answerCoverage/storage/answerCoverageCloudSync";
import { downloadAnswerCoverageJson } from "../../answerCoverage/logic/answerCoverageJson";
import { listSelfReflectionSupplements } from "../../selfReflection/storage/selfReflectionStorage";
import {
  parseDirectionBackfillSource,
  planDirectionBackfill,
  verifyDirectionBackfillOutcome,
  type DirectionBackfillPlan,
  type DirectionBackfillSourcePayload,
  type DirectionBackfillVerificationReport,
} from "../logic/directionBackfill";
import type { ParsedTarotRecord } from "../types/tarotRecord";
import type { AnswerCoverageAssessment } from "../../answerCoverage/types/answerCoverage";

type Props = {
  open: boolean;
  onClose: () => void;
  onCompleted: () => void;
};

type ExecutionResult = {
  updatedGroups: number;
  updatedRecords: number;
  appendedAcRevisions: number;
  skippedAcDuplicates: number;
  cloudSyncedTotal: number | null;
  failedGroups: Array<{ groupId: string; error: string }>;
  failedAcIds: Array<{ assessmentId: string; error: string }>;
};

export function DirectionBackfillDrawer({ open, onClose, onCompleted }: Props) {
  const [sourceFilename, setSourceFilename] = useState("");
  const [sourcePayload, setSourcePayload] = useState<DirectionBackfillSourcePayload | null>(null);
  const [parseError, setParseError] = useState("");
  const [backupCompletedAt, setBackupCompletedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [beforeSnapshot, setBeforeSnapshot] = useState<{
    records: ParsedTarotRecord[];
    assessments: AnswerCoverageAssessment[];
  } | null>(null);
  const [plan, setPlan] = useState<DirectionBackfillPlan | null>(null);
  const [execResult, setExecResult] = useState<ExecutionResult | null>(null);
  const [verification, setVerification] = useState<DirectionBackfillVerificationReport | null>(null);

  if (!open) return null;

  const currentUid = getFirebaseAuth().currentUser?.uid ?? null;
  const authorized = Boolean(currentUid && isAllowedUid(currentUid, getAllowedUid()));

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    setSourceFilename(file.name);
    setParseError("");
    setPlan(null);
    setExecResult(null);
    setVerification(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      const parsed = parseDirectionBackfillSource(text);
      if (!parsed.ok) {
        setSourcePayload(null);
        setParseError(parsed.error);
        return;
      }
      setSourcePayload(parsed.payload);
      setStatusMessage(`已載入補登來源檔「${file.name}」，請先完成回存前備份並執行即時 Dry Run。`);
    };
    reader.readAsText(file, "utf-8");
  };

  const handleDownloadPreBackup = async () => {
    if (!authorized || busy) return;
    setBusy(true);
    setStatusMessage("正在拉取最新 Firestore 與雲端 AC 資料以建立回存前備份…");
    try {
      const service = getTarotRecordService();
      await syncAnswerCoverageWithCloud();
      const [groups, records, cloudRng] = await Promise.all([
        service.listGroups(),
        service.listRecords({ forceRefresh: true }),
        fetchCloudRngAuditSummary().catch(() => null),
      ]);
      const assessments = listAnswerCoverageAssessments();
      const supplements = listSelfReflectionSupplements();
      const payload = createTarotBackupPayload({
        groups,
        records,
        localRngAudit: loadRngAuditSummary(),
        cloudRngAudit: cloudRng?.status === "ready" ? cloudRng.summary : null,
        answerCoverageAssessments: assessments,
        selfReflectionSupplements: supplements,
      });
      downloadTarotBackupJson(payload);
      downloadAnswerCoverageJson(assessments, "pre-backfill");
      const nowStr = new Date().toLocaleTimeString("zh-TW", { hour12: false });
      setBackupCompletedAt(nowStr);
      setStatusMessage(`回存前備份已下載完成（${nowStr}；原始 ${records.length} 筆、AC ${assessments.length} 筆）。`);
    } catch (reason) {
      setStatusMessage(`建立回存前備份失敗：${reason instanceof Error ? reason.message : "未知錯誤"}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRunLiveDryRun = async () => {
    if (!authorized || !sourcePayload || busy) return;
    setBusy(true);
    setExecResult(null);
    setVerification(null);
    setStatusMessage("正在同步雲端最新資料並執行 Dry Run 模擬回存…");
    try {
      const service = getTarotRecordService();
      const cloudSync = await syncAnswerCoverageWithCloud();
      if (cloudSync.status === "rules_required") {
        setStatusMessage("無法執行：AC 雲端同步規則尚未發布至 Firebase Console。");
        return;
      }
      const [liveGroups, liveRecords] = await Promise.all([
        service.listGroups(),
        service.listRecords({ forceRefresh: true }),
      ]);
      const liveAssessments = listAnswerCoverageAssessments();
      const nextPlan = planDirectionBackfill({
        source: sourcePayload,
        liveRecords,
        liveGroups,
        liveAssessments,
      });
      setBeforeSnapshot({ records: liveRecords, assessments: liveAssessments });
      setPlan(nextPlan);
      setStatusMessage(
        nextPlan.hasBlockingIssues
          ? "Dry Run 偵測到阻擋項目（衝突／未匹配／Schema 錯誤），已鎖定正式回存。"
          : `Dry Run 完成：預計補登原始紀錄 ${nextPlan.expectedCounts.recordsUpdated} 筆、題組摘要 ${nextPlan.expectedCounts.groupSummariesUpdated} 筆、追加 AC v2 修訂版 ${nextPlan.expectedCounts.acAppendedRevisions} 筆（衝突 0、刪除 0）。`,
      );
    } catch (reason) {
      setStatusMessage(`Dry Run 失敗：${reason instanceof Error ? reason.message : "未知錯誤"}`);
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteBackfill = async () => {
    if (!authorized || !plan || plan.hasBlockingIssues || !backupCompletedAt || !beforeSnapshot || busy) return;
    const confirmed = window.confirm(
      `確定執行正式研究面向補登？\n\n`
      + `• 原始觀測：僅補登空白之 ${plan.expectedCounts.recordsUpdated} 筆（POST_HOC，新增 0 / 刪除 0）\n`
      + `• 題組摘要：補登空白之 ${plan.expectedCounts.groupSummariesUpdated} 筆（POST_HOC）\n`
      + `• AC 評估（Append-Only）：保留全部既有 v1，追加 ${plan.expectedCounts.acAppendedRevisions} 筆 v2 修訂版（POST_HOC）\n\n`
      + `已確認完成回存前備份（${backupCompletedAt}）且已發布最新 firestore.rules？`,
    );
    if (!confirmed) return;

    setBusy(true);
    setStatusMessage("正在執行受控回存（逐組原子批次寫入原始觀測＋Append-Only 追加 AC v2）…");
    const service = getTarotRecordService();
    let updatedGroups = 0;
    let updatedRecords = 0;
    let appendedAcRevisions = 0;
    let skippedAcDuplicates = 0;
    const failedGroups: Array<{ groupId: string; error: string }> = [];
    const failedAcIds: Array<{ assessmentId: string; error: string }> = [];

    try {
      for (const grp of plan.groupUpdates) {
        try {
          const res = await service.backfillGroupResearchDirections({
            groupId: grp.groupId,
            recordIds: grp.recordIds,
            primaryResearchDirection: grp.primaryResearchDirection,
            secondaryResearchDirections: grp.secondaryResearchDirections,
            updateGroupSummary: grp.needsGroupSummaryUpdate,
          });
          if (res.updatedGroupSummary) updatedGroups += 1;
          updatedRecords += res.updatedRecordIds.length;
        } catch (reason) {
          failedGroups.push({
            groupId: grp.groupId,
            error: reason instanceof Error ? reason.message : "寫入失敗",
          });
        }
      }

      for (const rev of plan.acRevisions) {
        try {
          const outcome = appendAnswerCoverageAssessment(rev.draft);
          if (outcome.status === "appended_revision" || outcome.status === "created_initial") {
            appendedAcRevisions += 1;
          } else {
            skippedAcDuplicates += 1;
          }
        } catch (reason) {
          failedAcIds.push({
            assessmentId: rev.targetPreviousAssessmentId,
            error: reason instanceof Error ? reason.message : "追加失敗",
          });
        }
      }

      const cloudAfter = await syncAnswerCoverageWithCloud();
      const cloudSyncedTotal = cloudAfter.status === "synced" ? cloudAfter.total : null;

      const afterRecords = await service.listRecords({ forceRefresh: true });
      const afterAssessments = listAnswerCoverageAssessments();
      const verifyReport = verifyDirectionBackfillOutcome({
        beforeRecords: beforeSnapshot.records,
        afterRecords,
        beforeAssessments: beforeSnapshot.assessments,
        afterAssessments,
        plan,
      });

      setExecResult({
        updatedGroups,
        updatedRecords,
        appendedAcRevisions,
        skippedAcDuplicates,
        cloudSyncedTotal,
        failedGroups,
        failedAcIds,
      });
      setVerification(verifyReport);
      setStatusMessage(
        failedGroups.length === 0 && failedAcIds.length === 0 && verifyReport.passed
          ? `正式回存與差異驗證全部通過！原始紀錄補登 ${updatedRecords} 筆、AC 追加 ${appendedAcRevisions} 筆 v2（總數 ${afterAssessments.length} 筆）。`
          : `回存完成但有待處理項目（失敗題組 ${failedGroups.length}、失敗 AC ${failedAcIds.length}、驗證通過=${verifyReport.passed ? "是" : "否"}）。`,
      );
      onCompleted();
    } finally {
      setBusy(false);
    }
  };

  const handleExportPostDeliverables = async () => {
    if (!authorized || busy) return;
    setBusy(true);
    try {
      const service = getTarotRecordService();
      await syncAnswerCoverageWithCloud();
      const [groups, records, cloudRng] = await Promise.all([
        service.listGroups(),
        service.listRecords({ forceRefresh: true }),
        fetchCloudRngAuditSummary().catch(() => null),
      ]);
      const assessments = listAnswerCoverageAssessments();
      const supplements = listSelfReflectionSupplements();
      downloadTarotBackupJson(
        createTarotBackupPayload({
          groups,
          records,
          localRngAudit: loadRngAuditSummary(),
          cloudRngAudit: cloudRng?.status === "ready" ? cloudRng.summary : null,
          answerCoverageAssessments: assessments,
          selfReflectionSupplements: supplements,
        }),
      );
      downloadAnswerCoverageJson(assessments, "post-backfill");
      setStatusMessage(`已匯出回存後最新完整研究資料 JSON（${records.length} 筆）與 AC JSON（${assessments.length} 筆）。`);
    } catch (reason) {
      setStatusMessage(`匯出失敗：${reason instanceof Error ? reason.message : "未知錯誤"}`);
    } finally {
      setBusy(false);
    }
  };

  const canExecute =
    authorized
    && Boolean(backupCompletedAt)
    && Boolean(plan)
    && !plan?.hasBlockingIssues
    && ((plan?.expectedCounts.recordsUpdated ?? 0) > 0
      || (plan?.expectedCounts.groupSummariesUpdated ?? 0) > 0
      || (plan?.expectedCounts.acAppendedRevisions ?? 0) > 0)
    && !busy;

  return (
    <section className="panel ac-json-drawer" aria-label="研究面向受控補登工具">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Controlled Direction Backfill · Append-Only AC + POST_HOC</p>
          <h3>第三期研究面向受控補登工具</h3>
          <p>
            僅補登空白之研究面向 3 欄位（強制 <code>POST_HOC</code>），絕不覆寫既有非空白分類、絕不分類無題觀測、AC 嚴格維持 Append-Only 追加 <code>v2</code> 修訂版。
          </p>
        </div>
        <button type="button" className="ghost-button compact-button" onClick={onClose}>關閉</button>
      </div>

      {!authorized ? (
        <p className="status-message error" role="alert">
          權限驗證未通過：僅授權管理者帳號登入後才能使用研究面向受控補登工具。
        </p>
      ) : null}

      <div className="ac-json-actions-row">
        <button
          type="button"
          className="secondary-button compact-button"
          disabled={!authorized || busy}
          onClick={() => void handleDownloadPreBackup()}
        >
          {backupCompletedAt ? `① 已完成回存前備份（${backupCompletedAt}）` : "① 先下載回存前完整備份（必做）"}
        </button>

        <label className="ac-file-upload-btn">
          <span>{sourceFilename ? `② 已選：${sourceFilename}` : "② 選擇補登 JSON 檔"}</span>
          <input
            type="file"
            accept=".json,application/json"
            disabled={!authorized || busy}
            onChange={(event) => {
              handleFileUpload(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>

        <button
          type="button"
          className="secondary-button compact-button"
          disabled={!authorized || !sourcePayload || busy}
          onClick={() => void handleRunLiveDryRun()}
        >
          ③ 執行即時 Dry Run
        </button>

        <button
          type="button"
          className="primary-button compact-button"
          disabled={!canExecute}
          onClick={() => void handleExecuteBackfill()}
        >
          ④ 確認執行正式回存
        </button>

        {verification ? (
          <button
            type="button"
            className="ghost-button compact-button"
            disabled={!authorized || busy}
            onClick={() => void handleExportPostDeliverables()}
          >
            ⑤ 匯出最新完整 JSON ＋ AC JSON
          </button>
        ) : null}
      </div>

      {parseError ? <p className="status-message error" role="alert">{parseError}</p> : null}
      {statusMessage ? <p className="ac-inline-status">{statusMessage}</p> : null}

      {plan ? (
        <div className="ac-json-preview-box">
          <div className="ac-json-preview-summary">
            <span className="ac-chip">原始補登：{plan.expectedCounts.recordsUpdated} 筆（摘要 {plan.expectedCounts.groupSummariesUpdated} 組）</span>
            <span className="ac-chip">AC 追加 v2：{plan.expectedCounts.acAppendedRevisions} 筆（總數 {plan.liveCounts.assessments} → {plan.expectedCounts.acTotalAfter}）</span>
            <span className="ac-chip">選項 A 來源補正：{plan.codingSourceCorrections.length} 筆改 POST_HOC</span>
            <span className="ac-chip">已一致略過：原始 {plan.alreadyConsistentRecordIds.length} / AC {plan.alreadyConsistentAssessmentIds.length + plan.alreadySupersededAssessmentIds.length}</span>
            <span className={`ac-chip ${plan.conflicts.length > 0 ? "is-error" : ""}`}>衝突：{plan.conflicts.length}</span>
            <span className={`ac-chip ${plan.unmatched.length + plan.schemaErrors.length > 0 ? "is-error" : ""}`}>
              未匹配/格式錯：{plan.unmatched.length + plan.schemaErrors.length}
            </span>
          </div>

          {plan.newerInLiveDbUntouched.recordIds.length > 0 || plan.newerInLiveDbUntouched.assessmentIds.length > 0 ? (
            <p className="ac-json-unverified-banner" role="status">
              偵測到現行資料庫有更新的新增資料（原始 {plan.newerInLiveDbUntouched.recordIds.length} 筆、AC {plan.newerInLiveDbUntouched.assessmentIds.length} 筆），將完全保留不動、絕不覆蓋。
            </p>
          ) : null}

          {plan.acVersionGovernanceProjectedAfter.unresolvedDuplicateInitialSlots.length > 0 ? (
            <p className="ac-json-unverified-banner" role="status">
              版本治理提醒：現行資料存在 {plan.acVersionGovernanceProjectedAfter.unresolvedDuplicateInitialSlots.length} 個尚未解決的既有重複初始 AC 題位（共多出 {plan.acVersionGovernanceProjectedAfter.unresolvedDuplicateInitialExtraDocCount} 筆 v1），本次依核定原則完整保留、不刪除或合併；其中 8 筆無分類 v1 將於追加 v2 後在「最新有效版本」收斂至單一 v2。
            </p>
          ) : null}

          {plan.conflicts.length > 0 ? (
            <div className="ac-json-item-errors">
              <strong>衝突清冊（已鎖定，禁止覆寫）：</strong>
              {plan.conflicts.map((c) => (
                <div key={`${c.layer}:${c.id}`}>
                  [{c.layer}] {c.groupId} / {c.id}：{c.reason}（現行 {c.existing.primary ?? "null"} vs 補登 {c.incoming.primary ?? "null"}）
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {execResult && verification ? (
        <div className="ac-json-preview-box">
          <strong>Step 4 回存後差異驗證（{verification.passed ? "全部通過 PASS" : "存在異常 FAIL"}）</strong>
          <ul className="ac-json-preview-list">
            {verification.checks.map((chk) => (
              <li key={chk.name} className={`ac-json-preview-item is-${chk.passed ? "new_initial" : "error"}`}>
                <div className="ac-json-item-head">
                  <strong>{chk.name}</strong>
                  <span>{chk.passed ? "PASS" : "FAIL"}</span>
                </div>
                <div className="ac-json-item-warnings">{chk.detail}</div>
              </li>
            ))}
          </ul>
          {execResult.failedGroups.length > 0 || execResult.failedAcIds.length > 0 ? (
            <div className="ac-json-item-errors">
              {execResult.failedGroups.map((f) => (
                <div key={f.groupId}>題組 {f.groupId} 寫入失敗：{f.error}</div>
              ))}
              {execResult.failedAcIds.map((f) => (
                <div key={f.assessmentId}>AC {f.assessmentId} 追加失敗：{f.error}</div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
