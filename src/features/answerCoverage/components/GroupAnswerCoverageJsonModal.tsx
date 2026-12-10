import { useMemo, useState } from "react";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import type { AnswerCoverageAssessment } from "../types/answerCoverage";
import {
  buildGroupAnswerCoverageJsonTemplate,
  commitAnswerCoverageJsonImport,
  downloadAnswerCoverageJson,
  previewAnswerCoverageJsonImport,
} from "../logic/answerCoverageJson";
import { listAnswerCoverageAssessments } from "../storage/answerCoverageStorage";
import { syncAnswerCoverageWithCloud } from "../storage/answerCoverageCloudSync";

type Props = {
  open: boolean;
  mode?: "group" | "global";
  groupRecords: ReadonlyArray<ParsedTarotRecord>;
  groupAssessments: ReadonlyArray<AnswerCoverageAssessment>;
  onClose: () => void;
  onImported: () => void;
};

export function GroupAnswerCoverageJsonModal({
  open,
  mode = "group",
  groupRecords,
  groupAssessments,
  onClose,
  onImported,
}: Props) {
  const [rawJson, setRawJson] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [copiedTemplate, setCopiedTemplate] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);

  const preview = useMemo(() => {
    if (!rawJson.trim()) return null;
    return previewAnswerCoverageJsonImport(rawJson, groupRecords);
  }, [groupRecords, rawJson]);

  if (!open) return null;

  const isGlobalMode = mode === "global";
  const first = groupRecords[0];
  const groupId = first?.groupId ?? "group";
  const distinctGroupCount = isGlobalMode
    ? new Set(groupRecords.map((rec) => `${rec.archiveSetId ?? "main"}::${rec.groupId}`)).size
    : 1;
  const looksLikeMultiGroupOnSinglePage =
    !isGlobalMode
    && Boolean(preview?.hasBlockingErrors)
    && Boolean(preview?.items.some((item) => item.errors.some((err) => err.includes("找不到對應的原始觀測牌位"))))
    && (preview?.items.length ?? 0) > groupRecords.length;

  const copyGroupTemplate = async () => {
    const template = buildGroupAnswerCoverageJsonTemplate(groupRecords);
    try {
      await navigator.clipboard.writeText(JSON.stringify(template, null, 2));
      setCopiedTemplate(true);
      window.setTimeout(() => setCopiedTemplate(false), 1800);
    } catch {
      setStatusMessage("無法自動複製模板，請檢查瀏覽器剪貼簿權限。");
    }
  };

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setRawJson(typeof reader.result === "string" ? reader.result : "");
      setStatusMessage("");
    };
    reader.readAsText(file, "utf-8");
  };

  const handleCommitImport = () => {
    if (!preview || !preview.validJson || preview.hasBlockingErrors) return;
    const result = commitAnswerCoverageJsonImport(preview);
    if (result.blocked) return;
    setStatusMessage(
      `匯入完成：新增首評 ${result.createdInitial} 筆、追加修訂 ${result.appendedRevision} 筆、冪等略過 ${result.duplicateSkipped} 筆。`,
    );
    setRawJson("");
    onImported();
  };

  const handleExportGroup = () => {
    downloadAnswerCoverageJson(groupAssessments, groupId);
    setStatusMessage(`已匯出本組 AC JSON（${groupAssessments.length} 筆）。`);
  };

  const handleSyncCloud = async () => {
    if (syncingCloud) return;
    setSyncingCloud(true);
    try {
      const result = await syncAnswerCoverageWithCloud();
      if (result.status === "synced") {
        setStatusMessage(
          `雲端同步完成：拉取 ${result.pulled} 筆、補傳 ${result.pushed} 筆，目前共 ${result.total} 筆 AC 評估。`,
        );
        onImported();
      } else if (result.status === "rules_required") {
        setStatusMessage("雲端同步權限尚未啟用：請至 Firebase Console 發布最新版 firestore.rules。");
      } else {
        setStatusMessage(`雲端同步暫時無法連線：${result.message}`);
      }
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleExportAll = () => {
    const all = listAnswerCoverageAssessments();
    downloadAnswerCoverageJson(all, "all");
    setStatusMessage(`已匯出本機全部 AC JSON（${all.length} 筆）。`);
  };

  return (
    <section className="panel ac-json-drawer" aria-label="AC JSON 批次匯入與匯出">
      <div className="section-heading">
        <div>
          <p className="eyebrow">AC Draft 0.1 · Local Append-Only JSON</p>
          <h3>{isGlobalMode ? "全庫回答涵蓋（AC）JSON 批次匯入與匯出" : "回答涵蓋（AC）JSON 批次匯入與匯出"}</h3>
          <p>
            {isGlobalMode
              ? `可直接上傳「匯出全部本機 AC JSON」或多題組評估檔，自動與目前已載入的 ${distinctGroupCount} 組（${groupRecords.length} 張牌位）原始觀測核對；重複內容具冪等性，絕不覆寫首評或原始紀錄。`
              : "免匯出模板，可直接貼上或上傳 ChatGPT／Gemini 輸出的結構化 AC JSON（系統自動依題序、牌卡與正逆位核對對應）；重複匯入相同內容具冪等性，絕不覆寫首次評估或原始觀測紀錄。"}
          </p>
        </div>
        <button type="button" className="ghost-button compact-button" onClick={onClose}>關閉</button>
      </div>

      <div className="ac-json-actions-row">
        {!isGlobalMode ? (
          <>
            <button type="button" className="secondary-button compact-button" onClick={() => void copyGroupTemplate()}>
              {copiedTemplate ? `已複製本組 ${groupRecords.length} 題 JSON 模板` : `複製本組 ${groupRecords.length} 題 AC JSON 模板`}
            </button>
            <button type="button" className="secondary-button compact-button" disabled={groupAssessments.length === 0} onClick={handleExportGroup}>
              匯出本組 AC JSON（{groupAssessments.length}）
            </button>
          </>
        ) : null}
        <button type="button" className="ghost-button compact-button" onClick={handleExportAll}>
          匯出全部本機 AC JSON{isGlobalMode ? `（${groupAssessments.length}）` : ""}
        </button>
        <button
          type="button"
          className="ghost-button compact-button"
          disabled={syncingCloud}
          onClick={() => void handleSyncCloud()}
        >
          {syncingCloud ? "雲端同步中…" : "↻ 立即同步雲端"}
        </button>
        <label className="ac-file-upload-btn">
          <span>上傳 .json 檔</span>
          <input
            type="file"
            accept=".json,application/json"
            onChange={(event) => {
              handleFileUpload(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
      </div>

      {statusMessage ? <p className="status-message success" role="status">{statusMessage}</p> : null}

      <label className="ac-field">
        <span>貼上 AC JSON（支援評估陣列 `[...]` 或 `{`{ assessments: [...] }`}` 封裝格式）</span>
        <textarea
          rows={6}
          value={rawJson}
          placeholder='例如：[{"groupId":"GRP-20261205-1253","questionOrder":1,"evaluator":"chatgpt","coverageCode":"AC-P","limitationReasonCodes":["AR04"],"rationale":"..."}]'
          onChange={(event) => {
            setRawJson(event.target.value);
            setStatusMessage("");
          }}
        />
      </label>

      {preview ? (
        !preview.validJson ? (
          <p className="status-message error" role="alert">{preview.fatalError}</p>
        ) : (
          <div className="ac-import-preview">
            <div className="ac-import-preview-counts">
              <span>新增首評：<strong>{preview.counts.newInitial}</strong></span>
              <span>追加修訂：<strong>{preview.counts.appendRevision}</strong></span>
              <span>冪等略過：<strong>{preview.counts.duplicateSkipped}</strong></span>
              <span>驗證錯誤：<strong>{preview.counts.errors}</strong></span>
            </div>
            {preview.hasBlockingErrors ? (
              <p className="status-message error" role="alert">
                此批次包含 {preview.counts.errors} 筆核對或驗證錯誤，已阻擋整批寫入；請修正錯誤項目後重新貼上。
                {looksLikeMultiGroupOnSinglePage ? (
                  <>
                    {" "}若您上傳的是包含多個題組的「全部本機 AC JSON」，請前往{" "}
                    <a href="#/analytics/ac">AC 回答涵蓋分析</a> 點擊「AC JSON 批次匯入／匯出」一次匯入全庫。
                  </>
                ) : null}
              </p>
            ) : null}
            {!preview.hasBlockingErrors && preview.missingDirectionCount > 0 ? (
              <p className="status-message" role="status">
                注意：其中 {preview.missingDirectionCount} 筆未填寫十二大研究面向（<code>primaryResearchDirection</code> 為空），寫入後將歸入「未分類」。
              </p>
            ) : null}
            {!preview.hasBlockingErrors && preview.inheritedDirectionCount > 0 ? (
              <p className="status-message" role="status">
                其中 {preview.inheritedDirectionCount} 筆 JSON 未填研究面向，已自動繼承原始題組已登記之十二大研究面向。
              </p>
            ) : null}
            {!preview.hasBlockingErrors && preview.unverifiedCardCount > 0 ? (
              <p className="status-message" role="status">
                提示：其中 {preview.unverifiedCardCount} 筆為舊版或匯出相容格式（缺少 expectedCardName／expectedOrientation），尚未進行原始牌卡與正逆位核對。
              </p>
            ) : null}
            <ul className="ac-import-preview-list">
              {preview.items.map((item) => (
                <li key={item.index} className={`is-${item.status}`}>
                  <span>{item.resolvedSummary}</span>
                  {item.errors.length > 0 ? <small className="ac-err-txt">{item.errors.join("；")}</small> : null}
                  {item.warnings.length > 0 ? <small className="ac-warn-txt">{item.warnings.join("；")}</small> : null}
                </li>
              ))}
            </ul>
            <div className="ac-editor-actions">
              <button
                type="button"
                className="primary-button compact-button"
                disabled={preview.hasBlockingErrors || preview.counts.newInitial + preview.counts.appendRevision === 0}
                onClick={handleCommitImport}
              >
                {preview.hasBlockingErrors
                  ? `已阻擋寫入（${preview.counts.errors} 筆錯誤）`
                  : `確認寫入有效項目（${preview.counts.newInitial + preview.counts.appendRevision} 筆）`}
              </button>
            </div>
          </div>
        )
      ) : null}
    </section>
  );
}
