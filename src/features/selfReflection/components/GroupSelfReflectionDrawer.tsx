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

function formatRecordTypeLabel(type: string): string {
  if (type === "REALITY_VERIFICATION_SUPPLEMENT_ADDENDUM") return "現實驗證追加補遺";
  if (type === "SELF_REFLECTION_SUPPLEMENT_ADDENDUM") return "自我檢核追加補遺";
  if (type === "REALITY_VERIFICATION_SUPPLEMENT") return "現實驗證補充";
  return "自我檢核補充";
}

const UPDATED_SUMMARY_LABELS: Record<string, string> = {
  total: "總項",
  explicitRecord: "明確紀錄",
  unstable: "不穩定",
  contrary: "相反紀錄",
  verbalCommitmentOnly: "僅口頭承諾",
  insufficientData: "資料不足",
  unanswered: "未填寫",
  achieved: "能做到",
  partiallyAchieved: "部分",
  notAchieved: "未做到",
  uncertain: "不確定",
  reportedPresent: "有",
  reportedAbsent: "無",
  unknown: "不清楚",
};

function getCriterionResultTone(result: string): string {
  if (result === "能做到" || result === "有") return "is-ok";
  if (result === "不清楚" || result === "不確定" || result === "部分") return "is-self";
  if (result === "無" || result === "未做到") return "is-muted";
  return "is-ok";
}

function formatSummaryLine(summary: {
  total: number;
  achieved?: number;
  partiallyAchieved?: number;
  notAchieved?: number;
  uncertain?: number;
  reportedPresent?: number;
  reportedAbsent?: number;
  unknown?: number;
}): string {
  if (typeof summary.reportedPresent === "number") {
    const parts = [`有 ${summary.reportedPresent} / ${summary.total}`];
    if ((summary.reportedAbsent ?? 0) > 0) parts.push(`無 ${summary.reportedAbsent}`);
    if ((summary.unknown ?? 0) > 0) parts.push(`不清楚 ${summary.unknown}`);
    return parts.join(" · ");
  }
  const parts = [`能做到 ${summary.achieved ?? 0} / ${summary.total}`];
  if ((summary.partiallyAchieved ?? 0) > 0) parts.push(`部分 ${summary.partiallyAchieved}`);
  if ((summary.notAchieved ?? 0) > 0) parts.push(`未做到 ${summary.notAchieved}`);
  if ((summary.uncertain ?? 0) > 0) parts.push(`不確定 ${summary.uncertain}`);
  return parts.join(" · ");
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
            <strong>◎ 補充檢核紀錄（自我檢核／現實驗證）</strong>
            {latest ? (
              <>
                <span className="srf-pill is-dir">{formatRecordTypeLabel(latest.recordType)}</span>
                <span className="srf-pill is-posthoc">{latest.assessmentStage}</span>
                {!latest.independentlyVerified ? <span className="srf-pill is-muted">未獨立驗證</span> : null}
                {latest.researchDirection ? (
                  <span className="srf-pill is-self">{formatDirectionLabel(latest.researchDirection)}</span>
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
                <span>貼上 SELF_REFLECTION / REALITY_VERIFICATION 或其 _ADDENDUM JSON（追加式存於本機並隨完整備份匯出，絕不覆寫原始紀錄、AC 或時間窗口）</span>
                <textarea
                  rows={6}
                  value={rawJson}
                  placeholder={`{"relatedObservationId":"${groupId}","recordType":"REALITY_VERIFICATION_SUPPLEMENT",...}`}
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
                      <span className="srf-pill is-dir">{formatRecordTypeLabel(item.recordType)}</span>
                      <span className="srf-pill is-posthoc">{item.assessmentStage}</span>
                      <span className="srf-pill is-self">{item.dataSource}</span>
                      {!item.independentlyVerified ? <span className="srf-pill is-muted">未獨立驗證</span> : null}
                      {item.researchDirection ? (
                        <span className="srf-pill is-dir">主：{formatDirectionLabel(item.researchDirection)}</span>
                      ) : null}
                      {(item.secondaryResearchDirections ?? []).map((dir) => (
                        <span className="srf-pill is-muted" key={dir}>次：{dir}</span>
                      ))}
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

                  {item.criterionContent ? (
                    <div className="srf-criteria-box">
                      <div className="srf-criteria-head">
                        <h4>
                          追加補遺項目
                          {item.criterionOrder ? `（第 ${String(item.criterionOrder).padStart(2, "0")} 題）` : ""}
                        </h4>
                        {item.preserveOriginalRecord !== false ? (
                          <span className="srf-pill is-posthoc">保留原始紀錄（Append-Only）</span>
                        ) : null}
                      </div>
                      <div className="srf-addendum-delta">
                        <p>{item.criterionContent}</p>
                        <div className="srf-addendum-transition">
                          <span className="srf-pill is-muted">原紀錄：{item.originalResult || "—"}</span>
                          <span aria-hidden="true">→</span>
                          <span className="srf-pill is-self">追加補充：{item.supplementedResult || "—"}</span>
                        </div>
                        {item.additionalDetails ? (
                          <small className="srf-evidence-tag">補充細節：{item.additionalDetails}</small>
                        ) : null}
                      </div>
                      {item.updatedSummary ? (
                        <div className="srf-limits-list">
                          {Object.entries(item.updatedSummary).map(([key, count]) => (
                            <span className="srf-limit-tag" key={key}>
                              {UPDATED_SUMMARY_LABELS[key] ?? key}：{count}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {item.criteria.length > 0 ? (
                    <div className="srf-criteria-box">
                      <div className="srf-criteria-head">
                        <h4>{item.recordType.startsWith("REALITY_VERIFICATION") ? `現實行為檢核（${item.criteria.length} 項）` : `本人認知基準檢核（${item.criteria.length} 項）`}</h4>
                        {item.summary ? (
                          <span className="srf-pill is-ok">{formatSummaryLine(item.summary)}</span>
                        ) : null}
                      </div>
                      <div className="srf-criteria-grid">
                        {item.criteria.map((c) => (
                          <div className="srf-criterion-item" key={`${item.supplementId}-${c.questionOrder}`}>
                            <div>
                              <strong className="srf-criterion-num">{String(c.questionOrder).padStart(2, "0")}</strong>
                              <span>{c.content}</span>
                              {c.evidenceType ? <small className="srf-evidence-tag">{c.evidenceType}</small> : null}
                            </div>
                            <span className={`srf-pill ${getCriterionResultTone(c.result)}`}>{c.result || "—"}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {item.exploratoryFinding ? (
                    <div className="srf-scenario-box">
                      <div className="srf-criteria-head">
                        <h4>探索性發現：{item.exploratoryFinding.name}</h4>
                        <div className="srf-scenario-badges">
                          <span className="srf-pill is-posthoc">{item.exploratoryFinding.registrationSource}</span>
                          <span className="srf-pill is-self">{item.exploratoryFinding.status}</span>
                          {!item.exploratoryFinding.causalityEstablished ? <span className="srf-pill is-muted">未建立因果</span> : null}
                          {!item.exploratoryFinding.isFixedNConstruct ? <span className="srf-pill is-muted">非固定 N 構念</span> : null}
                        </div>
                      </div>
                      {item.exploratoryFinding.description ? (
                        <p className="srf-finding-desc">{item.exploratoryFinding.description}</p>
                      ) : null}
                      {item.alternativeExplanations && item.alternativeExplanations.length > 0 ? (
                        <div className="srf-limits-wrap">
                          <small>保留之競爭解釋（{item.alternativeExplanations.length} 項）：</small>
                          <div className="srf-limits-list">
                            {item.alternativeExplanations.map((exp) => (
                              <span className="srf-limit-tag" key={exp}>{exp}</span>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {((item.scenarioAssessment && item.scenarioAssessment.length > 0) || item.additionalScenario) ? (
                    <div className="srf-scenario-box">
                      <h4>競爭情境現實對照</h4>
                      {item.scenarioAssessment && item.scenarioAssessment.length > 0 ? (
                        <div className="srf-scenario-grid">
                          {item.scenarioAssessment.map((sc) => (
                            <div className="srf-scenario-item" key={`${item.supplementId}-${sc.scenarioId}`}>
                              <div>
                                <strong className="srf-criterion-num">{sc.scenarioId}</strong>
                                <span>{sc.scenarioName}</span>
                              </div>
                              <div className="srf-scenario-badges">
                                {sc.realityStatus ? <span className="srf-pill is-dir">{sc.realityStatus}</span> : null}
                                {sc.symbolicDiscrimination ? <span className="srf-pill is-muted">{sc.symbolicDiscrimination}</span> : null}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}
                      {item.additionalScenario ? (
                        <div className="srf-additional-scenario">
                          <div>
                            <strong className="srf-criterion-num">{item.additionalScenario.scenarioId}</strong>
                            <span>{item.additionalScenario.scenarioName}</span>
                          </div>
                          <div className="srf-scenario-badges">
                            <span className="srf-pill is-posthoc">{item.additionalScenario.registrationSource || "POST_HOC"}</span>
                            <span className="srf-pill is-self">{item.additionalScenario.status || "EXPLORATORY"}</span>
                            {!item.additionalScenario.causalityEstablished ? <span className="srf-pill is-muted">未建立因果</span> : null}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {(item.provisionalInterpretation || item.realityConclusion || item.handlingRecommendation || item.limitations.length > 0) ? (
                    <div className="srf-interp-box">
                      {item.provisionalInterpretation ? (
                        <div><strong>暫定詮釋：</strong>{item.provisionalInterpretation}</div>
                      ) : null}
                      {item.realityConclusion ? (
                        <div><strong>現實結論：</strong>{item.realityConclusion}</div>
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
