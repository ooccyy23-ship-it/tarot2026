import { useEffect, useMemo, useState } from "react";
import { buildRecordDetailHash } from "../../records/logic/tarotRecordNavigation";
import { RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE, type RntcResearchDirectionCode } from "../../answerCoverage/types/answerCoverage";
import {
  SELF_REFLECTION_CHANGED_EVENT,
  commitSelfReflectionJsonImport,
  deleteSelfReflectionSupplement,
  listSelfReflectionsForObservation,
  previewSelfReflectionJsonImport,
} from "../storage/selfReflectionStorage";

type Props = {
  groupId: string;
  observationCode?: string | null;
  returnHash: string;
};

function formatDateSlash(value: string): string {
  return value ? value.replace(/-/g, "/") : "";
}

function formatDirectionLabel(code: string | null): string {
  if (!code) return "";
  const label = RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[code as RntcResearchDirectionCode];
  return label ? `${code} ${label}` : code;
}

export function GroupSelfReflectionDrawer({ groupId, observationCode, returnHash }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [rawJson, setRawJson] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [items, setItems] = useState(() => listSelfReflectionsForObservation(groupId, observationCode));

  useEffect(() => {
    const refresh = () => setItems(listSelfReflectionsForObservation(groupId, observationCode));
    refresh();
    window.addEventListener(SELF_REFLECTION_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(SELF_REFLECTION_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [groupId, observationCode]);

  const allowedIds = useMemo(
    () => [groupId, observationCode ?? ""].filter(Boolean),
    [groupId, observationCode],
  );

  const preview = useMemo(() => {
    if (!rawJson.trim()) return null;
    return previewSelfReflectionJsonImport(rawJson, allowedIds);
  }, [allowedIds, rawJson]);

  const handleCommit = () => {
    if (!preview || !preview.valid || preview.newCount === 0) return;
    const outcome = commitSelfReflectionJsonImport(preview);
    setStatusMessage(
      `已歸檔 ${outcome.added} 筆自我檢核補充紀錄${outcome.duplicateSkipped > 0 ? `（略過重複 ${outcome.duplicateSkipped} 筆）` : ""}。`,
    );
    setRawJson("");
    setImportOpen(false);
    setExpanded(true);
  };

  const handleDelete = (supplementId: string) => {
    if (!window.confirm("確定要從本機移除這筆自我檢核補充紀錄嗎？（不會影響原始抽牌與 AC 紀錄）")) return;
    deleteSelfReflectionSupplement(supplementId);
  };

  const latest = items[0];

  return (
    <section className="panel srf-drawer" aria-label="自我檢核補充紀錄">
      <div className="srf-drawer-bar">
        <button
          type="button"
          className="srf-drawer-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          <div className="srf-drawer-title">
            <strong>◎ 自我檢核補充紀錄（SELF_REFLECTION_SUPPLEMENT）</strong>
            {latest ? (
              <>
                <span className="srf-pill is-posthoc">{latest.assessmentStage}</span>
                <span className="srf-pill is-self">本人自陳</span>
                {!latest.independentlyVerified ? <span className="srf-pill is-muted">未獨立驗證</span> : null}
                {latest.researchDirection ? (
                  <span className="srf-pill is-dir">{formatDirectionLabel(latest.researchDirection)}</span>
                ) : null}
              </>
            ) : (
              <span className="srf-pill is-muted">尚無補充紀錄</span>
            )}
          </div>
          <span className="srf-drawer-meta">
            {items.length > 0 ? `已歸檔 ${items.length} 筆 · ${formatDateSlash(latest.assessmentDate)}` : "預設收合"}
            {" "}
            {expanded ? "收合 ▴" : "展開 ▾"}
          </span>
        </button>

        <button
          type="button"
          className="compact-button secondary-button"
          onClick={() => {
            setExpanded(true);
            setImportOpen((value) => !value);
            setStatusMessage("");
          }}
        >
          {importOpen ? "關閉貼上" : "+ 貼上補充 JSON"}
        </button>
      </div>

      {expanded ? (
        <div className="srf-drawer-body">
          {statusMessage ? <p className="status-message success" role="status">{statusMessage}</p> : null}

          {importOpen ? (
            <div className="srf-import-box">
              <label className="ac-field">
                <span>貼上 SELF_REFLECTION_SUPPLEMENT JSON（僅存於本機並隨完整 JSON 備份匯出，絕不修改原始 AC 與時間窗口）</span>
                <textarea
                  rows={6}
                  value={rawJson}
                  placeholder={`{"relatedObservationId":"${groupId}","recordType":"SELF_REFLECTION_SUPPLEMENT",...}`}
                  onChange={(event) => {
                    setRawJson(event.target.value);
                    setStatusMessage("");
                  }}
                />
              </label>
              {preview ? (
                !preview.valid ? (
                  <div className="status-message error" role="alert">
                    {preview.errors.join("；")}
                  </div>
                ) : (
                  <div className="srf-preview-bar">
                    <span>
                      驗證通過：可新增 <strong>{preview.newCount}</strong> 筆
                      {preview.duplicateCount > 0 ? ` · 冪等略過 ${preview.duplicateCount} 筆` : ""}
                    </span>
                    <button
                      type="button"
                      className="primary-button compact-button"
                      disabled={preview.newCount === 0}
                      onClick={handleCommit}
                    >
                      確認歸檔（{preview.newCount} 筆）
                    </button>
                  </div>
                )
              ) : null}
            </div>
          ) : null}

          {items.length === 0 ? (
            <p className="ac-dash-empty-note">
              目前尚無此觀測的自我檢核補充紀錄。點擊右上角「+ 貼上補充 JSON」即可歸檔（不影響原始 AC 評分與時間窗口）。
            </p>
          ) : (
            <div className="srf-list">
              {items.map((item) => (
                <article className="srf-card" key={item.supplementId}>
                  <div className="srf-card-head">
                    <div className="srf-card-pills">
                      <strong>檢核日期：{formatDateSlash(item.assessmentDate)}</strong>
                      <span className="srf-pill is-posthoc">{item.assessmentStage}</span>
                      <span className="srf-pill is-self">{item.dataSource}</span>
                      {!item.independentlyVerified ? <span className="srf-pill is-muted">未獨立驗證</span> : null}
                      {item.researchDirection ? (
                        <span className="srf-pill is-dir">{formatDirectionLabel(item.researchDirection)}</span>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="ghost-button compact-button"
                      onClick={() => handleDelete(item.supplementId)}
                    >
                      移除
                    </button>
                  </div>

                  {(item.window || item.originalAC) ? (
                    <div className="srf-meta-strip">
                      {item.window ? (
                        <div className="srf-meta-card">
                          <small>對應時間窗口（唯讀快照 · {item.window.modified ? "已修改" : "未修改"}）</small>
                          <strong>
                            Window {item.window.number}｜{formatDateSlash(item.window.startDate)} – {formatDateSlash(item.window.endDate)}
                          </strong>
                          {item.window.status ? <span className="srf-pill is-self">{item.window.status}</span> : null}
                        </div>
                      ) : null}
                      {item.originalAC ? (
                        <div className="srf-meta-card">
                          <small>原始 AC 評分快照（唯讀鎖定 · {item.originalAC.modified ? "已修改" : "未修改"}）</small>
                          <strong>
                            AC-F {item.originalAC["AC-F"]} · AC-P {item.originalAC["AC-P"]} · AC-N {item.originalAC["AC-N"]}
                            {item.originalAC.fullCoverageRate !== null
                              ? `（完整率 ${(item.originalAC.fullCoverageRate * 100).toFixed(1)}%）`
                              : ""}
                          </strong>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="srf-criteria-box">
                    <div className="srf-criteria-head">
                      <h4>本人認知基準檢核（{item.criteria.length} 項）</h4>
                      {item.summary ? (
                        <span className="srf-pill is-ok">
                          能做到 {item.summary.achieved} / {item.summary.total}
                          {item.summary.partiallyAchieved > 0 ? ` · 部分 ${item.summary.partiallyAchieved}` : ""}
                          {item.summary.notAchieved > 0 ? ` · 未做到 ${item.summary.notAchieved}` : ""}
                          {item.summary.uncertain > 0 ? ` · 不確定 ${item.summary.uncertain}` : ""}
                        </span>
                      ) : null}
                    </div>
                    <div className="srf-criteria-grid">
                      {item.criteria.map((c) => (
                        <div className="srf-criterion-item" key={`${item.supplementId}-${c.questionOrder}`}>
                          <span>
                            <strong className="srf-criterion-num">{String(c.questionOrder).padStart(2, "0")}</strong>
                            {c.content}
                          </span>
                          <span className="srf-pill is-ok">{c.result || "—"}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {(item.provisionalInterpretation || item.handlingRecommendation || item.limitations.length > 0) ? (
                    <div className="srf-interp-box">
                      {item.provisionalInterpretation ? (
                        <div><strong>暫定詮釋：</strong>{item.provisionalInterpretation}</div>
                      ) : null}
                      {item.handlingRecommendation ? (
                        <div><strong>處理建議：</strong>{item.handlingRecommendation}</div>
                      ) : null}
                      {item.limitations.length > 0 ? (
                        <div className="srf-limits-wrap">
                          <small>研究限制（{item.limitations.length} 項）：</small>
                          <div className="srf-limits-list">
                            {item.limitations.map((limit) => (
                              <span className="srf-limit-tag" key={limit}>{limit}</span>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="srf-card-foot">
                    {item.relatedObservations.length > 0 ? (
                      <div className="srf-related-links">
                        <span>關聯觀測：</span>
                        {item.relatedObservations.map((obsId) => (
                          <a
                            key={obsId}
                            className="srf-link-chip"
                            href={buildRecordDetailHash(obsId, returnHash)}
                          >
                            {obsId} →
                          </a>
                        ))}
                      </div>
                    ) : <span />}
                    <small className="srf-guard-note">僅存本機私人備份區，不進公開 Git、不影響 AC 與 T 模型統計</small>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
