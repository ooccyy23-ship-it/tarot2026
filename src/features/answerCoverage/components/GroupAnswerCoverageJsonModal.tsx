import { useMemo, useRef, useState } from "react";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import type { AnswerCoverageAssessment } from "../types/answerCoverage";
import {
  commitAnswerCoverageJsonImportTransactional,
  previewAnswerCoverageJsonImport,
  type CrossAiConfirmationSnapshot,
} from "../logic/answerCoverageJson";

type Props = {
  open: boolean;
  mode?: "group" | "global";
  groupRecords: ReadonlyArray<ParsedTarotRecord>;
  groupAssessments?: ReadonlyArray<AnswerCoverageAssessment>;
  onClose: () => void;
  onImported: () => void;
};

export function GroupAnswerCoverageJsonModal({
  open,
  mode = "group",
  groupRecords,
  onClose,
  onImported,
}: Props) {
  const [rawJson, setRawJson] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [pasteError, setPasteError] = useState("");
  const [confirmationSnapshot, setConfirmationSnapshot] = useState<CrossAiConfirmationSnapshot | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const preview = useMemo(() => {
    if (!rawJson.trim()) return null;
    return previewAnswerCoverageJsonImport(rawJson, groupRecords, undefined, {
      requireVerifiedCardAndOrientation: true,
    });
  }, [groupRecords, rawJson]);

  const isCrossAiConfirmedForCurrentBatch = Boolean(
    preview
    && confirmationSnapshot
    && confirmationSnapshot.confirmedBatchHash === preview.batchContentHash
    && JSON.stringify([...confirmationSnapshot.confirmedTargetEvaluators].sort())
      === JSON.stringify([...preview.targetEvaluators].sort())
    && JSON.stringify([...confirmationSnapshot.matchedOtherEvaluatorAssessmentIds].sort())
      === JSON.stringify([...preview.matchedOtherEvaluatorAssessmentIds].sort()),
  );

  if (!open) return null;

  const isGlobalMode = mode === "global";
  const distinctGroupCount = isGlobalMode
    ? new Set(groupRecords.map((rec) => `${rec.archiveSetId ?? "main"}::${rec.groupId}`)).size
    : 1;
  const looksLikeMultiGroupOnSinglePage =
    !isGlobalMode
    && Boolean(preview?.hasBlockingErrors)
    && Boolean(preview?.items.some((item) => item.errors.some((err) => err.includes("找不到對應的原始觀測牌位"))))
    && (preview?.items.length ?? 0) > groupRecords.length;

  const hasDiagnostics = Boolean(
    preview && (
      !preview.validJson
      || preview.hasBlockingErrors
      || preview.missingDirectionCount > 0
      || preview.unverifiedCardCount > 0
      || preview.items.some((item) => item.errors.length > 0 || item.warnings.length > 0)
    ),
  );

  const writableCount = preview?.validJson
    ? preview.counts.newInitial + preview.counts.appendRevision
    : 0;

  const handlePasteClipboard = async () => {
    setPasteError("");
    setStatusMessage("");
    try {
      if (!navigator.clipboard?.readText) {
        setPasteError("瀏覽器不支援一鍵讀取剪貼簿，請於輸入框按 Ctrl+V 貼上。");
        textareaRef.current?.focus();
        return;
      }
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setPasteError("剪貼簿目前沒有文字內容。");
        return;
      }
      setRawJson(clip);
    } catch {
      setPasteError("瀏覽器未授權直接讀取剪貼簿，請於輸入框按 Ctrl+V 貼上。");
      textareaRef.current?.focus();
    }
  };

  const [submitting, setSubmitting] = useState(false);

  const handleCommitImport = async () => {
    if (!preview || !preview.validJson || preview.hasBlockingErrors || submitting) return;
    if (preview.requiresCrossAiHumanConfirmation && !isCrossAiConfirmedForCurrentBatch) return;
    setSubmitting(true);
    setPasteError("");
    setStatusMessage("");
    try {
      const result = await commitAnswerCoverageJsonImportTransactional(
        preview,
        preview.requiresCrossAiHumanConfirmation ? (confirmationSnapshot ?? undefined) : undefined,
      );
      if (result.blocked || result.queuedOfflinePending > 0 || result.errors.length > 0) {
        const detail = result.errors[0] ?? "雲端交易未完成，正式 AC 鏈未異動。";
        if (result.queuedOfflinePending > 0 && !result.blocked) {
          setPasteError(`離線暫存 ${result.queuedOfflinePending} 筆於待提交佇列（尚未寫入正式 AC 鏈）：${detail}`);
        } else {
          setPasteError(
            `提交未完成（成功 ${result.committed}、衝突阻擋 ${result.conflictBlocked}、未初始化阻擋 ${result.headUninitializedBlocked}）：${detail}`,
          );
        }
        if (result.committed > 0) onImported();
        return;
      }
      setRawJson("");
      setConfirmationSnapshot(null);
      setPasteError("");
      setStatusMessage("");
      onImported();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const renderCommitButton = () => {
    if (!preview || !preview.validJson) return null;
    const awaitingCrossAiConfirm = preview.requiresCrossAiHumanConfirmation && !isCrossAiConfirmedForCurrentBatch;
    return (
      <button
        type="button"
        className="ac-compact-commit-btn"
        disabled={submitting || preview.hasBlockingErrors || writableCount === 0 || awaitingCrossAiConfirm}
        onClick={() => void handleCommitImport()}
      >
        {submitting
          ? "交易提交中…"
          : preview.hasBlockingErrors
            ? `已阻擋（${preview.counts.errors} 錯）`
            : awaitingCrossAiConfirm
              ? "待人工確認跨 AI 重疊"
              : writableCount === 0
                ? "內容已存在"
                : `✦ 確認寫入（${writableCount} 筆）`}
      </button>
    );
  };

  return (
    <section className="ac-compact-drawer" aria-label="AC JSON 批次匯入">
      <div className="ac-compact-head">
        <div className="ac-compact-title">
          <span>✦ {isGlobalMode ? "全庫 AC JSON 批次匯入" : "AC JSON 批次匯入"}</span>
          <span className="ac-compact-chip">
            {isGlobalMode ? `核對全庫 ${distinctGroupCount} 組` : `自動核對 ${groupRecords.length} 題`}
          </span>
        </div>
        <div className="ac-compact-tools">
          {renderCommitButton()}
          <button
            type="button"
            className="ac-compact-btn is-gold"
            onClick={() => void handlePasteClipboard()}
          >
            📋 貼上剪貼簿
          </button>
          {rawJson.trim() ? (
            <button
              type="button"
              className="ac-compact-btn"
              onClick={() => {
                setRawJson("");
                setPasteError("");
                setStatusMessage("");
              }}
            >
              清空
            </button>
          ) : null}
          <button
            type="button"
            className="ac-compact-btn is-close"
            title="關閉"
            aria-label="關閉 AC JSON 匯入"
            onClick={onClose}
          >
            ✕
          </button>
        </div>
      </div>

      {pasteError ? <p className="ac-compact-msg is-error" role="alert">{pasteError}</p> : null}
      {statusMessage ? <p className="ac-compact-msg is-success" role="status">{statusMessage}</p> : null}

      <div className={hasDiagnostics ? "ac-compact-split" : "ac-compact-single"}>
        <div className="ac-compact-input-col">
          <label className="sr-only" htmlFor="ac-json-compact-textarea">貼上 AC JSON</label>
          <textarea
            ref={textareaRef}
            id="ac-json-compact-textarea"
            className={`ac-compact-textarea${hasDiagnostics ? " is-split" : ""}`}
            value={rawJson}
            placeholder="貼上 ChatGPT 或 Gemini 產出的 AC JSON（支援 [...] 或 { assessments: [...] }，系統自動核對題序、牌卡與正逆位並同步雲端）……"
            onChange={(event) => {
              setRawJson(event.target.value);
              setConfirmationSnapshot(null);
              setStatusMessage("");
              setPasteError("");
            }}
          />
        </div>

        {hasDiagnostics && preview ? (
          <div className="ac-compact-diag-pane" role="region" aria-label="核對說明與錯誤清單">
            {!preview.validJson ? (
              <p className="ac-compact-diag-alert is-error" role="alert">{preview.fatalError}</p>
            ) : (
              <>
                <div className="ac-compact-diag-head">
                  <div className="ac-compact-target-layer">
                    目標評估層：<strong>{preview.targetEvaluators.join(" / ") || "未指定"}</strong>
                  </div>
                  <div className="ac-compact-stats">
                    <span>新增 <strong>{preview.counts.newInitial}</strong></span>
                    <span>修訂 <strong>{preview.counts.appendRevision}</strong></span>
                    <span>略過 <strong>{preview.counts.duplicateSkipped}</strong></span>
                    {preview.counts.errors > 0 ? (
                      <span className="is-err">錯誤 <strong>{preview.counts.errors}</strong></span>
                    ) : null}
                  </div>
                </div>

                {preview.hasBlockingErrors ? (
                  <p className="ac-compact-diag-alert is-error" role="alert">
                    包含 {preview.counts.errors} 筆核對或驗證錯誤，已阻擋寫入；請依右側說明修正後重貼。
                    {looksLikeMultiGroupOnSinglePage ? (
                      <>
                        {" "}若為多題組檔案，請至 <a href="#/analytics/ac">AC 回答涵蓋分析</a> 匯入。
                      </>
                    ) : null}
                  </p>
                ) : null}

                {!preview.hasBlockingErrors && preview.requiresCrossAiHumanConfirmation ? (
                  <label className="ac-compact-diag-alert is-warn">
                    <input
                      type="checkbox"
                      checked={isCrossAiConfirmedForCurrentBatch}
                      onChange={(e) => setConfirmationSnapshot(
                        e.target.checked
                          ? {
                              confirmedBatchHash: preview.batchContentHash,
                              confirmedTargetEvaluators: [...preview.targetEvaluators],
                              matchedOtherEvaluatorAssessmentIds: [...preview.matchedOtherEvaluatorAssessmentIds],
                              confirmedAt: new Date().toISOString(),
                            }
                          : null,
                      )}
                    />
                    {" "}跨 AI 文字重疊警示（非污染證明）：我已核對本次目標評估層（{preview.targetEvaluators.join(" / ")}）與內容雜湊 #{preview.batchContentHash}，確認無跨 AI 誤貼。
                  </label>
                ) : null}

                {!preview.hasBlockingErrors && preview.missingDirectionCount > 0 ? (
                  <p className="ac-compact-diag-alert is-warn">
                    {preview.missingDirectionCount} 筆未填十二大研究面向，寫入後將歸入「未分類」。
                  </p>
                ) : null}

                {!preview.hasBlockingErrors && preview.unverifiedCardCount > 0 ? (
                  <p className="ac-compact-diag-alert is-warn">
                    {preview.unverifiedCardCount} 筆缺少原始牌卡／正逆位欄位，採舊版相容核對。
                  </p>
                ) : null}

                <ul className="ac-compact-diag-list">
                  {preview.items.map((item) => (
                    <li key={item.index} className={`is-${item.status}`}>
                      <strong>{item.resolvedSummary}</strong>
                      {item.errors.length > 0 ? <small className="ac-err-txt">{item.errors.join("；")}</small> : null}
                      {item.warnings.length > 0 ? <small className="ac-warn-txt">{item.warnings.join("；")}</small> : null}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ) : null}
      </div>

      {!hasDiagnostics ? (
        <div className="ac-compact-foot">
          <div className="ac-compact-stats">
            {preview?.validJson ? (
              <>
                <span className="is-ok">✓ 核對通過</span>
                <span>新增首評 <strong>{preview.counts.newInitial}</strong></span>
                <span>修訂 <strong>{preview.counts.appendRevision}</strong></span>
                <span>略過 <strong>{preview.counts.duplicateSkipped}</strong></span>
                {preview.inheritedDirectionCount > 0 ? (
                  <span className="is-muted">· 已自動繼承題組研究面向</span>
                ) : null}
              </>
            ) : (
              <span className="is-muted">免匯出模板，貼上即自動核對並寫入雲端（具冪等性，不覆寫首評）</span>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
