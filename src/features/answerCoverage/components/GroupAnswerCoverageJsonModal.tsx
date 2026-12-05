import { useMemo, useState } from "react";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import { AC_RULE_VERSION, type AnswerCoverageAssessment } from "../types/answerCoverage";
import { resolveReadOnlyFunctionalRole } from "../logic/answerCoverageValidation";
import {
  commitAnswerCoverageJsonImport,
  downloadAnswerCoverageJson,
  previewAnswerCoverageJsonImport,
} from "../logic/answerCoverageJson";
import { listAnswerCoverageAssessments } from "../storage/answerCoverageStorage";

type Props = {
  open: boolean;
  groupRecords: ReadonlyArray<ParsedTarotRecord>;
  groupAssessments: ReadonlyArray<AnswerCoverageAssessment>;
  onClose: () => void;
  onImported: () => void;
};

export function GroupAnswerCoverageJsonModal({
  open,
  groupRecords,
  groupAssessments,
  onClose,
  onImported,
}: Props) {
  const [rawJson, setRawJson] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [copiedTemplate, setCopiedTemplate] = useState(false);

  const preview = useMemo(() => {
    if (!rawJson.trim()) return null;
    return previewAnswerCoverageJsonImport(rawJson, groupRecords);
  }, [groupRecords, rawJson]);

  if (!open) return null;

  const first = groupRecords[0];
  const groupId = first?.groupId ?? "group";

  const copyGroupTemplate = async () => {
    const isArchived = Boolean(first?.archiveSetId);
    const template = {
      schemaVersion: 1,
      app: "tarot2026",
      exportType: "answer_coverage_assessments",
      ruleVersion: AC_RULE_VERSION,
      assessments: groupRecords.map((rec) => ({
        observationId: rec.observationCode ?? rec.groupId,
        recordId: rec.id,
        groupId: rec.groupId,
        questionOrder: rec.questionOrder,
        archiveSetId: rec.archiveSetId ?? null,
        functionalRole: resolveReadOnlyFunctionalRole(rec.questionText, rec.recordType === "open_observation"),
        postHocFunctionalRole: null,
        primaryResearchDirection: null,
        secondaryResearchDirections: [],
        researchDirectionCodingSource: isArchived ? "POST_HOC" : "PRE_REGISTERED",
        coverageCode: rec.recordType === "open_observation" ? "AC-X" : "AC-P",
        answeredContent: "",
        unansweredContent: "",
        limitationReasonCodes: rec.recordType === "open_observation" ? [] : ["AR04"],
        rationale: "請填入具體判定理由與研究限制",
        verificationContent: "",
        handlingRecommendation: "",
        reviewStatus: "INITIAL",
        assessmentStage: isArchived ? "POST_HOC" : "STANDARD_NEW_OBSERVATION",
        evaluator: "chatgpt",
        evaluatorModelLabel: "",
        ruleVersion: AC_RULE_VERSION,
      })),
    };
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
    if (!preview || !preview.validJson) return;
    const result = commitAnswerCoverageJsonImport(preview);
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
          <h3>回答涵蓋（AC）JSON 批次匯入與匯出</h3>
          <p>支援貼上 ChatGPT 或 Gemini 輸出的結構化 AC JSON；重複匯入相同內容具冪等性，絕不覆寫首次評估或原始觀測紀錄。</p>
        </div>
        <button type="button" className="ghost-button compact-button" onClick={onClose}>關閉</button>
      </div>

      <div className="ac-json-actions-row">
        <button type="button" className="secondary-button compact-button" onClick={() => void copyGroupTemplate()}>
          {copiedTemplate ? "已複製本組 5 題 JSON 模板" : "複製本組 AC JSON 模板"}
        </button>
        <button type="button" className="secondary-button compact-button" disabled={groupAssessments.length === 0} onClick={handleExportGroup}>
          匯出本組 AC JSON（{groupAssessments.length}）
        </button>
        <button type="button" className="ghost-button compact-button" onClick={handleExportAll}>
          匯出全部本機 AC JSON
        </button>
        <label className="ac-file-upload-btn">
          <span>上傳 .json 檔</span>
          <input
            type="file"
            accept=".json,application/json"
            onChange={(event) => handleFileUpload(event.target.files?.[0])}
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
                disabled={preview.counts.newInitial + preview.counts.appendRevision === 0}
                onClick={handleCommitImport}
              >
                確認寫入有效項目（{preview.counts.newInitial + preview.counts.appendRevision} 筆）
              </button>
            </div>
          </div>
        )
      ) : null}
    </section>
  );
}
