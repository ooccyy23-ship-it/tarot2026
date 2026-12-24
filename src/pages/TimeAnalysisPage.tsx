import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./TimeAnalysisPage.css";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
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
  calculateTimeAnalysisOverview,
  formatTimeAnalysisClosureReviewText,
  isOutcomeDateWithinWindow,
  isTimeAnalysisClosed,
} from "../features/timeAnalysis/logic/timeAnalysisCalculations";
import {
  classifyRecordStatus,
  classifyTimeEra,
  statusSortRank,
  type TimeAnalysisEraFilter as EraFilter,
  type TimeAnalysisStatusFilter as StatusFilter,
} from "../features/timeAnalysis/logic/timeAnalysisViewHelpers";
import {
  deleteTimeAnalysis,
  listTimeAnalyses,
  persistTimeAnalysisMetadata,
  syncDueTimeAnalysisCountFromItems,
} from "../features/timeAnalysis/storage/timeAnalysisService";
import { TimeAnalysisGanttPanel } from "../features/timeAnalysis/components/TimeAnalysisGanttPanel";
import { TimeAnalysisStripCard } from "../features/timeAnalysis/components/TimeAnalysisStripCard";
import type { TimeAnalysisRecord, TimeOutcomeCode } from "../features/timeAnalysis/types/timeAnalysis";

type ViewMode = "list" | "gantt";

export function TimeAnalysisPage() {
  const [items, setItems] = useState<TimeAnalysisRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [cloudStatus, setCloudStatus] = useState<"synced" | "rules_required" | "unavailable">("synced");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Multi-era, Status, Search & View Mode
  const [eraFilter, setEraFilter] = useState<EraFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [keyword, setKeyword] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("list");

  // Plan A Collapsible Strips + Closure Note state
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [closureNoteDrafts, setClosureNoteDrafts] = useState<Record<string, string>>({});
  const [savingClosureGroupId, setSavingClosureGroupId] = useState("");

  // Gemini Settings state
  const [geminiSettingsOpen, setGeminiSettingsOpen] = useState(false);
  const [geminiApiKey, setGeminiApiKey] = useState(() => loadGeminiApiKey());
  const [geminiModel, setGeminiModel] = useState(() => loadGeminiModel());
  const [busyGroupId, setBusyGroupId] = useState("");
  const [pasteTargetGroupId, setPasteTargetGroupId] = useState("");
  const [pasteReplyText, setPasteReplyText] = useState("");
  const consumedFocusRef = useRef("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const isTyping = Boolean(
        target
        && (target.tagName === "INPUT"
          || target.tagName === "TEXTAREA"
          || target.tagName === "SELECT"
          || target.isContentEditable),
      );
      if (event.key === "Escape") {
        if (geminiSettingsOpen) setGeminiSettingsOpen(false);
        else if (pasteTargetGroupId) {
          setPasteTargetGroupId("");
          setPasteReplyText("");
        }
        return;
      }
      if (isTyping) return;
      if (event.key === "/") {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (event.key === "1") {
        setViewMode("list");
      } else if (event.key === "2") {
        setViewMode("gantt");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [geminiSettingsOpen, pasteTargetGroupId]);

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

  useEffect(() => {
    if (!loading) {
      syncDueTimeAnalysisCountFromItems(items);
    }
  }, [items, loading]);

  // Auto-expand and scroll to ?focus=GRP-... once when navigated from Home Dashboard
  useEffect(() => {
    if (loading || items.length === 0) return;
    const hash = window.location.hash;
    const queryIdx = hash.indexOf("?");
    if (queryIdx < 0) return;
    const focusId = new URLSearchParams(hash.slice(queryIdx + 1)).get("focus")?.trim();
    if (!focusId || consumedFocusRef.current === focusId) return;
    const targetRecord = items.find((item) => item.groupId === focusId);
    if (!targetRecord) return;
    consumedFocusRef.current = focusId;
    if (eraFilter !== "all" && classifyTimeEra(targetRecord.observationDate) !== eraFilter) {
      setEraFilter("all");
    }
    if (statusFilter !== "all" && classifyRecordStatus(targetRecord) !== statusFilter) {
      setStatusFilter("all");
    }
    if (keyword.trim()) {
      setKeyword("");
    }
    setViewMode("list");
    setExpandedIds((prev) => ({ ...prev, [focusId]: true }));
    try {
      window.history.replaceState(null, "", "#/time-analysis");
    } catch {
      // Ignore history replaceState restrictions.
    }
    window.requestAnimationFrame(() => {
      document.getElementById(`time-strip-${focusId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }, [eraFilter, items, keyword, loading, statusFilter]);

  const eraCounts = useMemo(() => {
    const counts = { all: items.length, current: 0, phase2: 0, phase1: 0 };
    for (const item of items) {
      counts[classifyTimeEra(item.observationDate)] += 1;
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return items
      .filter((record) => {
        if (eraFilter !== "all" && classifyTimeEra(record.observationDate) !== eraFilter) {
          return false;
        }
        const st = classifyRecordStatus(record);
        if (statusFilter !== "all" && st !== statusFilter) {
          return false;
        }
        if (kw) {
          const haystack = [
            record.title,
            record.groupId,
            record.closureNote ?? "",
            ...record.windows.map((w) => `${w.normalizedCardName} ${w.questionText}`),
          ]
            .join(" ")
            .toLowerCase();
          if (!haystack.includes(kw)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const rankDiff = statusSortRank(classifyRecordStatus(a)) - statusSortRank(classifyRecordStatus(b));
        if (rankDiff !== 0) return rankDiff;
        return b.observationDateTime.localeCompare(a.observationDateTime);
      });
  }, [eraFilter, items, keyword, statusFilter]);

  const overview = useMemo(() => calculateTimeAnalysisOverview(filteredItems), [filteredItems]);

  const statusCounts = useMemo(() => {
    const counts = { due: 0, active: 0, closed: 0, conditional: 0 };
    for (const item of filteredItems) {
      counts[classifyRecordStatus(item)] += 1;
    }
    return counts;
  }, [filteredItems]);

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
      setNotice("請先於上方「Gemini API」填入你的個人 API Key，或改用「複製指令／貼回回覆」。");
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
    if (
      nextDate
      && nextCode
      && nextCode !== "N"
      && nextCode !== "U"
      && !isOutcomeDateWithinWindow(nextDate, targetWindow.startDate, targetWindow.endDate)
    ) {
      setError(`依 T 模型 V1.0 規則，事件日期（${nextDate}）超出此窗口範圍（${targetWindow.startDate}～${targetWindow.endDate}），不得回填為窗口內成功。`);
      return;
    }

    const nextWindows = record.windows.map((item) =>
      item.order === order
        ? {
          ...item,
          outcomeCode: nextCode,
          outcomeDate: nextDate,
          outcomeNote: updates.outcomeNote ?? item.outcomeNote ?? "",
        }
        : item,
    );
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
      setExpandedIds((prev) => ({ ...prev, [record.groupId]: true }));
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
    const alsoDeleteRecords = window.confirm(
      `是否也要一併從「抽牌資料庫」與全站統計中刪除這 ${cardCount} 張牌？\n\n按「確定」＝兩邊一起刪除\n按「取消」＝只移除時間分析卡，保留資料庫統計`,
    );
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

  const toggleExpand = useCallback((groupId: string) => {
    setExpandedIds((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  }, []);

  const handleTogglePasteBox = useCallback((groupId: string) => {
    setPasteTargetGroupId((current) => (current === groupId ? "" : groupId));
    setPasteReplyText("");
  }, []);

  const handleClosureNoteChange = useCallback((groupId: string, value: string) => {
    setClosureNoteDrafts((prev) => ({ ...prev, [groupId]: value }));
  }, []);

  const allExpanded = filteredItems.length > 0 && filteredItems.every((r) => Boolean(expandedIds[r.groupId]));
  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedIds({});
    } else {
      const next: Record<string, boolean> = {};
      filteredItems.forEach((r) => { next[r.groupId] = true; });
      setExpandedIds(next);
    }
  };

  const openFromGantt = (groupId: string) => {
    setViewMode("list");
    setExpandedIds((prev) => ({ ...prev, [groupId]: true }));
  };

  return (
    <main className="content-page records-page time-analysis-page">
      <PageHeader
        eyebrow="Time Analysis · T Model V1.0"
        title="時間分析"
        description="專注於跨期（第一期／第二期／本期）時間窗口追蹤、期滿填寫與結案覆盤；新增與貼上請統一由「紀錄匯入」進入。"
      />

      {error ? <p className="status-message error" role="alert">{error}</p> : null}
      {notice ? <p className="status-message success" role="status">{notice}</p> : null}
      {cloudStatus === "rules_required" ? (
        <p className="status-message" role="status">
          提示：Firestore 規則尚未開通 <code>users/{"{uid}"}/timeAnalyses</code>，目前分析內容已安全暫存於本機，牌卡統計已正常寫入雲端。
        </p>
      ) : null}

      {/* Gemini API Key Settings Drawer */}
      {geminiSettingsOpen ? (
        <section className="panel time-gemini-settings" aria-label="Gemini API 設定">
          <div className="time-gemini-settings-head">
            <div>
              <strong>Gemini 自動分析設定（選填）</strong>
              <p>金鑰只會保存在這台瀏覽器的本機儲存空間，絕不會寫入程式碼或上傳至資料庫。未填金鑰也可使用「複製指令／貼回回覆」。</p>
            </div>
            <button className="ghost-button compact-button" type="button" onClick={() => setGeminiSettingsOpen(false)}>
              關閉
            </button>
          </div>
          <div className="time-gemini-settings-form">
            <label>
              <span>Gemini API Key</span>
              <input
                type="password"
                value={geminiApiKey}
                placeholder="貼上 AIza... 開頭的 Gemini API Key"
                onChange={(event) => setGeminiApiKey(event.target.value)}
              />
            </label>
            <label>
              <span>模型版本</span>
              <select value={geminiModel} onChange={(event) => setGeminiModel(event.target.value)}>
                {GEMINI_MODEL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
            <button className="primary-button" type="button" onClick={handleSaveGeminiSettings}>
              儲存設定
            </button>
          </div>
        </section>
      ) : null}

      {/* Slim 1-Line KPI Strip */}
      <section className="panel time-slim-kpi-strip" aria-label="時間分析狀態總覽">
        <div className="time-slim-kpi-items">
          <span className="time-slim-kpi">篩選顯示 <strong>{filteredItems.length}</strong> 組</span>
          <span className="time-slim-kpi is-due">⚠ 待檢核 <strong>{statusCounts.due}</strong></span>
          <span className="time-slim-kpi is-active">● 進行中 <strong>{statusCounts.active}</strong></span>
          <span className="time-slim-kpi is-closed">✓ 已結案 <strong>{statusCounts.closed}</strong></span>
        </div>
        <div className="time-slim-right-tools">
          <div className="time-slim-cmrnu" aria-label="期滿事件結果分布">
            {(["C", "M", "R", "N", "U"] as const).map((code) => (
              <span key={code}>{code} <b>{overview.outcomeCounts[code]}</b></span>
            ))}
          </div>
          <button
            className={`time-gemini-mini-pill${geminiApiKey.trim() ? " is-ready" : ""}${geminiSettingsOpen ? " is-open" : ""}`}
            type="button"
            title="設定本機 Gemini API Key 與模型版本"
            onClick={() => setGeminiSettingsOpen((open) => !open)}
          >
            ✦ Gemini {geminiApiKey.trim() ? "已設定" : "未設定"}
          </button>
        </div>
      </section>

      {/* Multi-Era + Status + Search + View Switcher Toolbar */}
      <section className="time-v2-toolbar" aria-label="時期與狀態篩選">
        <div className="time-v2-toolbar-row">
          <div className="time-v2-pill-group" role="group" aria-label="依時期篩選">
            <span className="time-v2-group-label">時期</span>
            {([
              ["all", `全部 (${eraCounts.all})`],
              ["current", `本期 (${eraCounts.current})`],
              ["phase2", `第二期 (${eraCounts.phase2})`],
              ["phase1", `第一期 (${eraCounts.phase1})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`time-filter-pill is-era${eraFilter === key ? " is-active" : ""}`}
                onClick={() => setEraFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="time-v2-view-seg" role="group" aria-label="切換檢視模式">
            <button
              type="button"
              className={viewMode === "list" ? "is-active" : ""}
              onClick={() => setViewMode("list")}
            >
              ▤ 條列檢視
            </button>
            <button
              type="button"
              className={viewMode === "gantt" ? "is-active" : ""}
              onClick={() => setViewMode("gantt")}
            >
              📊 甘特時間軸
            </button>
          </div>
        </div>

        <div className="time-v2-toolbar-row">
          <div className="time-v2-pill-group" role="group" aria-label="依狀態篩選">
            {([
              ["all", "全部狀態"],
              ["due", "⚠ 待檢核"],
              ["active", "● 進行中"],
              ["closed", "✓ 已結案"],
              ["conditional", "條件型"],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`time-filter-pill${statusFilter === key ? " is-active" : ""}`}
                onClick={() => setStatusFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="time-v2-search-wrap">
            <input
              ref={searchInputRef}
              type="search"
              className="time-v2-search"
              value={keyword}
              placeholder="搜尋題目、牌名或結案說明…"
              title="按 / 搜尋、按 1 / 2 切換條列與甘特圖、按 Esc 收合設定"
              onChange={(event) => setKeyword(event.target.value)}
            />
            {viewMode === "list" && filteredItems.length > 0 ? (
              <button
                type="button"
                className="ghost-button compact-button"
                onClick={toggleExpandAll}
              >
                {allExpanded ? "全部收合" : "展開全部"}
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {/* Main Content Area: Loading / Empty / Gantt / Plan A Collapsible Strips */}
      {loading ? (
        <section className="panel records-placeholder" aria-live="polite">
          <strong>正在載入時間分析資料…</strong>
        </section>
      ) : filteredItems.length === 0 ? (
        <section className="panel">
          <EmptyState
            title={items.length === 0 ? "尚無 T 模型時間觀測紀錄" : "沒有符合此篩選條件的時間觀測"}
            description={items.length === 0
              ? "點擊右上角「＋ 新增時間塔羅」前往紀錄匯入貼上你的 T 模型觀測文字，儲存後即會出現在這裡進行時間追蹤。"
              : "調整時期、狀態或清除搜尋關鍵字即可查看全部時間觀測。"}
            action={items.length === 0 ? (
              <a className="primary-button button-link" href="#/import?mode=time">
                ＋ 前往紀錄匯入新增時間塔羅
              </a>
            ) : (
              <button
                className="secondary-button"
                type="button"
                onClick={() => {
                  setEraFilter("all");
                  setStatusFilter("all");
                  setKeyword("");
                }}
              >
                重設篩選條件
              </button>
            )}
          />
        </section>
      ) : viewMode === "gantt" ? (
        <TimeAnalysisGanttPanel records={filteredItems} onOpenRecord={openFromGantt} />
      ) : (
        <div className="time-plan-a-list">
          {filteredItems.map((record) => {
            const isPasteOpen = pasteTargetGroupId === record.groupId;
            return (
              <TimeAnalysisStripCard
                key={record.groupId}
                record={record}
                isExpanded={Boolean(expandedIds[record.groupId])}
                isBusy={busyGroupId === record.groupId}
                isPasteOpen={isPasteOpen}
                pasteReplyText={isPasteOpen ? pasteReplyText : ""}
                noteValue={closureNoteDrafts[record.groupId] ?? record.closureNote ?? ""}
                isSavingNote={savingClosureGroupId === record.groupId}
                onToggleExpand={toggleExpand}
                onRunGeminiApi={(rec) => void handleRunGeminiApi(rec)}
                onCopyPrompt={(rec) => void handleCopyPrompt(rec)}
                onTogglePasteBox={handleTogglePasteBox}
                onPasteReplyChange={setPasteReplyText}
                onApplyPastedGemini={(rec) => void handleApplyPastedGemini(rec)}
                onDeleteCard={(rec) => void handleDeleteCard(rec)}
                onUpdateWindowOutcome={(rec, order, updates) => void handleUpdateWindowOutcome(rec, order, updates)}
                onToggleClosureLock={(rec) => void handleToggleClosureLock(rec)}
                onSaveClosureNote={(rec) => void handleSaveClosureNote(rec)}
                onToggleClosureTag={(rec, tag) => void handleToggleClosureTag(rec, tag)}
                onClosureNoteChange={handleClosureNoteChange}
                onCopyClosureReview={(rec) => void handleCopyClosureReview(rec)}
              />
            );
          })}
        </div>
      )}
    </main>
  );
}
