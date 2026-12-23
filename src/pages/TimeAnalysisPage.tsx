import { useEffect, useMemo, useRef, useState } from "react";
import "./TimeAnalysisPage.css";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { getCardSuitKey, TarotCardSuitMarker } from "../components/ui/TarotCardSuitMarker";
import { buildRecordDetailHash } from "../features/records/logic/tarotRecordNavigation";
import { getTaipeiDateKey } from "../features/records/logic/tarotRecordDailyStatistics";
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
  calculateWindowProgress,
  formatTimeAnalysisClosureReviewText,
  isOutcomeDateWithinWindow,
  isTimeAnalysisClosed,
} from "../features/timeAnalysis/logic/timeAnalysisCalculations";
import {
  deleteTimeAnalysis,
  listTimeAnalyses,
  persistTimeAnalysisMetadata,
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

type EraFilter = "all" | "current" | "phase2" | "phase1";
type StatusFilter = "all" | "due" | "active" | "closed" | "conditional";
type ViewMode = "list" | "gantt";
type RecordVisualStatus = "due" | "active" | "closed" | "conditional";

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

function classifyTimeEra(observationDate: string): Exclude<EraFilter, "all"> {
  if (observationDate >= "2026-12-01") return "current";
  if (observationDate >= "2026-07-01") return "phase2";
  return "phase1";
}

function eraLabelZh(era: Exclude<EraFilter, "all">): string {
  if (era === "current") return "本期";
  if (era === "phase2") return "第二期";
  return "第一期";
}

function classifyRecordStatus(record: TimeAnalysisRecord): RecordVisualStatus {
  if (isTimeAnalysisClosed(record)) return "closed";
  if (record.windows.every((w) => !w.startDate || !w.endDate)) return "conditional";
  if (record.windows.some((w) => calculateWindowProgress(w).status === "due")) return "due";
  return "active";
}

function statusSortRank(status: RecordVisualStatus): number {
  if (status === "due") return 0;
  if (status === "active") return 1;
  if (status === "conditional") return 2;
  return 3;
}

function parseUtcDayMs(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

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
  const [hoveredGanttInfo, setHoveredGanttInfo] = useState<{
    title: string;
    order: number;
    dateSpan: string;
    card: string;
    statusLabel: string;
    outcomeCode: string;
  } | null>(null);

  // Gemini Settings state
  const [geminiSettingsOpen, setGeminiSettingsOpen] = useState(false);
  const [geminiApiKey, setGeminiApiKey] = useState(() => loadGeminiApiKey());
  const [geminiModel, setGeminiModel] = useState(() => loadGeminiModel());
  const [busyGroupId, setBusyGroupId] = useState("");
  const [pasteTargetGroupId, setPasteTargetGroupId] = useState("");
  const [pasteReplyText, setPasteReplyText] = useState("");
  const consumedFocusRef = useRef("");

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

  // Gantt Timeline Range Computation
  const ganttTimeline = useMemo(() => {
    const todayKey = getTaipeiDateKey(new Date());
    const datedRecords = filteredItems.filter((r) => r.windows.some((w) => w.startDate && w.endDate));
    if (datedRecords.length === 0) return null;

    let minMs = parseUtcDayMs(todayKey);
    let maxMs = parseUtcDayMs(todayKey);
    for (const rec of datedRecords) {
      for (const w of rec.windows) {
        if (w.startDate) minMs = Math.min(minMs, parseUtcDayMs(w.startDate));
        if (w.endDate) maxMs = Math.max(maxMs, parseUtcDayMs(w.endDate));
      }
    }
    // Add 3-day visual padding on both ends
    minMs -= 3 * MS_PER_DAY;
    maxMs += 3 * MS_PER_DAY;
    const totalMs = Math.max(7 * MS_PER_DAY, maxMs - minMs);

    const toPct = (dateKey: string) =>
      Math.max(0, Math.min(100, ((parseUtcDayMs(dateKey) - minMs) / totalMs) * 100));

    // Generate 5 evenly spaced date ticks along the header
    const ticks: Array<{ label: string; pct: number }> = [];
    for (let i = 0; i <= 4; i += 1) {
      const ms = minMs + (totalMs * i) / 4;
      const d = new Date(ms);
      const label = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}`;
      ticks.push({ label, pct: (i / 4) * 100 });
    }

    // Generate month boundary gridlines (1st of each month inside range)
    const monthLines: Array<{ label: string; pct: number }> = [];
    const startDateObj = new Date(minMs);
    let curYear = startDateObj.getUTCFullYear();
    let curMonth = startDateObj.getUTCMonth() + 1; // next month's 1st
    if (curMonth > 11) {
      curYear += 1;
      curMonth = 0;
    }
    let guard = 0;
    while (guard < 36) {
      guard += 1;
      const boundaryMs = Date.UTC(curYear, curMonth, 1);
      if (boundaryMs >= maxMs) break;
      const pct = ((boundaryMs - minMs) / totalMs) * 100;
      if (pct > 3 && pct < 97) {
        const label = curMonth === 0 ? `${curYear}/1月` : `${curMonth + 1}月`;
        monthLines.push({ label, pct });
      }
      curMonth += 1;
      if (curMonth > 11) {
        curYear += 1;
        curMonth = 0;
      }
    }

    return {
      datedRecords,
      todayKey,
      todayPct: toPct(todayKey),
      minMs,
      totalMs,
      ticks,
      monthLines,
      toPct,
    };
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

  const toggleExpand = (groupId: string) => {
    setExpandedIds((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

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
              type="search"
              className="time-v2-search"
              value={keyword}
              placeholder="搜尋題目、牌名或結案說明…"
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
        /* ==================== GANTT TIMELINE VIEW ==================== */
        <section className="panel time-gantt-panel" aria-label="跨題組甘特時間軸檢視">
          {!ganttTimeline ? (
            <p className="muted-copy">目前篩選結果皆為無日曆窗口之條件型觀測，請切換回「▤ 條列檢視」檢視。</p>
          ) : (
            <>
              <div className="time-gantt-legend-row">
                <span className="time-gantt-hint">
                  {hoveredGanttInfo ? (
                    <span className="time-gantt-hover-preview">
                      <strong>W{hoveredGanttInfo.order}</strong>
                      <span>{hoveredGanttInfo.dateSpan}</span>
                      <b>{hoveredGanttInfo.card}</b>
                      <span>{hoveredGanttInfo.outcomeCode ? `結果 ${hoveredGanttInfo.outcomeCode}` : hoveredGanttInfo.statusLabel}</span>
                      <em>· {hoveredGanttInfo.title}</em>
                    </span>
                  ) : (
                    "將滑鼠移至時間條可預覽牌面，點擊任一列即可切換並展開該題組填寫結果"
                  )}
                </span>
                <div className="time-gantt-legend">
                  <span><i className="is-due" />待檢核</span>
                  <span><i className="is-active" />進行中</span>
                  <span><i className="is-closed" />已結案</span>
                  <span><i className="is-upcoming" />未開始</span>
                  <span><i className="is-today" />今日（{formatShortDate(ganttTimeline.todayKey)}）</span>
                </div>
              </div>

              <div className="time-gantt-scroll">
                <div className="time-gantt-header">
                  <div className="time-gantt-col-title">題組（按待檢核 → 進行中 → 已結案）</div>
                  <div className="time-gantt-axis">
                    {ganttTimeline.ticks.map((tick, idx) => (
                      <span
                        key={idx}
                        style={{ left: `${tick.pct}%` }}
                        className={idx === 0 ? "is-first" : idx === ganttTimeline.ticks.length - 1 ? "is-last" : ""}
                      >
                        {tick.label}
                      </span>
                    ))}
                    {ganttTimeline.monthLines.map((m, idx) => (
                      <span
                        key={`m-${idx}`}
                        style={{ left: `${m.pct}%` }}
                        className="time-gantt-month-tag"
                      >
                        {m.label}
                      </span>
                    ))}
                  </div>
                </div>

                {ganttTimeline.datedRecords.map((record) => {
                  const era = classifyTimeEra(record.observationDate);
                  const st = classifyRecordStatus(record);
                  return (
                    <div
                      key={`gantt-${record.groupId}`}
                      className="time-gantt-row"
                      role="button"
                      tabIndex={0}
                      onClick={() => openFromGantt(record.groupId)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openFromGantt(record.groupId);
                        }
                      }}
                    >
                      <div className="time-gantt-row-label">
                        <div className="time-strip-badges">
                          <span className={`time-era-pill is-${era}`}>{eraLabelZh(era)}</span>
                          <span className={`time-status-pill is-${st}`}>
                            {st === "due" ? "⚠ 待檢核" : st === "active" ? "● 進行中" : "✓ 已結案"}
                          </span>
                        </div>
                        <strong title={record.title}>{record.title}</strong>
                      </div>
                      <div className="time-gantt-track">
                        {ganttTimeline.monthLines.map((m, idx) => (
                          <span
                            key={`ml-${idx}`}
                            className="time-gantt-month-line"
                            style={{ left: `${m.pct}%` }}
                            aria-hidden="true"
                          />
                        ))}
                        <span
                          className="time-gantt-today-line"
                          style={{ left: `${ganttTimeline.todayPct}%` }}
                          title={`今日 ${formatShortDate(ganttTimeline.todayKey)}`}
                        />
                        {record.windows.map((win) => {
                          if (!win.startDate || !win.endDate) return null;
                          const prog = calculateWindowProgress(win);
                          const leftPct = ganttTimeline.toPct(win.startDate);
                          const rightPct = ganttTimeline.toPct(win.endDate);
                          const widthPct = Math.max(2.2, rightPct - leftPct);
                          const statusLabel = prog.status === "due"
                            ? "已期滿待填"
                            : prog.status === "active"
                              ? `進行中（剩 ${prog.remainingDays} 天）`
                              : prog.status === "closed"
                                ? "已結案"
                                : "尚未開始";
                          return (
                            <span
                              key={`${record.groupId}-gb-${win.order}`}
                              className={`time-gantt-bar is-${prog.status}`}
                              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                              title={`窗口 ${win.order}（${formatShortDate(win.startDate)}–${formatShortDate(win.endDate)}）· ${win.normalizedCardName}${win.orientationLabel}${win.outcomeCode ? ` · 結果 ${win.outcomeCode}` : ""}`}
                              onMouseEnter={() => setHoveredGanttInfo({
                                title: record.title,
                                order: win.order,
                                dateSpan: `${formatShortDate(win.startDate)}–${formatShortDate(win.endDate)}`,
                                card: `${win.normalizedCardName}${win.orientationLabel}`,
                                statusLabel,
                                outcomeCode: win.outcomeCode || "",
                              })}
                              onMouseLeave={() => setHoveredGanttInfo(null)}
                            >
                              {widthPct > 8 ? `W${win.order}${win.outcomeCode ? ` ${win.outcomeCode}` : ""}` : ""}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      ) : (
        /* ==================== PLAN A: COLLAPSIBLE VISUAL TIME STRIPS ==================== */
        <div className="time-plan-a-list">
          {filteredItems.map((record) => {
            const era = classifyTimeEra(record.observationDate);
            const recStatus = classifyRecordStatus(record);
            const datedWindows = record.windows.filter((w) => w.startDate && w.endDate);
            const firstStart = datedWindows[0]?.startDate;
            const lastEnd = datedWindows[datedWindows.length - 1]?.endDate;
            const isBusy = busyGroupId === record.groupId;
            const isPasteOpen = pasteTargetGroupId === record.groupId;
            const isClosed = isTimeAnalysisClosed(record);
            const isLocked = isClosed && record.closureLocked !== false;
            const isExpanded = Boolean(expandedIds[record.groupId]);
            const noteValue = closureNoteDrafts[record.groupId] ?? record.closureNote ?? "";
            const isSavingNote = savingClosureGroupId === record.groupId;

            return (
              <article
                id={`time-strip-${record.groupId}`}
                className={`panel time-strip-card is-status-${recStatus}${isExpanded ? " is-expanded" : ""}`}
                key={record.groupId}
              >
                {/* Compact 1-Row Visual Strip Header (Always Visible) */}
                <div
                  className="time-strip-head"
                  role="button"
                  tabIndex={0}
                  aria-expanded={isExpanded}
                  onClick={() => toggleExpand(record.groupId)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      toggleExpand(record.groupId);
                    }
                  }}
                >
                  <div className="time-strip-main">
                    <div className="time-strip-badges">
                      <span className={`time-era-pill is-${era}`}>{eraLabelZh(era)}</span>
                      <span className={`time-status-pill is-${recStatus}`}>
                        {recStatus === "due"
                          ? "⚠ 待檢核"
                          : recStatus === "active"
                            ? "● 進行中"
                            : recStatus === "closed"
                              ? `✓ 已結案 ${record.windows.length}/${record.windows.length}`
                              : "條件型"}
                      </span>
                      {isLocked ? <span className="time-lock-pill">🔒 已鎖定</span> : null}
                      <span className="time-strip-date-meta">
                        {firstStart && lastEnd
                          ? `${formatShortDate(firstStart)} – ${formatShortDate(lastEnd)}`
                          : `${formatShortDate(record.observationDate)} 抽牌`}
                      </span>
                    </div>
                    <h3 className="time-strip-title">{record.title}</h3>
                    {record.closureNote?.trim() ? (
                      <p className="time-closed-note-preview">📝 結案說明：{record.closureNote.trim()}</p>
                    ) : null}
                  </div>

                  {/* Middle: Mini Segmented Window Bar */}
                  <div
                    className={`time-mini-segs cols-${Math.min(5, Math.max(1, record.windows.length))}`}
                    aria-label="各窗口狀態速覽"
                  >
                    {record.windows.map((w) => {
                      const prog = calculateWindowProgress(w);
                      return (
                        <div
                          key={`${record.groupId}-ms-${w.order}`}
                          className={`time-mini-seg is-${prog.status}`}
                          title={`窗口 ${w.order}：${w.normalizedCardName}${w.orientationLabel}`}
                        >
                          <span>W{w.order}</span>
                          <b className={w.outcomeCode ? `is-code-${w.outcomeCode.toLowerCase()}` : ""}>
                            {w.outcomeCode
                              ? w.outcomeCode
                              : prog.status === "due"
                                ? "待填"
                                : prog.status === "active"
                                  ? "進行"
                                  : "—"}
                          </b>
                        </div>
                      );
                    })}
                  </div>

                  {/* Right: Quick Action Buttons */}
                  <div
                    className="time-strip-actions"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {isClosed ? (
                      <button
                        type="button"
                        className="secondary-button compact-button"
                        onClick={() => void handleCopyClosureReview(record)}
                      >
                        📋 複製覆盤
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className={recStatus === "due" && !isExpanded ? "primary-button compact-button" : "ghost-button compact-button"}
                      onClick={() => toggleExpand(record.groupId)}
                    >
                      {isExpanded ? "▴ 收合" : recStatus === "due" ? "填寫結果 ▾" : "▾ 展開"}
                    </button>
                  </div>
                </div>

                {/* Expanded Detail Body */}
                {isExpanded ? (
                  <div className="time-strip-detail">
                    <div className="time-detail-topbar">
                      <div className="time-card-badges">
                        <span className="record-type-badge open">{TIME_SPREAD_TYPE_LABELS[record.spreadType]}</span>
                        <span className="import-source-badge is-manual-text">{SOURCE_LABELS[record.analysisSource]}</span>
                        <a className="time-card-group-link" href={buildRecordDetailHash(record.groupId, "#/records")}>
                          {record.groupId}
                        </a>
                        <span className="time-card-timestamp">
                          抽牌：{formatShortDate(record.observationDate)} {record.observationTime} · {record.ruleVersion}
                        </span>
                      </div>

                      <div className="time-card-actions">
                        {!isClosed ? (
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
                        ) : null}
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
                    </div>

                    {isPasteOpen ? (
                      <div className="time-gemini-paste-box">
                        <label>
                          <span>將 Gemini 回覆（JSON 或純文字總結）貼在這裡，自動導入至各窗口資訊卡：</span>
                          <textarea
                            rows={5}
                            value={pasteReplyText}
                            placeholder="貼上 Gemini 回傳的 JSON 或文字分析…"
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
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
