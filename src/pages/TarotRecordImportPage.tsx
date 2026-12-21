import { useEffect, useMemo, useRef, useState } from "react";
import { tarotCardNames } from "../data/tarotCardCatalog";
import { getCardSuitKey, TarotCardSuitMarker } from "../components/ui/TarotCardSuitMarker";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { CoolingGovernanceBanner } from "../features/records/components/CoolingGovernanceBanner";
import { ResearchDirectionSelector } from "../features/records/components/ResearchDirectionSelector";
import { TimeAnalysisImportPanel } from "../features/timeAnalysis/components/TimeAnalysisImportPanel";
import { loadTimeAnalysisPrefill } from "../features/timeAnalysis/storage/timeAnalysisDraftStorage";
import { RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE } from "../features/answerCoverage/types/answerCoverage";
import { evaluateCoolingGovernance } from "../features/records/logic/coolingGovernance";
import { createTarotRecordFingerprint } from "../features/records/logic/tarotRecordFingerprint";
import { formatDateForDisplay } from "../features/records/parser/observationDateTime";
import {
  finalizeParsedTarotGroup,
  parseTarotRecordDraft,
  updateDraftCardName,
  validateParsedTarotGroup,
} from "../features/records/parser/parseTarotRecord";
import { tarotRecordStorageErrorMessage } from "../features/records/storage/tarotRecordError";
import { getTarotRecordService } from "../features/records/storage/tarotRecordService";
import {
  clearTarotImportDraft,
  loadTarotImportDraft,
  saveTarotImportDraft,
} from "../features/records/storage/tarotImportDraftStorage";
import type {
  ParsedTarotGroupDraft,
  ParsedTarotRecord,
  ParsedTarotRecordDraft,
  TarotOrientationLabel,
  TarotRecordDuplicate,
  TarotRecordParseIssue,
} from "../features/records/types/tarotRecord";

function uniqueIssues(issues: TarotRecordParseIssue[]): TarotRecordParseIssue[] {
  return issues.filter((issue, index, all) => all.findIndex((candidate) => (
    candidate.code === issue.code && candidate.questionOrder === issue.questionOrder && candidate.message === issue.message
  )) === index);
}

export function TarotRecordImportPage() {
  const [importTab, setImportTab] = useState<"standard" | "time">(() => {
    if (window.location.hash.includes("mode=time") || loadTimeAnalysisPrefill()) {
      return "time";
    }
    return "standard";
  });
  const restored = useMemo(() => loadTarotImportDraft(), []);
  const [input, setInput] = useState(restored?.input ?? "");
  const [draft, setDraft] = useState<ParsedTarotGroupDraft | null>(restored?.group ?? null);
  const [parseIssues, setParseIssues] = useState<TarotRecordParseIssue[]>([]);
  const [notice, setNotice] = useState(restored?.source === "draw_result" ? "已從剛完成的抽牌自動帶入。" : restored ? "已恢復尚未儲存的匯入草稿。" : "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedGroupId, setSavedGroupId] = useState("");
  const [savedAt, setSavedAt] = useState("");
  const [duplicate, setDuplicate] = useState<TarotRecordDuplicate | null>(null);
  const [existingRecords, setExistingRecords] = useState<ParsedTarotRecord[]>([]);
  const online = useOnlineStatus();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fieldRefs = useRef<Record<string, HTMLElement | null>>({});
  const skipNextAutoParse = useRef(Boolean(restored?.group));

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
    if (!restored?.group) {
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus({ preventScroll: true });
      });
    }
  }, [restored?.group]);

  const handlePasteFromClipboard = async () => {
    setError("");
    try {
      if (!navigator.clipboard?.readText) {
        setError("目前瀏覽器不支援一鍵讀取剪貼簿，請於左側輸入框按 Ctrl+V 貼上。");
        textareaRef.current?.focus();
        return;
      }
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setError("剪貼簿目前沒有文字內容。");
        return;
      }
      skipNextAutoParse.current = true;
      setInput(clip);
      const result = parseTarotRecordDraft(clip);
      setDraft(result.group);
      setParseIssues(result.issues.filter((issue) => issue.questionOrder === undefined));
      setDuplicate(null);
      setNotice(result.group ? "已從剪貼簿貼上並完成解析。" : "已貼上文字，請檢查格式後重新解析。");
    } catch {
      setError("瀏覽器未授權直接讀取剪貼簿，請於左側輸入框按 Ctrl+V 貼上。");
      textareaRef.current?.focus();
    }
  };

  useEffect(() => {
    let active = true;
    const service = getTarotRecordService();
    void service.listRecords()
      .then((records) => {
        if (active) setExistingRecords(records);
      })
      .catch(() => {
        // Fail-open silently if unauthenticated or offline; never block import flow.
      });
    const unsubscribe = service.subscribeRecordsChange((records) => {
      if (active) setExistingRecords(records);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const coolingReport = useMemo(
    () => (draft && !savedGroupId ? evaluateCoolingGovernance(draft, existingRecords) : null),
    [draft, existingRecords, savedGroupId],
  );

  const validationIssues = useMemo(() => {
    if (!draft) return uniqueIssues(parseIssues);
    return uniqueIssues([...parseIssues, ...draft.records.flatMap((record) => record.issues), ...validateParsedTarotGroup(draft)]);
  }, [draft, parseIssues]);
  const errors = validationIssues.filter((issue) => issue.severity !== "warning");
  const warnings = validationIssues.filter((issue) => issue.severity === "warning");
  const successfulRows = draft?.records.filter((record) => !errors.some((issue) => issue.questionOrder === record.questionOrder)).length ?? 0;

  useEffect(() => {
    if (!input.trim() || draft?.importSource === "draw_result" || savedGroupId) return;
    if (skipNextAutoParse.current) { skipNextAutoParse.current = false; return; }
    const timer = window.setTimeout(() => {
      const result = parseTarotRecordDraft(input);
      setDraft(result.group);
      setParseIssues(result.issues.filter((issue) => issue.questionOrder === undefined));
      setDuplicate(null);
      setNotice(result.group ? "已自動解析貼上的紀錄。" : "");
    }, 400);
    return () => window.clearTimeout(timer);
  }, [draft?.importSource, input, savedGroupId]);

  useEffect(() => {
    if (savedGroupId || (!input.trim() && !draft)) return;
    saveTarotImportDraft({ source: draft?.importSource ?? "manual_text", input, group: draft });
  }, [draft, input, savedGroupId]);

  const handleParse = () => {
    setError(""); setDuplicate(null);
    const result = parseTarotRecordDraft(input);
    setDraft(result.group);
    setParseIssues(result.issues.filter((issue) => issue.questionOrder === undefined));
    setNotice(result.group ? "解析完成，請確認辨識結果。" : "");
  };

  const clearImport = (confirm = true) => {
    if (confirm && (input.trim() || draft) && !window.confirm("這會清除尚未儲存的匯入內容，是否確定？")) return;
    clearTarotImportDraft();
    setInput(""); setDraft(null); setParseIssues([]); setNotice("已清除未完成匯入。"); setError(""); setDuplicate(null); setSavedGroupId(""); setSavedAt("");
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const updateRecord = (questionOrder: number, updater: (record: ParsedTarotRecordDraft) => ParsedTarotRecordDraft) => {
    setDuplicate(null);
    setDraft((current) => current ? {
      ...current,
      records: current.records.map((record) => record.questionOrder === questionOrder ? updater(record) : record),
    } : current);
  };

  const updateOrientation = (record: ParsedTarotRecordDraft, label: TarotOrientationLabel): ParsedTarotRecordDraft => ({
    ...record,
    orientationLabel: label,
    orientation: label === "正位" ? "upright" : "reversed",
    issues: record.issues.filter((issue) => issue.code !== "missing_orientation"),
  });

  const focusFirstError = () => {
    const first = errors[0];
    if (!first) return;
    const key = first.questionOrder ? `${first.questionOrder}:${first.field ?? (first.code.includes("orientation") ? "orientation" : first.code.includes("card") ? "cardName" : "questionText")}` : "input";
    const element = fieldRefs.current[key] ?? textareaRef.current;
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => element?.focus(), 300);
    setError(first.message);
  };

  const saveDraft = async () => {
    if (!draft || saving) return;
    if (errors.length > 0) { focusFirstError(); return; }
    if (!online) { setError("目前網路已中斷，匯入草稿仍保留；恢復連線後請重新儲存。"); return; }
    setSaving(true); setError(""); setDuplicate(null);
    try {
      const finalized = finalizeParsedTarotGroup({ ...draft, fingerprint: createTarotRecordFingerprint(draft) });
      const match = await getTarotRecordService().findDuplicateGroup(finalized);
      if (match) { setDuplicate(match); return; }
      const saved = await getTarotRecordService().saveGroup(finalized);
      clearTarotImportDraft();
      setSavedGroupId(saved.groupId);
      setSavedAt(new Date().toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit" }));
      setNotice("抽牌紀錄已成功儲存。");
    } catch (reason) {
      setError(tarotRecordStorageErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  };

  const primaryDirLabel = draft?.primaryResearchDirection
    ? `${draft.primaryResearchDirection} ${(RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[draft.primaryResearchDirection] ?? "").replace(/^\d{2}\s+/, "")}`
    : "";

  return (
    <main className="content-page records-page records-import-page">
      <div className="import-compact-topbar">
        <div className="import-compact-topbar-left">
          <h1>紀錄匯入</h1>
          <div className="tree-mode-seg" role="tablist" aria-label="選擇匯入類型">
            <button
              type="button"
              role="tab"
              aria-selected={importTab === "standard"}
              className={importTab === "standard" ? "is-active" : ""}
              onClick={() => setImportTab("standard")}
            >
              一般題組匯入（3／5 牌）
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={importTab === "time"}
              className={importTab === "time" ? "is-active" : ""}
              onClick={() => setImportTab("time")}
            >
              ◷ T 模型時間塔羅匯入
            </button>
          </div>
        </div>
        <a
          className="secondary-button compact-button button-link"
          href={importTab === "time" ? "#/time-analysis" : "#/records"}
        >
          {importTab === "time" ? "前往時間分析 →" : "前往抽牌資料庫 →"}
        </a>
      </div>

      {importTab === "time" ? (
        <TimeAnalysisImportPanel />
      ) : (
        <>
          {error ? <p className="status-message error" role="alert">{error}</p> : null}
          {notice ? <p className="status-message success" role="status">{notice}</p> : null}

      {savedGroupId ? (
        <section className="panel records-import-success" aria-live="polite">
          <p className="eyebrow">Save Complete</p>
          <h2>抽牌紀錄已成功儲存</h2>
          <p>已儲存至雲端｜{savedAt}</p>
          <div className="actions-row">
            <a className="primary-button button-link" href={`#/records/detail?groupId=${encodeURIComponent(savedGroupId)}`}>查看剛新增的紀錄</a>
            <a className="secondary-button button-link" href="#/draw">返回抽牌工具</a>
            <button className="secondary-button" type="button" onClick={() => clearImport(false)}>匯入另一筆紀錄</button>
            <a className="ghost-button button-link" href="#/records">前往抽牌資料庫</a>
          </div>
        </section>
      ) : (
        <div className="import-workbench-grid">
          <section className="panel import-pane import-source-pane" aria-labelledby="records-import-title">
            <div className="import-pane-head">
              <div className="import-pane-title">
                <span className="import-step-num">1</span>
                <h2 id="records-import-title">{draft?.importSource === "draw_result" ? "已帶入五抽結果" : "貼上抽牌紀錄"}</h2>
              </div>
              {draft?.importSource !== "draw_result" ? (
                <div className="import-pane-head-actions">
                  <button className="import-paste-btn" type="button" onClick={() => void handlePasteFromClipboard()}>
                    📋 貼上剪貼簿
                  </button>
                  <button className="ghost-button compact-button" type="button" disabled={!input && !draft} onClick={() => clearImport()}>
                    清空
                  </button>
                </div>
              ) : (
                <button className="ghost-button compact-button" type="button" onClick={() => clearImport()}>
                  放棄匯入
                </button>
              )}
            </div>

            {draft?.importSource !== "draw_result" ? (
              <>
                <label className="sr-only" htmlFor="tarot-record-input">抽牌紀錄文字</label>
                <textarea
                  ref={(element) => { textareaRef.current = element; fieldRefs.current.input = element; }}
                  id="tarot-record-input"
                  className="import-workbench-textarea"
                  value={input}
                  placeholder="請貼上完整的三題（三牌陣）或五題（五牌陣）抽牌紀錄……&#10;&#10;支援自動辨識日期時間、題組標題、牌名與正逆位。"
                  onChange={(event) => { setInput(event.target.value); setNotice(""); setError(""); }}
                />
                <div className="import-source-foot">
                  <span>停止輸入約 0.4 秒自動解析</span>
                  <button className="ghost-button compact-button" type="button" disabled={!input.trim()} onClick={handleParse}>
                    重新解析
                  </button>
                </div>
              </>
            ) : (
              <div className="import-prefill-card">
                <strong>已從剛完成的抽牌自動帶入</strong>
                <p>不需再次複製或解析，請直接於右側確認題目與牌卡並儲存。</p>
                <div className="import-prefill-meta">
                  <span>抽牌日期：{formatDateForDisplay(draft.observationDate)}</span>
                  <span>抽牌時間：{draft.observationTime}</span>
                </div>
              </div>
            )}
          </section>

          <section className="panel import-pane import-preview-pane" aria-labelledby="records-preview-title">
            <div className="import-pane-head">
              <div className="import-pane-title">
                <span className="import-step-num">2</span>
                <h2 id="records-preview-title">即時辨識結果</h2>
              </div>
              {draft ? (
                <span className={`status-chip ${errors.length === 0 ? "verified" : "overdue"}`}>
                  {errors.length === 0
                    ? `✓ ${successfulRows} / ${draft.records.length} 題完整（${draft.records.length === 3 ? "三牌陣" : draft.records.length === 5 ? "五牌陣" : `${draft.records.length} 題`}）`
                    : `需修正 ${errors.length} 項`}
                </span>
              ) : null}
            </div>

            {!draft ? (
              <div className="import-preview-empty">
                <span className="ui-empty-mark" aria-hidden="true">✦</span>
                <strong>等待貼上紀錄</strong>
                <p>於左側貼上三牌陣或五牌陣文字後，這裡會即時展開辨識結果，確認無誤即可一鍵儲存。</p>
                {parseIssues.length > 0 ? <ul className="records-inline-errors">{parseIssues.map((issue) => <li key={`${issue.code}-${issue.message}`}>{issue.message}</li>)}</ul> : null}
              </div>
            ) : (
              <>
                <div className="import-meta-strip">
                  <strong title={draft.groupTitle}>{draft.groupTitle}</strong>
                  <span>
                    {formatDateForDisplay(draft.observationDate)} {draft.observationTime} · {draft.importSource === "draw_result" ? "系統抽牌" : "手動匯入"}
                    {warnings.length > 0 ? ` · 警告 ${warnings.length}` : ""}
                  </span>
                </div>

                {warnings.length > 0 ? <div className="records-warning-list"><strong>建議確認：</strong><ul>{warnings.map((issue) => <li key={`${issue.code}-${issue.questionOrder ?? "group"}`}>{issue.message}</li>)}</ul></div> : null}
                {errors.length > 0 ? <div className="records-error-list" role="alert"><strong>請先修正：</strong><ul>{errors.map((issue) => <li key={`${issue.code}-${issue.questionOrder ?? "group"}-${issue.message}`}>{issue.message}</li>)}</ul></div> : null}

                <div className="import-parsed-rows">
                  {draft.records.map((record) => {
                    const rowErrors = errors.filter((issue) => issue.questionOrder === record.questionOrder);
                    const rowWarnings = warnings.filter((issue) => issue.questionOrder === record.questionOrder);
                    const status = rowErrors.length ? "error" : rowWarnings.length ? "warning" : "valid";
                    const suit = getCardSuitKey(record.cardName);
                    const isMissingOrientation = record.issues.some((issue) => issue.code === "missing_orientation");
                    const orientationClass = isMissingOrientation
                      ? "is-missing"
                      : record.orientation === "upright"
                        ? "is-upright"
                        : "is-reversed";
                    return (
                      <div key={record.id} className={`import-parsed-row is-${status} is-suit-${suit}`}>
                        <span className="import-row-idx" title={record.sequence ? `序號 ${record.sequence}` : undefined}>
                          {String(record.questionOrder).padStart(2, "0")}
                        </span>
                        <input
                          ref={(element) => { fieldRefs.current[`${record.questionOrder}:questionText`] = element; }}
                          className="import-row-question"
                          type="text"
                          aria-label={`第${record.questionOrder}題題目`}
                          value={record.questionText}
                          onChange={(event) => updateRecord(record.questionOrder, (current) => ({ ...current, questionText: event.target.value, issues: current.issues.filter((issue) => issue.code !== "question_needs_confirmation") }))}
                        />
                        <div className="import-row-card-wrap">
                          <TarotCardSuitMarker cardName={record.cardName} suit={suit} />
                          <input
                            ref={(element) => { fieldRefs.current[`${record.questionOrder}:cardName`] = element; }}
                            className="import-row-card"
                            aria-label={`第${record.questionOrder}題牌卡`}
                            list="tarot-card-name-options"
                            value={record.cardName}
                            onChange={(event) => updateRecord(record.questionOrder, (current) => updateDraftCardName(current, event.target.value))}
                          />
                        </div>
                        <select
                          ref={(element) => { fieldRefs.current[`${record.questionOrder}:orientation`] = element; }}
                          className={`import-row-ori ${orientationClass}`}
                          aria-label={`第${record.questionOrder}題正逆位`}
                          value={isMissingOrientation ? "" : record.orientationLabel}
                          onChange={(event) => updateRecord(record.questionOrder, (current) => updateOrientation(current, event.target.value as TarotOrientationLabel))}
                        >
                          <option value="" disabled>請選擇</option>
                          <option value="正位">正位</option>
                          <option value="逆位">逆位</option>
                        </select>
                      </div>
                    );
                  })}
                </div>
                <datalist id="tarot-card-name-options">{tarotCardNames.map((name) => <option key={name} value={name} />)}</datalist>

                <details className="import-dir-details" open={Boolean(draft.primaryResearchDirection) || draft.importSource === "draw_result"}>
                  <summary className="import-dir-summary">
                    <span>
                      ✦ 十二大研究面向（選填）
                      <small>{primaryDirLabel ? ` · 主｜${primaryDirLabel}` : " · 尚未設定，點擊展開選擇"}</small>
                    </span>
                    <span className="import-dir-caret" aria-hidden="true">▾</span>
                  </summary>
                  <div className="import-dir-body">
                    <ResearchDirectionSelector
                      primary={draft.primaryResearchDirection ?? null}
                      secondary={draft.secondaryResearchDirections ?? []}
                      codingSource={draft.researchDirectionCodingSource ?? null}
                      locked={draft.importSource === "draw_result"}
                      mode={draft.importSource === "draw_result" ? "pre_draw" : "post_hoc"}
                      onChange={(next) => {
                        setDuplicate(null);
                        setDraft((current) => current ? {
                          ...current,
                          primaryResearchDirection: next.primaryResearchDirection,
                          secondaryResearchDirections: next.secondaryResearchDirections,
                          researchDirectionCodingSource: next.researchDirectionCodingSource,
                        } : current);
                      }}
                    />
                  </div>
                </details>

                <CoolingGovernanceBanner
                  key={`${draft.observationDate}|${draft.observationTime}|${draft.groupTitle}`}
                  report={coolingReport}
                />

                {duplicate ? (
                  <div className="records-duplicate-warning" role="alert">
                    <strong>發現可能重複的抽牌紀錄</strong>
                    <span>原紀錄：{formatDateForDisplay(duplicate.observationDate)} {duplicate.observationTime}</span>
                    <span>題組：{duplicate.groupTitle}</span>
                    <div className="actions-row">
                      <a className="secondary-button button-link" href={`#/records/detail?groupId=${encodeURIComponent(duplicate.groupId)}`}>查看原紀錄</a>
                      <button className="ghost-button" type="button" onClick={() => setDuplicate(null)}>取消</button>
                    </div>
                  </div>
                ) : null}

                <div className="import-save-bar">
                  <span className="import-save-hint">
                    {errors.length > 0
                      ? `尚有 ${errors.length} 個錯誤需要修正`
                      : !online
                        ? "目前網路中斷，恢復後才能儲存"
                        : "點擊任一題目、牌名或正逆位皆可直接微調"}
                  </span>
                  <div className="import-save-actions">
                    {errors.length > 0 ? (
                      <button className="secondary-button compact-button" type="button" onClick={focusFirstError}>
                        定位錯誤
                      </button>
                    ) : null}
                    <button
                      className="import-save-btn"
                      type="button"
                      disabled={errors.length > 0 || saving || !online}
                      onClick={() => void saveDraft()}
                    >
                      {saving ? "正在儲存……" : "✦ 確認儲存至雲端"}
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      )}
        </>
      )}
    </main>
  );
}
