import { useMemo, useState } from "react";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import {
  AC_RULE_VERSION,
  ANSWER_COVERAGE_CODES,
  ANSWER_COVERAGE_EVALUATORS,
  ANSWER_COVERAGE_EVALUATOR_LABELS,
  ANSWER_COVERAGE_META,
  ANSWER_COVERAGE_REVIEW_STATUSES,
  ANSWER_COVERAGE_REVIEW_STATUS_LABELS,
  ANSWER_LIMITATION_REASON_CODES,
  ANSWER_LIMITATION_REASON_LABELS,
  RNTC_FUNCTIONAL_ROLES,
  RNTC_RESEARCH_DIRECTIONS,
  RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE,
  type AnswerCoverageAssessment,
  type AnswerCoverageAssessmentStage,
  type AnswerCoverageCode,
  type AnswerCoverageEvaluator,
  type AnswerCoverageReviewStatus,
  type AnswerLimitationReasonCode,
  type RntcFunctionalRoleCode,
  type RntcResearchDirectionCode,
} from "../types/answerCoverage";
import {
  CODES_DISALLOWING_AR,
  resolveReadOnlyFunctionalRole,
  validateAnswerCoverageDraft,
} from "../logic/answerCoverageValidation";
import {
  appendAnswerCoverageAssessmentWithGovernance,
  getEvaluatorChainForSlot,
} from "../storage/answerCoverageStorage";

type Props = {
  record: ParsedTarotRecord;
  assessments: ReadonlyArray<AnswerCoverageAssessment>;
  onSaved?: () => void;
};

type FormState = {
  coverageCode: AnswerCoverageCode;
  answeredContent: string;
  unansweredContent: string;
  limitationReasonCodes: AnswerLimitationReasonCode[];
  rationale: string;
  verificationContent: string;
  handlingRecommendation: string;
  reviewStatus: AnswerCoverageReviewStatus;
  postHocFunctionalRole: Exclude<RntcFunctionalRoleCode, "UNSPECIFIED"> | "";
  primaryResearchDirection: RntcResearchDirectionCode | "";
  secondaryResearchDirections: RntcResearchDirectionCode[];
  researchDirectionCodingSource: "PRE_REGISTERED" | "POST_HOC";
  assessmentStage: AnswerCoverageAssessmentStage;
  evaluatorModelLabel: string;
  revisionNote: string;
};

function createEmptyForm(
  record: ParsedTarotRecord,
  isArchived: boolean,
  isOpenObservation: boolean,
): FormState {
  const recPrimary = (record.primaryResearchDirection ?? "") as RntcResearchDirectionCode | "";
  const recSecondary = [...new Set(
    (record.secondaryResearchDirections ?? []).filter((code): code is RntcResearchDirectionCode => Boolean(code) && code !== recPrimary),
  )].sort();
  return {
    coverageCode: isOpenObservation ? "AC-X" : "AC-P",
    answeredContent: "",
    unansweredContent: "",
    limitationReasonCodes: [],
    rationale: "",
    verificationContent: "",
    handlingRecommendation: "",
    reviewStatus: "INITIAL",
    postHocFunctionalRole: "",
    primaryResearchDirection: recPrimary,
    secondaryResearchDirections: recSecondary,
    researchDirectionCodingSource: isArchived
      ? "POST_HOC"
      : (record.researchDirectionCodingSource ?? "PRE_REGISTERED"),
    assessmentStage: isArchived ? "POST_HOC" : "STANDARD_NEW_OBSERVATION",
    evaluatorModelLabel: "",
    revisionNote: "",
  };
}

function createRevisionFormFrom(latest: AnswerCoverageAssessment): FormState {
  return {
    coverageCode: latest.coverageCode,
    answeredContent: latest.answeredContent,
    unansweredContent: latest.unansweredContent,
    limitationReasonCodes: [...latest.limitationReasonCodes],
    rationale: latest.rationale,
    verificationContent: latest.verificationContent,
    handlingRecommendation: latest.handlingRecommendation,
    reviewStatus: "REVISED",
    postHocFunctionalRole: latest.postHocFunctionalRole ?? "",
    primaryResearchDirection: latest.primaryResearchDirection ?? "",
    secondaryResearchDirections: [...latest.secondaryResearchDirections],
    researchDirectionCodingSource: latest.researchDirectionCodingSource ?? (latest.archiveSetId ? "POST_HOC" : "PRE_REGISTERED"),
    assessmentStage: latest.assessmentStage,
    evaluatorModelLabel: latest.evaluatorModelLabel ?? "",
    revisionNote: "",
  };
}

export function CardAnswerCoveragePanel({ record, assessments, onSaved }: Props) {
  const archiveSetId = record.archiveSetId ?? null;
  const isArchived = Boolean(archiveSetId);
  const isOpenObservation = record.recordType === "open_observation";
  const readOnlyFunctionalRole = useMemo(
    () => resolveReadOnlyFunctionalRole(record.questionText, isOpenObservation),
    [isOpenObservation, record.questionText],
  );

  const [expanded, setExpanded] = useState(false);
  const [activeEvaluator, setActiveEvaluator] = useState<AnswerCoverageEvaluator>("chatgpt");
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [form, setForm] = useState<FormState>(() => createEmptyForm(record, isArchived, isOpenObservation));
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [feedback, setFeedback] = useState("");

  const chainsByEvaluator = useMemo(() => {
    const map: Record<AnswerCoverageEvaluator, AnswerCoverageAssessment[]> = {
      chatgpt: getEvaluatorChainForSlot(assessments, record.id, archiveSetId, "chatgpt"),
      gemini: getEvaluatorChainForSlot(assessments, record.id, archiveSetId, "gemini"),
      human: getEvaluatorChainForSlot(assessments, record.id, archiveSetId, "human"),
    };
    return map;
  }, [archiveSetId, assessments, record.id]);

  const activeChain = chainsByEvaluator[activeEvaluator];
  const initialAssessment = activeChain.find((item) => item.isInitialAssessment) ?? activeChain[0] ?? null;
  const latestAssessment = activeChain.length > 0 ? activeChain[activeChain.length - 1] : null;
  const arDisallowed = CODES_DISALLOWING_AR.has(form.coverageCode);

  const startEditor = () => {
    setFormErrors([]);
    setFeedback("");
    setForm(latestAssessment ? createRevisionFormFrom(latestAssessment) : createEmptyForm(record, isArchived, isOpenObservation));
    setEditing(true);
  };

  const handleEvaluatorSwitch = (nextEvaluator: AnswerCoverageEvaluator) => {
    setActiveEvaluator(nextEvaluator);
    setEditing(false);
    setShowHistory(false);
    setFormErrors([]);
    setFeedback("");
  };

  const toggleReason = (code: AnswerLimitationReasonCode) => {
    if (arDisallowed) return;
    setForm((current) => {
      const exists = current.limitationReasonCodes.includes(code);
      return {
        ...current,
        limitationReasonCodes: exists
          ? current.limitationReasonCodes.filter((item) => item !== code)
          : [...current.limitationReasonCodes, code].sort(),
      };
    });
  };

  const toggleSecondaryDirection = (code: RntcResearchDirectionCode) => {
    if (code === form.primaryResearchDirection) return;
    setForm((current) => {
      const exists = current.secondaryResearchDirections.includes(code);
      return {
        ...current,
        secondaryResearchDirections: exists
          ? current.secondaryResearchDirections.filter((item) => item !== code)
          : [...current.secondaryResearchDirections, code].sort(),
      };
    });
  };

  const handleSave = async () => {
    const draft = {
      observationId: record.observationCode ?? record.groupId,
      recordId: record.id,
      groupId: record.groupId,
      questionOrder: record.questionOrder,
      archiveSetId,
      functionalRole: readOnlyFunctionalRole,
      postHocFunctionalRole: form.postHocFunctionalRole || null,
      primaryResearchDirection: form.primaryResearchDirection || null,
      secondaryResearchDirections: form.secondaryResearchDirections,
      researchDirectionCodingSource:
        form.primaryResearchDirection || form.secondaryResearchDirections.length > 0
          ? (isArchived ? ("POST_HOC" as const) : form.researchDirectionCodingSource)
          : null,
      coverageCode: form.coverageCode,
      answeredContent: form.answeredContent,
      unansweredContent: form.unansweredContent,
      limitationReasonCodes: arDisallowed ? [] : form.limitationReasonCodes,
      rationale: form.rationale,
      verificationContent: form.verificationContent,
      handlingRecommendation: form.handlingRecommendation,
      reviewStatus: latestAssessment ? form.reviewStatus : "INITIAL",
      originalRegistrationQualification: (readOnlyFunctionalRole !== "UNSPECIFIED" ? "PRE_REGISTERED" : "UNKNOWN") as
        | "PRE_REGISTERED"
        | "UNKNOWN",
      assessmentStage: isArchived ? ("POST_HOC" as const) : form.assessmentStage,
      evaluator: activeEvaluator,
      evaluatorModelLabel: form.evaluatorModelLabel,
      ruleVersion: AC_RULE_VERSION,
      revisionNote: latestAssessment ? form.revisionNote : undefined,
    };

    const validation = validateAnswerCoverageDraft(draft);
    if (!validation.valid) {
      setFormErrors(validation.errors);
      return;
    }

    try {
      const outcome = await appendAnswerCoverageAssessmentWithGovernance(draft);
      if (outcome.status === "conflict_blocked" || outcome.status === "head_uninitialized_blocked") {
        setFormErrors([outcome.message]);
        return;
      }
      if (outcome.status === "queued_offline_pending") {
        setFormErrors([`目前離線或未授權，已暫存至待提交佇列（尚未寫入正式 AC 鏈）：${outcome.message}`]);
        return;
      }
      setFormErrors([]);
      setEditing(false);
      if (outcome.status === "exact_resend_skipped") {
        setFeedback("內容與既有評估完全一致，已依冪等原則略過，不產生重複修訂版。");
      } else if (outcome.assessment.isInitialAssessment) {
        setFeedback(`已透過交易建立 ${ANSWER_COVERAGE_EVALUATOR_LABELS[activeEvaluator]} 首次評估（v1）。`);
      } else {
        setFeedback(`已透過交易追加 ${ANSWER_COVERAGE_EVALUATOR_LABELS[activeEvaluator]} 修訂版（v${outcome.assessment.revisionNumber}），首次評估 v1 維持原樣保留。`);
      }
      onSaved?.();
    } catch (reason) {
      setFormErrors([reason instanceof Error ? reason.message : "無法儲存 AC 評估。"]);
    }
  };

  return (
    <div className={`ac-card-panel${expanded ? " is-expanded" : ""}`}>
      <div className="ac-card-summary-bar">
        <div className="ac-card-summary-badges">
          <span className="ac-card-summary-label">AC 涵蓋評估</span>
          {(["chatgpt", "gemini"] as const).map((ev) => {
            const chain = chainsByEvaluator[ev];
            const latest = chain.length > 0 ? chain[chain.length - 1] : null;
            return latest ? (
              <span key={ev} className={`ac-code-chip is-${ANSWER_COVERAGE_META[latest.coverageCode].tone}`}>
                {ANSWER_COVERAGE_EVALUATOR_LABELS[ev]}：{latest.coverageCode}
                <small>v{latest.revisionNumber}</small>
              </span>
            ) : (
              <span key={ev} className="ac-code-chip is-unassessed">
                {ANSWER_COVERAGE_EVALUATOR_LABELS[ev]}：未評估
              </span>
            );
          })}
          {chainsByEvaluator.human.length > 0 ? (
            <span className={`ac-code-chip is-${ANSWER_COVERAGE_META[chainsByEvaluator.human[chainsByEvaluator.human.length - 1].coverageCode].tone}`}>
              人工：{chainsByEvaluator.human[chainsByEvaluator.human.length - 1].coverageCode}
              <small>v{chainsByEvaluator.human[chainsByEvaluator.human.length - 1].revisionNumber}</small>
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className="ac-panel-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "收合 AC" : "展開 AC 評估"}
        </button>
      </div>

      {expanded ? (
        <div className="ac-card-body">
          <div className="ac-card-toolbar">
            <div className="obs-cmp-tabs" role="tablist" aria-label="選擇 AC 評估者">
              {ANSWER_COVERAGE_EVALUATORS.map((ev) => {
                const count = chainsByEvaluator[ev].length;
                return (
                  <button
                    key={ev}
                    type="button"
                    role="tab"
                    aria-selected={activeEvaluator === ev}
                    className={`obs-cmp-tab-btn${activeEvaluator === ev ? " is-active" : ""}`}
                    onClick={() => handleEvaluatorSwitch(ev)}
                  >
                    {ANSWER_COVERAGE_EVALUATOR_LABELS[ev]}
                    {count > 0 ? ` (v${count})` : ""}
                  </button>
                );
              })}
            </div>
            {!editing ? (
              <button type="button" className="ac-action-btn" onClick={startEditor}>
                {latestAssessment ? "追加修訂（保留首評）" : "建立首次評估（v1）"}
              </button>
            ) : null}
          </div>

          {feedback ? <p className="ac-inline-feedback" role="status">{feedback}</p> : null}

          {editing ? (
            <div className="ac-editor-form">
              <div className="ac-editor-meta-note">
                <span>
                  模式：<strong>{latestAssessment ? `追加修訂 v${latestAssessment.revisionNumber + 1}（不覆寫 v1）` : "建立首次評估 v1"}</strong>
                </span>
                <span>唯讀原始功能位：<code>{readOnlyFunctionalRole}</code></span>
                <span>規則版本：<code>{AC_RULE_VERSION}</code></span>
              </div>

              {formErrors.length > 0 ? (
                <ul className="ac-error-list" role="alert">
                  {formErrors.map((err) => <li key={err}>{err}</li>)}
                </ul>
              ) : null}

              <div className="ac-form-grid-2">
                <label className="ac-field">
                  <span>回答涵蓋程度代碼 *</span>
                  <select
                    value={form.coverageCode}
                    onChange={(event) => {
                      const nextCode = event.target.value as AnswerCoverageCode;
                      setForm((current) => ({
                        ...current,
                        coverageCode: nextCode,
                        limitationReasonCodes: CODES_DISALLOWING_AR.has(nextCode) ? [] : current.limitationReasonCodes,
                      }));
                    }}
                  >
                    {ANSWER_COVERAGE_CODES.map((code) => (
                      <option key={code} value={code}>
                        {code}｜{ANSWER_COVERAGE_META[code].label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="ac-field">
                  <span>AC 評估階段（不改動原始觀測資格）</span>
                  <select
                    value={isArchived ? "POST_HOC" : form.assessmentStage}
                    disabled={isArchived}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, assessmentStage: event.target.value as AnswerCoverageAssessmentStage }))
                    }
                  >
                    <option value="STANDARD_NEW_OBSERVATION">標準新觀測評估</option>
                    <option value="POST_HOC">POST_HOC（歷史資料補評）</option>
                  </select>
                </label>

                <label className="ac-field">
                  <span>主要研究面向（十二大面向，不得依牌面反推）</span>
                  <select
                    value={form.primaryResearchDirection}
                    onChange={(event) => {
                      const nextPrimary = event.target.value as RntcResearchDirectionCode | "";
                      setForm((current) => ({
                        ...current,
                        primaryResearchDirection: nextPrimary,
                        secondaryResearchDirections: current.secondaryResearchDirections.filter((c) => c !== nextPrimary),
                      }));
                    }}
                  >
                    <option value="">未指定</option>
                    {RNTC_RESEARCH_DIRECTIONS.map((dir) => (
                      <option key={dir.code} value={dir.code}>{dir.label}（{dir.focus}）</option>
                    ))}
                  </select>
                </label>

                <label className="ac-field">
                  <span>歷史補充功能位（選填，另存不覆寫原位）</span>
                  <select
                    value={form.postHocFunctionalRole}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        postHocFunctionalRole: event.target.value as Exclude<RntcFunctionalRoleCode, "UNSPECIFIED"> | "",
                      }))
                    }
                  >
                    <option value="">無須補充</option>
                    {RNTC_FUNCTIONAL_ROLES.filter((r) => r !== "UNSPECIFIED").map((role) => (
                      <option key={role} value={role}>{role}（事後補充）</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="ac-field">
                <span>
                  限制原因代碼（AR01–AR10）
                  <small>
                    {arDisallowed
                      ? "｜AC-F／AC-X 原則上不填 AR 代碼，請於判定理由說明必要限制"
                      : "｜AC-P／AC-N／AC-U 至少須勾選 1 項"}
                  </small>
                </span>
                <div className={`ac-reason-grid${arDisallowed ? " is-disabled" : ""}`}>
                  {ANSWER_LIMITATION_REASON_CODES.map((code) => {
                    const checked = form.limitationReasonCodes.includes(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        disabled={arDisallowed}
                        className={`ac-reason-chip${checked ? " is-selected" : ""}`}
                        onClick={() => toggleReason(code)}
                      >
                        <b>{code}</b> {ANSWER_LIMITATION_REASON_LABELS[code]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="ac-field">
                <span>次要研究面向（可複選，歷史補充分類將標記 POST_HOC）</span>
                <div className="ac-reason-grid">
                  {RNTC_RESEARCH_DIRECTIONS.map((dir) => {
                    const disabled = dir.code === form.primaryResearchDirection;
                    const checked = form.secondaryResearchDirections.includes(dir.code);
                    return (
                      <button
                        key={dir.code}
                        type="button"
                        disabled={disabled}
                        className={`ac-reason-chip${checked ? " is-selected" : ""}`}
                        onClick={() => toggleSecondaryDirection(dir.code)}
                      >
                        {dir.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="ac-form-grid-2">
                <label className="ac-field">
                  <span>已回答內容</span>
                  <textarea
                    rows={2}
                    value={form.answeredContent}
                    placeholder="合法象徵解讀中已涵蓋原提問的具體部分…"
                    onChange={(event) => setForm((current) => ({ ...current, answeredContent: event.target.value }))}
                  />
                </label>
                <label className="ac-field">
                  <span>未回答內容</span>
                  <textarea
                    rows={2}
                    value={form.unansweredContent}
                    placeholder="原提問中未能涵蓋或超出工具辨識力之部分…"
                    onChange={(event) => setForm((current) => ({ ...current, unansweredContent: event.target.value }))}
                  />
                </label>
              </div>

              <label className="ac-field">
                <span>判定理由 *</span>
                <textarea
                  rows={2}
                  value={form.rationale}
                  placeholder="說明為何判定此涵蓋等級與必要研究限制…"
                  onChange={(event) => setForm((current) => ({ ...current, rationale: event.target.value }))}
                />
              </label>

              <div className="ac-form-grid-2">
                <label className="ac-field">
                  <span>現實驗證條件（verificationContent）</span>
                  <input
                    type="text"
                    value={form.verificationContent}
                    placeholder="若需外部事件確認，填入可核對之現實條件…"
                    onChange={(event) => setForm((current) => ({ ...current, verificationContent: event.target.value }))}
                  />
                </label>
                <label className="ac-field">
                  <span>處理建議（handlingRecommendation）</span>
                  <input
                    type="text"
                    value={form.handlingRecommendation}
                    placeholder="例如：保留 DIS-U、拆題再觀測或改由現實行動判定…"
                    onChange={(event) => setForm((current) => ({ ...current, handlingRecommendation: event.target.value }))}
                  />
                </label>
              </div>

              <div className="ac-form-grid-2">
                <label className="ac-field">
                  <span>評估狀態（reviewStatus）</span>
                  <select
                    value={latestAssessment ? form.reviewStatus : "INITIAL"}
                    disabled={!latestAssessment}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, reviewStatus: event.target.value as AnswerCoverageReviewStatus }))
                    }
                  >
                    {ANSWER_COVERAGE_REVIEW_STATUSES.map((st) => (
                      <option key={st} value={st}>{ANSWER_COVERAGE_REVIEW_STATUS_LABELS[st]}（{st}）</option>
                    ))}
                  </select>
                </label>
                <label className="ac-field">
                  <span>模型／版本備註（選填）</span>
                  <input
                    type="text"
                    value={form.evaluatorModelLabel}
                    placeholder="例：GPT-5.2 / Gemini 2.5 Pro"
                    onChange={(event) => setForm((current) => ({ ...current, evaluatorModelLabel: event.target.value }))}
                  />
                </label>
              </div>

              {latestAssessment ? (
                <label className="ac-field">
                  <span>本次修訂說明（將追加為 v{latestAssessment.revisionNumber + 1}）</span>
                  <input
                    type="text"
                    value={form.revisionNote}
                    placeholder="說明為何追加修訂，首次評估 v1 將原樣保存…"
                    onChange={(event) => setForm((current) => ({ ...current, revisionNote: event.target.value }))}
                  />
                </label>
              ) : null}

              <div className="ac-editor-actions">
                <button type="button" className="primary-button compact-button" onClick={handleSave}>
                  {latestAssessment ? `儲存追加修訂（v${latestAssessment.revisionNumber + 1}）` : "儲存首次評估（v1）"}
                </button>
                <button
                  type="button"
                  className="ghost-button compact-button"
                  onClick={() => {
                    setEditing(false);
                    setFormErrors([]);
                  }}
                >
                  取消
                </button>
              </div>
            </div>
          ) : !latestAssessment ? (
            <p className="ac-empty-note">
              {ANSWER_COVERAGE_EVALUATOR_LABELS[activeEvaluator]} 尚未對此牌位建立回答涵蓋評估（目前狀態：<strong>未評估</strong>，不會自動判定為 AC-N）。
            </p>
          ) : (
            <div className="ac-detail-view">
              <div className="ac-detail-meta">
                <span className={`ac-code-chip is-${ANSWER_COVERAGE_META[latestAssessment.coverageCode].tone}`}>
                  {latestAssessment.coverageCode}｜{ANSWER_COVERAGE_META[latestAssessment.coverageCode].label}
                </span>
                <span className="ac-meta-pill">v{latestAssessment.revisionNumber}{latestAssessment.isInitialAssessment ? " 首評" : " 修訂"}</span>
                <span className="ac-meta-pill">{ANSWER_COVERAGE_REVIEW_STATUS_LABELS[latestAssessment.reviewStatus]}</span>
                <span className="ac-meta-pill">{latestAssessment.ruleVersion}</span>
                {latestAssessment.assessmentStage === "POST_HOC" ? (
                  <span className="ac-meta-pill is-posthoc">POST_HOC 歷史補評</span>
                ) : (
                  <span className="ac-meta-pill">標準新觀測評估</span>
                )}
                <span className="ac-meta-pill">原功能位：{latestAssessment.functionalRole}</span>
                {latestAssessment.postHocFunctionalRole ? (
                  <span className="ac-meta-pill is-posthoc">事後補充位：{latestAssessment.postHocFunctionalRole}</span>
                ) : null}
              </div>

              {latestAssessment.primaryResearchDirection || latestAssessment.secondaryResearchDirections.length > 0 ? (
                <div className="ac-direction-line">
                  <span>研究面向：</span>
                  {latestAssessment.primaryResearchDirection ? (
                    <strong>主｜{latestAssessment.primaryResearchDirection} {RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[latestAssessment.primaryResearchDirection]}</strong>
                  ) : null}
                  {latestAssessment.secondaryResearchDirections.map((code) => (
                    <span key={code} className="ac-meta-pill">次｜{code} {RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[code]}</span>
                  ))}
                  {latestAssessment.researchDirectionCodingSource === "POST_HOC" ? (
                    <span className="ac-meta-pill is-posthoc">事後編碼</span>
                  ) : null}
                </div>
              ) : record.primaryResearchDirection || (record.secondaryResearchDirections?.length ?? 0) > 0 ? (
                <div className="ac-direction-line">
                  <span>研究面向：</span>
                  {record.primaryResearchDirection ? (
                    <strong>主｜{record.primaryResearchDirection} {RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[record.primaryResearchDirection]}</strong>
                  ) : null}
                  {(record.secondaryResearchDirections ?? [])
                    .filter((code) => code !== record.primaryResearchDirection)
                    .map((code) => (
                      <span key={code} className="ac-meta-pill">次｜{code} {RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[code]}</span>
                    ))}
                  <span className="ac-meta-pill">原題組登記（此筆 AC 未另填）</span>
                </div>
              ) : latestAssessment.coverageCode !== "AC-X" ? (
                <div className="ac-direction-line">
                  <span>研究面向：</span>
                  <span className="ac-meta-pill">未分類（null）</span>
                </div>
              ) : null}

              <div className="ac-qa-grid">
                <div className="ac-qa-box">
                  <span>已回答內容</span>
                  <p>{latestAssessment.answeredContent || "—"}</p>
                </div>
                <div className="ac-qa-box">
                  <span>未回答內容</span>
                  <p>{latestAssessment.unansweredContent || "—"}</p>
                </div>
              </div>

              {latestAssessment.limitationReasonCodes.length > 0 ? (
                <div className="ac-reasons-display">
                  <span>限制原因：</span>
                  {latestAssessment.limitationReasonCodes.map((code) => (
                    <span key={code} className="ac-reason-badge">
                      <b>{code}</b> {ANSWER_LIMITATION_REASON_LABELS[code]}
                    </span>
                  ))}
                </div>
              ) : null}

              <div className="ac-rationale-box">
                <span>判定理由</span>
                <p>{latestAssessment.rationale}</p>
              </div>

              {latestAssessment.verificationContent || latestAssessment.handlingRecommendation ? (
                <div className="ac-qa-grid">
                  <div className="ac-qa-box">
                    <span>現實驗證條件</span>
                    <p>{latestAssessment.verificationContent || "—"}</p>
                  </div>
                  <div className="ac-qa-box">
                    <span>處理建議</span>
                    <p>{latestAssessment.handlingRecommendation || "—"}</p>
                  </div>
                </div>
              ) : null}

              <div className="ac-detail-foot">
                <small>
                  評估者：{ANSWER_COVERAGE_EVALUATOR_LABELS[latestAssessment.evaluator]}
                  {latestAssessment.evaluatorModelLabel ? `（${latestAssessment.evaluatorModelLabel}）` : ""}
                  {" · "}時間：{latestAssessment.assessedAt.slice(0, 16).replace("T", " ")}
                </small>
                {activeChain.length > 1 && initialAssessment ? (
                  <button
                    type="button"
                    className="ac-history-toggle"
                    onClick={() => setShowHistory((v) => !v)}
                  >
                    {showHistory ? "收合修訂歷程 ▴" : `檢視首次評估與修訂歷程（共 ${activeChain.length} 版）▾`}
                  </button>
                ) : null}
              </div>

              {showHistory && activeChain.length > 1 ? (
                <ol className="ac-history-list">
                  {activeChain.map((ver) => (
                    <li key={ver.assessmentId}>
                      <strong>v{ver.revisionNumber}{ver.isInitialAssessment ? "（首次評估）" : "（追加修訂）"}</strong>
                      {" · "}
                      <span>{ver.coverageCode}（{ANSWER_COVERAGE_META[ver.coverageCode].label}）</span>
                      {ver.limitationReasonCodes.length > 0 ? ` · ${ver.limitationReasonCodes.join("、")}` : ""}
                      {" · "}
                      <small>{ver.assessedAt.slice(0, 16).replace("T", " ")}</small>
                      <p>{ver.rationale}{ver.revisionNote ? `（修訂註記：${ver.revisionNote}）` : ""}</p>
                    </li>
                  ))}
                </ol>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
