import { useEffect, useMemo, useState } from "react";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { getCardSuitKey, TarotCardSuitMarker } from "../components/ui/TarotCardSuitMarker";
import { buildRecordDetailHash } from "../features/records/logic/tarotRecordNavigation";
import { tarotRecordStorageErrorMessage } from "../features/records/storage/tarotRecordError";
import {
  applyGeminiTimeAnalysisResponse,
  buildGeminiTimeAnalysisPrompt,
  GEMINI_MODEL_OPTIONS,
  loadGeminiApiKey,
  loadGeminiModel,
  requestGeminiTimeAnalysis,
  saveGeminiApiKey,
  saveGeminiModel,
} from "../features/timeAnalysis/logic/geminiTimeAnalysis";
import {
  buildTimeAnalysisDraftText,
  TIME_ANALYSIS_DRAFT_PRESETS,
  type TimeAnalysisDraftPresetId,
} from "../features/timeAnalysis/logic/buildTimeAnalysisDraft";
import { parseTimeAnalysisText } from "../features/timeAnalysis/logic/parseTimeAnalysis";
import {
  calculateTimeAnalysisOverview,
  calculateWindowProgress,
  formatTimeAnalysisClosureReviewText,
  isOutcomeDateWithinWindow,
  isTimeAnalysisClosed,
} from "../features/timeAnalysis/logic/timeAnalysisCalculations";
import {
  clearTimeAnalysisPrefill,
  loadTimeAnalysisPrefill,
  type TimeAnalysisDrawPrefill,
} from "../features/timeAnalysis/storage/timeAnalysisDraftStorage";
import {
  deleteTimeAnalysis,
  listTimeAnalyses,
  persistTimeAnalysisMetadata,
  saveImportedTimeAnalysis,
  syncDueTimeAnalysisCountFromItems,
} from "../features/timeAnalysis/storage/timeAnalysisService";
import {
  TIME_CLOSURE_TAG_OPTIONS,
  TIME_OUTCOME_LABELS,
  TIME_SPREAD_TYPE_LABELS,
  TIME_SYMBOL_TAG_LABELS,
  type TimeAnalysisRecord,
  type TimeOutcomeCode,
} from "../features/timeAnalysis/types/timeAnalysis";

type FilterMode = "active" | "due" | "closed" | "conditional" | "all";

const SAMPLE_PLACEHOLDER = `一、T模型｜近期新緣時間觀測
1.2026/11/21－12/20｜這段期間是否存在值得觀察的新對象相遇、認識或情感互動條件？月亮逆位
2.2026/12/21－2027/01/20｜這段期間是否存在讓我對對象以外的男性產生心動、願意進一步了解的條件？權杖3正位
3.2027/01/21－02/20｜這段期間是否存在與新對象形成雙向互動、持續發展的條件？聖杯騎士正位
4.備用牌：權杖2逆位
5.備用牌：星幣6正位

2026/11/20 23:44`;

const CIRCLED = ["①", "②", "③", "④", "⑤"];

const SOURCE_LABELS: Record<TimeAnalysisRecord["analysisSource"], string> = {
  system: "系統構念",
  gemini_api: "Gemini API",
  gemini_paste: "Gemini 貼回",
  manual: "手動編修",
};

function formatShortDate(dateKey: string | undefined): string {
  return dateKey ? dateKey.replace(/-/g, "/") : "";
}

export function TimeAnalysisPage() {
  const [items, setItems] = useState<TimeAnalysisRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [cloudStatus, setCloudStatus] = useState<"synced" | "rules_required" | "unavailable">("synced");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Import Block state
  const [drawPrefill, setDrawPrefill] = useState<TimeAnalysisDrawPrefill | null>(() => loadTimeAnalysisPrefill());
  const [draftPreset, setDraftPreset] = useState<TimeAnalysisDraftPresetId>("three_30d_plus_2_reserve");
  const [importOpen, setImportOpen] = useState(true);
  const [rawInput, setRawInput] = useState(() => {
    const prefill = loadTimeAnalysisPrefill();
    return prefill ? buildTimeAnalysisDraftText(prefill, "three_30d_plus_2_reserve") : "";
  });
  const [savingImport, setSavingImport] = useState(false);

  // Filter & Closed-card Collapse / Closure Note state
  const [filterMode, setFilterMode] = useState<FilterMode>("active");
  const [expandedClosedIds, setExpandedClosedIds] = useState<Record<string, boolean>>({});
  const [closureNoteDrafts, setClosureNoteDrafts] = useState<Record<string, string>>({});
  const [savingClosureGroupId, setSavingClosureGroupId] = useState("");

  // Gemini Settings state
  const [geminiSettingsOpen, setGeminiSettingsOpen] = useState(false);
  const [geminiApiKey, setGeminiApiKey] = useState(() => loadGeminiApiKey());
  const [geminiModel, setGeminiModel] = useState(() => loadGeminiModel());
  const [busyGroupId, setBusyGroupId] = useState("");
  const [pasteTargetGroupId, setPasteTargetGroupId] = useState("");
  const [pasteReplyText, setPasteReplyText] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    void listTimeAnalyses()
      .then((result) => {
        if (!active) return;
        setItems(result.items);
        setCloudStatus(result.cloudStatus);
      })
      .catch((reason) => {
        if (active) setError(tarotRecordStorageErrorMessage(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const parsedDraft = useMemo(() => (
    rawInput.trim() ? parseTimeAnalysisText(rawInput) : null
  ), [rawInput]);

  const overview = useMemo(() => calculateTimeAnalysisOverview(items), [items]);

  useEffect(() => {
    if (!loading) {
      syncDueTimeAnalysisCountFromItems(items);
    }
  }, [items, loading]);

  const handleSelectDraftPreset = (presetId: TimeAnalysisDraftPresetId) => {
    setDraftPreset(presetId);
    if (drawPrefill) {
      setRawInput(buildTimeAnalysisDraftText(drawPrefill, presetId));
      setError("");
    }
  };

  const handleDismissDrawPrefill = () => {
    clearTimeAnalysisPrefill();
    setDrawPrefill(null);
  };

  const activeOrDueCount = useMemo(
    () => items.filter((record) => !isTimeAnalysisClosed(record)).length,
    [items],
  );
  const closedCount = useMemo(
    () => items.filter((record) => isTimeAnalysisClosed(record)).length,
    [items],
  );

  const filteredItems = useMemo(() => {
    if (filterMode === "all") return items;
    return items.filter((record) => {
      const closed = isTimeAnalysisClosed(record);
      if (filterMode === "closed") return closed;
      if (filterMode === "active") return !closed;
      if (filterMode === "conditional") {
        return record.windows.every((item) => !item.startDate || !item.endDate);
      }
      return record.windows.some((item) => calculateWindowProgress(item).status === filterMode);
    });
  }, [filterMode, items]);

  const handleSaveImport = async () => {
    if (!parsedDraft?.record || savingImport) return;
    setSavingImport(true);
    setError("");
    setNotice("");
    try {
      const result = await saveImportedTimeAnalysis(parsedDraft.record);
      setItems((current) => [
        result.saved,
        ...current.filter((item) => item.groupId !== result.saved.groupId),
      ]);
      setCloudStatus(result.cloudStatus);
      setRawInput("");
      if (drawPrefill) {
        clearTimeAnalysisPrefill();
        setDrawPrefill(null);
      }
      const savedCardCount = result.saved.windows.length + result.saved.reserveCards.length;
      setNotice(
        result.reusedExistingTarotGroup
          ? `已儲存時間分析卡並關聯既有紀錄（${result.saved.groupId}，未重複計入統計）。`
          : `已儲存時間分析卡，並同步將 ${savedCardCount} 張牌加入全站資料庫與統計（${result.saved.groupId}）。`,
      );
    } catch (reason) {
      setError(tarotRecordStorageErrorMessage(reason));
    } finally {
      setSavingImport(false);
    }
  };

  const handleSaveGeminiSettings = () => {
    saveGeminiApiKey(geminiApiKey);
    saveGeminiModel(geminiModel);
    setNotice(geminiApiKey.trim() ? "Gemini API Key 已保存在此瀏覽器本機（不上傳雲端）。" : "已清除本機 Gemini API Key。");
    setGeminiSettingsOpen(false);
  };

  const handleRunGeminiApi = async (record: TimeAnalysisRecord) => {
    const key = loadGeminiApiKey();
    if (!key) {
      setGeminiSettingsOpen(true);
      setNotice("請先於上方「Gemini 設定」填入你的個人 API Key，或改用「複製指令／貼回回覆」。");
      return;
    }
    setBusyGroupId(record.groupId);
    setError("");
    setNotice("");
    try {
      const enriched = await requestGeminiTimeAnalysis(record, key, loadGeminiModel());
      const nextCloud = await persistTimeAnalysisMetadata(enriched);
      setCloudStatus(nextCloud);
      setItems((current) => current.map((item) => (item.groupId === enriched.groupId ? enriched : item)));
      setNotice(`已透過 Gemini（${loadGeminiModel()}）完成「${record.title}」的 T 模型分析並儲存。`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Gemini 分析呼叫失敗。");
    } finally {
      setBusyGroupId("");
    }
  };

  const handleCopyPrompt = async (record: TimeAnalysisRecord) => {
    try {
      await navigator.clipboard.writeText(buildGeminiTimeAnalysisPrompt(record));
      setNotice("已複製 T 模型 V1.0 標準分析指令！貼到你的 Gemini 網頁或 Gem 後，再點「貼回 Gemini 回覆」導入。");
    } catch {
      setError("複製失敗，請確認瀏覽器允許剪貼簿權限。");
    }
  };

  const handleApplyPastedGemini = async (record: TimeAnalysisRecord) => {
    if (!pasteReplyText.trim()) return;
    setBusyGroupId(record.groupId);
    setError("");
    try {
      const enriched = applyGeminiTimeAnalysisResponse(record, pasteReplyText, "gemini_paste");
      const nextCloud = await persistTimeAnalysisMetadata(enriched);
      setCloudStatus(nextCloud);
      setItems((current) => current.map((item) => (item.groupId === enriched.groupId ? enriched : item)));
      setPasteTargetGroupId("");
      setPasteReplyText("");
      setNotice(`已導入 Gemini 分析內容至「${record.title}」。`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "導入 Gemini 分析失敗。");
    } finally {
      setBusyGroupId("");
    }
  };

  const handleUpdateWindowOutcome = async (
    record: TimeAnalysisRecord,
    order: number,
    updates: { outcomeCode?: TimeOutcomeCode; outcomeDate?: string; outcomeNote?: string },
  ) => {
    const targetWindow = record.windows.find((w) => w.order === order);
    if (!targetWindow) return;
    const nextDate = updates.outcomeDate ?? targetWindow.outcomeDate ?? "";
    const nextCode = updates.outcomeCode ?? targetWindow.outcomeCode;
    if (nextDate && nextCode && nextCode !== "N" && nextCode !== "U"
      && !isOutcomeDateWithinWindow(nextDate, targetWindow.startDate, targetWindow.endDate)) {
      setError(`依 T 模型 V1.0 規則，事件日期（${nextDate}）超出此窗口範圍（${targetWindow.startDate}～${targetWindow.endDate}），不得回填為窗口內成功。`);
      return;
    }

    const nextWindows = record.windows.map((item) => (
      item.order === order
        ? {
          ...item,
          outcomeCode: nextCode,
          outcomeDate: nextDate,
          outcomeNote: updates.outcomeNote ?? item.outcomeNote ?? "",
        }
        : item
    ));
    const nowClosed = nextWindows.length > 0 && nextWindows.every((w) => Boolean(w.outcomeCode));
    const wasClosed = isTimeAnalysisClosed(record);
    const updatedRecord: TimeAnalysisRecord = {
      ...record,
      windows: nextWindows,
      closedAt: nowClosed ? (record.closedAt || new Date().toISOString()) : "",
      closureLocked: nowClosed ? (wasClosed ? record.closureLocked !== false : true) : false,
      updatedAt: new Date().toISOString(),
    };

    if (nowClosed && !wasClosed) {
      setExpandedClosedIds((prev) => ({ ...prev, [record.groupId]: true }));
      setNotice(`「${record.title}」已全數完成檢核結案！可於下方填寫「結案說明」並儲存。`);
    }

    setItems((current) => current.map((item) => (item.groupId === record.groupId ? updatedRecord : item)));
    setError("");
    const nextCloud = await persistTimeAnalysisMetadata(updatedRecord);
    setCloudStatus(nextCloud);
  };

  const handleToggleClosureTag = async (record: TimeAnalysisRecord, tag: string) => {
    const currentTags = record.closureTags ?? [];
    const nextTags = currentTags.includes(tag)
      ? currentTags.filter((item) => item !== tag)
      : [...currentTags, tag];
    const updatedRecord: TimeAnalysisRecord = {
      ...record,
      closureTags: nextTags,
      closedAt: record.closedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setItems((current) => current.map((item) => (item.groupId === record.groupId ? updatedRecord : item)));
    const nextCloud = await persistTimeAnalysisMetadata(updatedRecord);
    setCloudStatus(nextCloud);
  };

  const handleSaveClosureNote = async (record: TimeAnalysisRecord) => {
    const draft = closureNoteDrafts[record.groupId] ?? record.closureNote ?? "";
    setSavingClosureGroupId(record.groupId);
    setError("");
    try {
      const updatedRecord: TimeAnalysisRecord = {
        ...record,
        closureNote: draft.trim(),
        closedAt: record.closedAt || new Date().toISOString(),
        closureLocked: record.closureLocked !== false,
        updatedAt: new Date().toISOString(),
      };
      const nextCloud = await persistTimeAnalysisMetadata(updatedRecord);
      setCloudStatus(nextCloud);
      setItems((current) => current.map((item) => (item.groupId === record.groupId ? updatedRecord : item)));
      setNotice(`已儲存「${record.title}」的結案說明並同步雲端。`);
    } catch (reason) {
      setError(tarotRecordStorageErrorMessage(reason));
    } finally {
      setSavingClosureGroupId("");
    }
  };

  const handleToggleClosureLock = async (record: TimeAnalysisRecord) => {
    const nextLocked = !(record.closureLocked !== false);
    const updatedRecord: TimeAnalysisRecord = {
      ...record,
      closureLocked: nextLocked,
      updatedAt: new Date().toISOString(),
    };
    setItems((current) => current.map((item) => (item.groupId === record.groupId ? updatedRecord : item)));
    const nextCloud = await persistTimeAnalysisMetadata(updatedRecord);
    setCloudStatus(nextCloud);
    setNotice(nextLocked ? "已重新鎖定窗口結果（防誤觸）。" : "已解鎖窗口結果，可修改各窗口期滿結果或刪除。");
  };

  const handleCopyClosureReview = async (record: TimeAnalysisRecord) => {
    try {
      const noteValue = closureNoteDrafts[record.groupId] ?? record.closureNote ?? "";
      await navigator.clipboard.writeText(
        formatTimeAnalysisClosureReviewText({ ...record, closureNote: noteValue }),
      );
      setNotice("已複製時間塔羅結案覆盤文字，可直接貼給 ChatGPT／Gemini 或存進筆記！");
    } catch {
      setError("複製失敗，請確認瀏覽器允許剪貼簿權限。");
    }
  };

  const handleDeleteCard = async (record: TimeAnalysisRecord) => {
    const cardCount = record.windows.length + record.reserveCards.length;
    if (!window.confirm(`確定要移除「${record.title}」的時間分析卡嗎？`)) return;
    const alsoDeleteRecords = window.confirm(`是否也要一併從「抽牌資料庫」與全站統計中刪除這 ${cardCount} 張牌？\n\n按「確定」＝兩邊一起刪除\n按「取消」＝只移除時間分析卡，保留資料庫統計`);
    setBusyGroupId(record.groupId);
    setError("");
    try {
      await deleteTimeAnalysis(record.groupId, alsoDeleteRecords);
      setItems((current) => current.filter((item) => item.groupId !== record.groupId));
      setNotice(alsoDeleteRecords ? `已刪除時間分析卡及對應的 ${cardCount} 張牌紀錄。` : "已移除時間分析卡（保留資料庫紀錄）。");
    } catch (reason) {
      setError(tarotRecordStorageErrorMessage(reason));
    } finally {
      setBusyGroupId("");
    }
  };

  return (
    <main className="content-page records-page time-analysis-page">
      <PageHeader
        eyebrow="Time Analysis · T Model V1.0"
        title="時間分析"
        description="貼上 T 模型觀測文字即可解析並同步加入全站統計；於分析資訊卡追蹤窗口進度、備用牌隔離與 Gemini 結構化分析。"
        actions={(
          <button
            className="secondary-button"
            type="button"
            onClick={() => setGeminiSettingsOpen((open) => !open)}
          >
            {geminiApiKey.trim() ? "✦ Gemini API（已設定）" : "設定 Gemini API"}
          </button>
        )}
      />

      {error ? <p className="status-message error" role="alert">{error}</p> : null}
      {notice ? <p className="status-message success" role="status">{notice}</p> : null}
      {cloudStatus === "rules_required" ? (
        <div className="orientation-audit-sync-bar" role="status">
          <span>時間分析雲端細項規則（<code>users/&#123;uid&#125;/timeAnalyses</code>）尚未發布至 Firebase Console；抽牌紀錄已正常寫入全站統計，Gemini 分析與期滿結果暫存於本機。</span>
        </div>
      ) : null}

      {geminiSettingsOpen ? (
        <section className="panel time-gemini-settings" aria-label="Gemini API 本機設定">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Gemini Integration</p>
              <h2>Gemini API 本機設定</h2>
              <p>API Key 只會存在你的這台瀏覽器本機（<code>localStorage</code>），絕不會上傳至 GitHub 或雲端資料庫。</p>
            </div>
          </div>
          <div className="time-gemini-settings-grid">
            <label>
              <span>Gemini API Key（Google AI Studio）</span>
              <input
                type="password"
                value={geminiApiKey}
                placeholder="AIza..."
                autoComplete="off"
                onChange={(event) => setGeminiApiKey(event.target.value)}
              />
            </label>
            <label>
              <span>模型選擇</span>
              <select value={geminiModel} onChange={(event) => setGeminiModel(event.target.value)}>
                {GEMINI_MODEL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
                {!GEMINI_MODEL_OPTIONS.some((opt) => opt.value === geminiModel) ? (
                  <option value={geminiModel}>{geminiModel}（自動偵測可用）</option>
                ) : null}
              </select>
            </label>
          </div>
          <div className="time-gemini-settings-actions">
            <button className="primary-button" type="button" onClick={handleSaveGeminiSettings}>儲存本機設定</button>
            <button className="ghost-button" type="button" onClick={() => setGeminiSettingsOpen(false)}>取消</button>
          </div>
        </section>
      ) : null}

      {/* =================================================================
          BLOCK 1: 匯入區塊
         ================================================================= */}
      <section className="panel time-import-panel" aria-labelledby="time-import-title">
        <div className="section-heading time-import-heading">
          <div>
            <p className="eyebrow">Block 01 · Import</p>
            <h2 id="time-import-title">T 模型紀錄匯入區塊</h2>
          </div>
          <div className="time-import-header-actions">
            <button
              className="ghost-button compact-button"
              type="button"
              onClick={() => setRawInput(SAMPLE_PLACEHOLDER)}
            >
              填入範例格式
            </button>
            <button
              className="ghost-button compact-button"
              type="button"
              onClick={() => setImportOpen((open) => !open)}
            >
              {importOpen ? "收合區塊" : "展開匯入區塊"}
            </button>
          </div>
        </div>

        {importOpen ? (
          <>
            {drawPrefill ? (
              <div className="time-prefill-bar" role="status">
                <div className="time-prefill-bar-head">
                  <div>
                    <strong>已自動帶入抽牌結果（{drawPrefill.observationDate.replace(/-/g, "/")} {drawPrefill.drawTime}）</strong>
                    <p>可切換下方常用 T 模型模板，確認標題與窗口區間後一鍵儲存並納入統計。</p>
                  </div>
                  <button type="button" className="ghost-button compact-button" onClick={handleDismissDrawPrefill}>
                    隱藏模板列
                  </button>
                </div>
                <div className="time-prefill-presets" role="group" aria-label="T 模型預設模板">
                  {TIME_ANALYSIS_DRAFT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={`time-filter-pill${draftPreset === preset.id ? " is-active" : ""}`}
                      aria-pressed={draftPreset === preset.id}
                      title={preset.description}
                      onClick={() => handleSelectDraftPreset(preset.id)}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="time-import-grid">
            <div className="time-import-editor">
              <label htmlFor="time-analysis-raw-input">
                <span>貼上 T 模型觀測文字（支援跨年省略年份窗口與備用牌隔離，儲存後自動加入全站統計）</span>
                <textarea
                  id="time-analysis-raw-input"
                  rows={8}
                  value={rawInput}
                  placeholder={SAMPLE_PLACEHOLDER}
                  onChange={(event) => {
                    setRawInput(event.target.value);
                    setError("");
                  }}
                />
              </label>
              <div className="time-import-actions">
                <button
                  className="ghost-button"
                  type="button"
                  disabled={!rawInput}
                  onClick={() => setRawInput("")}
                >
                  清除
                </button>
                <button
                  className="primary-button"
                  type="button"
                  disabled={!parsedDraft?.record || savingImport}
                  onClick={() => void handleSaveImport()}
                >
                  {savingImport ? "儲存並寫入統計中…" : "✦ 儲存並加入全站統計"}
                </button>
              </div>
            </div>

            <aside className="time-import-preview" aria-live="polite">
              <div className="time-import-preview-header">
                <strong>即時解析預覽</strong>
                {parsedDraft ? (
                  <span className={`status-chip ${parsedDraft.record ? "verified" : "pending"}`}>
                    {parsedDraft.record ? "格式正確 ✓" : "待補齊"}
                  </span>
                ) : (
                  <span className="status-chip">等待貼上</span>
                )}
              </div>

              {!parsedDraft ? (
                <p className="time-import-hint">
                  貼上標題、各時段牌卡（如 <code>1.2026/11/21－12/20｜問題？月亮逆位</code>）、<code>4.備用牌：...</code> 與日期時間後，這裡會自動檢查窗口連續性與重複牌。
                </p>
              ) : (
                <>
                  {parsedDraft.record ? (
                    <dl className="time-import-dl">
                      <div><dt>標題</dt><dd>{parsedDraft.record.title}</dd></div>
                      <div><dt>抽牌時間</dt><dd>{formatShortDate(parsedDraft.record.observationDate)} {parsedDraft.record.observationTime}</dd></div>
                      <div><dt>牌陣類型</dt><dd>{TIME_SPREAD_TYPE_LABELS[parsedDraft.record.spreadType]}</dd></div>
                      <div><dt>主牌／備用牌</dt><dd>主牌 {parsedDraft.record.windows.length} 張 · 備用牌 {parsedDraft.record.reserveCards.length} 張</dd></div>
                      <div>
                        <dt>窗口檢查</dt>
                        <dd>
                          {parsedDraft.windowContinuity === "continuous"
                            ? "連續無重疊 ✓"
                            : parsedDraft.windowContinuity === "gapped"
                              ? "有間隔（可儲存）"
                              : parsedDraft.windowContinuity === "overlapped"
                                ? "窗口重疊 ✗"
                                : "無日曆窗口（條件型）"}
                        </dd>
                      </div>
                    </dl>
                  ) : null}

                  {parsedDraft.record ? (
                    <ul className="time-import-mini-list">
                      {parsedDraft.record.windows.map((item) => (
                        <li key={item.order}>
                          <span>
                            {CIRCLED[item.order - 1] ?? `${item.order}.`}{" "}
                            {item.startDate && item.endDate
                              ? `${formatShortDate(item.startDate)}–${formatShortDate(item.endDate)}`
                              : "條件牌位"}
                          </span>
                          <strong>{item.normalizedCardName}{item.orientationLabel}</strong>
                        </li>
                      ))}
                      {parsedDraft.record.reserveCards.map((card) => (
                        <li className="is-reserve" key={`res-${card.order}`}>
                          <span>備用牌 {card.order}</span>
                          <strong>{card.normalizedCardName}{card.orientationLabel}</strong>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {parsedDraft.issues.length > 0 ? (
                    <ul className="time-import-issues">
                      {parsedDraft.issues.map((issue, idx) => (
                        <li className={`is-${issue.severity}`} key={idx}>{issue.message}</li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
            </aside>
          </div>
          </>
        ) : null}
      </section>

      {/* =================================================================
          BLOCK 2: 分析資訊卡
         ================================================================= */}
      <section className="time-cards-section" aria-labelledby="time-cards-title">
        {overview.dueWindows > 0 && filterMode !== "due" ? (
          <div className="time-due-alert-bar" role="status">
            <div>
              <strong>有 {overview.dueWindows} 個時間窗口已期滿，尚未填寫現實結果（C / M / R / N / U）</strong>
              <p>回填實際結果後，頂部導覽列的待檢核提醒會自動清除。</p>
            </div>
            <button
              type="button"
              className="secondary-button compact-button"
              onClick={() => setFilterMode("due")}
            >
              只看待檢核窗口
            </button>
          </div>
        ) : null}

        <div className="time-cards-toolbar">
          <div>
            <p className="eyebrow">Block 02 · Analysis Cards</p>
            <h2 id="time-cards-title">時間分析資訊卡</h2>
          </div>
          <div className="time-filter-pills" role="group" aria-label="篩選時間分析卡">
            {([
              ["active", `進行中＋待檢核 (${activeOrDueCount})`],
              ["due", `待期滿結案 (${overview.dueWindows})`],
              ["closed", `✓ 已結案 (${closedCount})`],
              ["conditional", "條件型"],
              ["all", `全部 (${items.length})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`time-filter-pill ${filterMode === key ? "is-active" : ""}`}
                onClick={() => setFilterMode(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* 4 Summary Analysis Cards */}
        <div className="time-overview-grid">
          <article className="panel time-kpi-card">
            <span>T 模型觀測總數</span>
            <strong>{overview.totalObservations} 筆</strong>
            <small>主牌 {overview.mainCardCount} 張 · 備用牌 {overview.reserveCardCount} 張（已隔離）</small>
          </article>

          <article className="panel time-kpi-card">
            <span>時間窗口狀態</span>
            <strong>{overview.activeWindows} 進行中</strong>
            <small>未開始 {overview.upcomingWindows} · 待結案 {overview.dueWindows} · 已結案 {overview.closedWindows}</small>
          </article>

          <article className="panel time-kpi-card">
            <span>主牌五大象徵分布</span>
            <div className="time-symbol-mini-bars">
              {overview.symbolCounts.slice(0, 3).map((row) => (
                <div key={row.tag}>
                  <span>{TIME_SYMBOL_TAG_LABELS[row.tag]}</span>
                  <i><b style={{ width: `${Math.min(100, row.percentage)}%` }} /></i>
                  <em>{row.count}</em>
                </div>
              ))}
            </div>
          </article>

          <article className="panel time-kpi-card">
            <span>期滿事件統計（C / M / R / N / U）</span>
            <div className="time-outcome-chips">
              {(["C", "M", "R", "N", "U"] as const).map((code) => (
                <span key={code}>{code} <b>{overview.outcomeCounts[code]}</b></span>
              ))}
            </div>
            <small>窗口期滿後於卡片內登記現實結果</small>
          </article>
        </div>

        {/* Observation Analysis Cards List */}
        {loading ? (
          <section className="panel records-placeholder" aria-live="polite">
            <strong>正在載入時間分析資料…</strong>
          </section>
        ) : filteredItems.length === 0 ? (
          <section className="panel">
            <EmptyState
              title={items.length === 0 ? "尚無 T 模型時間觀測紀錄" : "沒有符合此篩選條件的時間觀測"}
              description={items.length === 0
                ? "在上方「匯入區塊」貼上你的 T 模型觀測文字，儲存後即可產生分析資訊卡並同步納入全站統計。"
                : "切換上方篩選條件即可查看全部時間觀測。"}
              action={items.length === 0 ? (
                <button
                  className="primary-button"
                  type="button"
                  onClick={() => {
                    setImportOpen(true);
                    setRawInput(SAMPLE_PLACEHOLDER);
                  }}
                >
                  填入範例格式試用
                </button>
              ) : filterMode === "active" && closedCount > 0 ? (
                <button className="secondary-button" type="button" onClick={() => setFilterMode("closed")}>
                  查看已結案（{closedCount} 組）
                </button>
              ) : (
                <button className="secondary-button" type="button" onClick={() => setFilterMode("all")}>
                  顯示全部
                </button>
              )}
            />
          </section>
        ) : (
          <div className="time-observation-cards">
            {filteredItems.map((record) => {
              const datedWindows = record.windows.filter((w) => w.startDate && w.endDate);
              const firstStart = datedWindows[0]?.startDate;
              const lastEnd = datedWindows[datedWindows.length - 1]?.endDate;
              const isBusy = busyGroupId === record.groupId;
              const isPasteOpen = pasteTargetGroupId === record.groupId;
              const isClosed = isTimeAnalysisClosed(record);
              const isLocked = isClosed && record.closureLocked !== false;
              const isExpanded = !isClosed || Boolean(expandedClosedIds[record.groupId]);
              const noteValue = closureNoteDrafts[record.groupId] ?? record.closureNote ?? "";
              const isSavingNote = savingClosureGroupId === record.groupId;

              if (isClosed && !isExpanded) {
                return (
                  <article className="panel time-observation-card is-closed-collapsed" key={record.groupId}>
                    <div
                      className="time-closed-summary-bar"
                      role="button"
                      tabIndex={0}
                      onClick={() => setExpandedClosedIds((prev) => ({ ...prev, [record.groupId]: true }))}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setExpandedClosedIds((prev) => ({ ...prev, [record.groupId]: true }));
                        }
                      }}
                    >
                      <div className="time-closed-summary-left">
                        <div className="time-closed-badges">
                          <span className="time-closed-pill">✓ 已結案 {record.windows.length}/{record.windows.length}</span>
                          {isLocked ? <span className="time-lock-pill">🔒 已鎖定</span> : null}
                          <div className="time-outcome-dots">
                            {record.windows.map((w) => (
                              <span
                                key={`${record.groupId}-dot-${w.order}`}
                                className={`time-outcome-dot is-code-${(w.outcomeCode || "none").toLowerCase()}`}
                              >
                                {CIRCLED[w.order - 1] ?? w.order} {w.outcomeCode || "—"}
                              </span>
                            ))}
                          </div>
                        </div>
                        <h3>{record.title}</h3>
                        {record.closureNote?.trim() ? (
                          <p className="time-closed-note-preview">📝 結案說明：{record.closureNote.trim()}</p>
                        ) : null}
                        <p className="time-closed-meta">
                          {formatShortDate(record.observationDate)} {record.observationTime} 抽牌
                          {firstStart && lastEnd ? ` · 窗口 ${formatShortDate(firstStart)} – ${formatShortDate(lastEnd)}` : ""}
                          {record.closedAt ? ` · ${record.closedAt.slice(0, 10).replace(/-/g, "/")} 結案` : ""}
                        </p>
                      </div>
                      <div
                        className="time-closed-summary-actions"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="secondary-button compact-button"
                          onClick={() => void handleCopyClosureReview(record)}
                        >
                          📋 複製結案覆盤
                        </button>
                        <button
                          type="button"
                          className="ghost-button compact-button"
                          onClick={() => setExpandedClosedIds((prev) => ({ ...prev, [record.groupId]: true }))}
                        >
                          ▾ 展開
                        </button>
                      </div>
                    </div>
                  </article>
                );
              }

              return (
                <article className={`panel time-observation-card${isClosed ? " is-closed-expanded" : ""}`} key={record.groupId}>
                  <header className="time-card-header">
                    <div className="time-card-identity">
                      <div className="time-card-badges">
                        {isClosed ? (
                          <span className="time-closed-pill">✓ 已結案 {record.windows.length}/{record.windows.length}</span>
                        ) : null}
                        {isLocked ? <span className="time-lock-pill">🔒 已鎖定</span> : null}
                        <span className="record-type-badge open">{TIME_SPREAD_TYPE_LABELS[record.spreadType]}</span>
                        <span className="import-source-badge is-manual-text">{SOURCE_LABELS[record.analysisSource]}</span>
                        <a className="time-card-group-link" href={buildRecordDetailHash(record.groupId, "#/records")}>
                          {record.groupId}
                        </a>
                        <span className="time-card-timestamp">
                          {formatShortDate(record.observationDate)} {record.observationTime} · {record.ruleVersion}
                        </span>
                      </div>
                      <h3>{record.title}</h3>
                      {firstStart && lastEnd ? (
                        <p className="time-card-span">
                          觀測總期：<strong>{formatShortDate(firstStart)} — {formatShortDate(lastEnd)}</strong>（共 {record.windows.length} 個窗口）
                        </p>
                      ) : null}
                    </div>

                    <div className="time-card-actions">
                      {isClosed ? (
                        <>
                          <button
                            className="secondary-button compact-button"
                            type="button"
                            onClick={() => void handleCopyClosureReview(record)}
                          >
                            📋 複製結案覆盤
                          </button>
                          <button
                            className="ghost-button compact-button"
                            type="button"
                            onClick={() => setExpandedClosedIds((prev) => ({ ...prev, [record.groupId]: false }))}
                          >
                            ▴ 收合
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            className="primary-button compact-button"
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRunGeminiApi(record)}
                          >
                            {isBusy ? "Gemini 分析中…" : "✦ Gemini 生成分析"}
                          </button>
                          <button
                            className="secondary-button compact-button"
                            type="button"
                            onClick={() => void handleCopyPrompt(record)}
                          >
                            複製指令
                          </button>
                          <button
                            className="ghost-button compact-button"
                            type="button"
                            onClick={() => {
                              setPasteTargetGroupId(isPasteOpen ? "" : record.groupId);
                              setPasteReplyText("");
                            }}
                          >
                            {isPasteOpen ? "關閉貼回" : "貼回 Gemini 回覆"}
                          </button>
                        </>
                      )}
                      {!isLocked ? (
                        <button
                          className="danger-button compact-button"
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteCard(record)}
                        >
                          刪除
                        </button>
                      ) : null}
                    </div>
                  </header>

                  {isPasteOpen ? (
                    <div className="time-gemini-paste-box">
                      <label>
                        <span>將 Gemini 回覆（JSON 或純文字總結）貼在這裡，自動導入至各窗口資訊卡：</span>
                        <textarea
                          rows={5}
                          value={pasteReplyText}
                          placeholder='貼上 Gemini 回傳的 JSON 或文字分析…'
                          onChange={(event) => setPasteReplyText(event.target.value)}
                        />
                      </label>
                      <div>
                        <button
                          className="primary-button compact-button"
                          type="button"
                          disabled={!pasteReplyText.trim() || isBusy}
                          onClick={() => void handleApplyPastedGemini(record)}
                        >
                          導入分析內容
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {record.overallSummary ? (
                    <div className="time-overall-summary">
                      <strong>整組客觀總結</strong>
                      <p>{record.overallSummary}</p>
                    </div>
                  ) : null}

                  <div className={`time-window-grid cols-${Math.min(5, Math.max(1, record.windows.length))}`}>
                    {record.windows.map((item) => {
                      const progress = calculateWindowProgress(item);
                      return (
                        <section
                          className={`time-window-subcard is-${progress.status}`}
                          key={`${record.groupId}-${item.order}`}
                        >
                          <div className="time-window-top">
                            <strong>
                              {CIRCLED[item.order - 1] ?? `${item.order}.`}{" "}
                              {item.startDate && item.endDate
                                ? `${formatShortDate(item.startDate)} – ${formatShortDate(item.endDate)}`
                                : "條件牌位"}
                            </strong>
                            <span className={`time-window-status is-${progress.status}`}>
                              {progress.status === "active"
                                ? `進行中 · 剩 ${progress.remainingDays} 天`
                                : progress.status === "upcoming"
                                  ? "尚未開始"
                                  : progress.status === "due"
                                    ? "已期滿・待結案"
                                    : progress.status === "closed"
                                      ? "已結案"
                                      : "條件型"}
                            </span>
                          </div>

                          {item.startDate && item.endDate ? (
                            <div className="time-window-progress" aria-label={`窗口進度 ${progress.progressPercent}%`}>
                              <i style={{ width: `${progress.progressPercent}%` }} />
                            </div>
                          ) : null}

                          <div className="time-window-card-title">
                            <span className="time-window-card-name">
                              <TarotCardSuitMarker cardName={item.normalizedCardName} />
                              <strong className={getCardSuitKey(item.normalizedCardName) === "major" ? "is-major-name" : ""}>
                                {item.normalizedCardName}
                              </strong>
                            </span>
                            <span className={`records-orientation-badge is-${item.orientation}`}>
                              {item.orientationLabel}
                            </span>
                          </div>

                          <p className="time-window-question">{item.questionText}</p>

                          <div className="time-window-tags">
                            {item.symbolTags.map((tag) => (
                              <span key={tag}>{TIME_SYMBOL_TAG_LABELS[tag]}</span>
                            ))}
                          </div>

                          <div className="time-window-notes">
                            <p><b>象徵主題：</b>{item.symbolicTheme}</p>
                            <p><b>正逆位平衡：</b>{item.balanceReminder}</p>
                            <p className="is-caution"><b>不可推論：</b>{item.nonInference}</p>
                          </div>

                          <div className="time-window-outcome">
                            <label>
                              <span>期滿結果</span>
                              <select
                                value={item.outcomeCode}
                                disabled={isLocked}
                                onChange={(event) => void handleUpdateWindowOutcome(record, item.order, {
                                  outcomeCode: event.target.value as TimeOutcomeCode,
                                })}
                              >
                                <option value="">未結案</option>
                                {(Object.entries(TIME_OUTCOME_LABELS) as Array<[Exclude<TimeOutcomeCode, "">, string]>).map(([code, label]) => (
                                  <option key={code} value={code}>{label}</option>
                                ))}
                              </select>
                            </label>
                            {item.outcomeCode && item.outcomeCode !== "N" && item.outcomeCode !== "U" ? (
                              <label>
                                <span>事件日期</span>
                                <input
                                  type="date"
                                  value={item.outcomeDate ?? ""}
                                  min={item.startDate}
                                  max={item.endDate}
                                  disabled={isLocked}
                                  onChange={(event) => void handleUpdateWindowOutcome(record, item.order, {
                                    outcomeDate: event.target.value,
                                  })}
                                />
                              </label>
                            ) : null}
                          </div>
                        </section>
                      );
                    })}
                  </div>

                  {isClosed ? (
                    <section className="time-closure-note-box" aria-label="結案說明與現實覆盤紀錄">
                      <div className="time-closure-head">
                        <h4>✦ 結案說明與現實覆盤紀錄（同步雲端・納入研究匯出）</h4>
                        <div className="time-closure-head-actions">
                          <button
                            type="button"
                            className="ghost-button compact-button"
                            onClick={() => void handleToggleClosureLock(record)}
                          >
                            {isLocked ? "🔓 解鎖修改窗口結果" : "🔒 重新鎖定窗口結果"}
                          </button>
                          <button
                            type="button"
                            className="primary-button compact-button"
                            disabled={isSavingNote}
                            onClick={() => void handleSaveClosureNote(record)}
                          >
                            {isSavingNote ? "儲存中…" : "💾 儲存結案說明"}
                          </button>
                        </div>
                      </div>

                      <div className="time-closure-tags">
                        <span className="time-closure-tags-label">快速標記（可複選）：</span>
                        {TIME_CLOSURE_TAG_OPTIONS.map((tag) => {
                          const selected = (record.closureTags ?? []).includes(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              className={`time-closure-tag${selected ? " is-selected" : ""}`}
                              onClick={() => void handleToggleClosureTag(record, tag)}
                            >
                              {selected ? `✓ ${tag}` : `○ ${tag}`}
                            </button>
                          );
                        })}
                      </div>

                      <textarea
                        className="time-closure-textarea"
                        rows={3}
                        value={noteValue}
                        placeholder="填寫本次時間窗口的實際觀察與結案總結（例如：實際期間內是否發生事件、與牌面象徵之對照、後續處理決定）……"
                        onChange={(event) => setClosureNoteDrafts((prev) => ({
                          ...prev,
                          [record.groupId]: event.target.value,
                        }))}
                      />

                      <div className="time-closure-foot">
                        <small>
                          {record.closedAt ? `結案時間：${record.closedAt.slice(0, 16).replace("T", " ").replace(/-/g, "/")}` : "已全數完成期滿結果登記"}
                          {" · 已自動納入「統計分析 → RNTC 現實校準儀表板」"}
                        </small>
                        <button
                          type="button"
                          className="ghost-button compact-button"
                          onClick={() => void handleCopyClosureReview(record)}
                        >
                          📋 複製結案覆盤
                        </button>
                      </div>
                    </section>
                  ) : null}

                  {record.reserveCards.length > 0 ? (
                    <footer className="time-reserve-strip">
                      <div>
                        <span className="time-reserve-badge">備用牌（未納入 T 模型窗口分析）</span>
                        {record.reserveCards.map((card) => (
                          <span className="time-reserve-item" key={card.order}>
                            {card.order}. <TarotCardSuitMarker cardName={card.normalizedCardName} /> {card.normalizedCardName} {card.orientationLabel}
                          </span>
                        ))}
                      </div>
                      <small>已納入全站 5 牌資料庫統計，依 T-v1.0 隔離於窗口分析外</small>
                    </footer>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
