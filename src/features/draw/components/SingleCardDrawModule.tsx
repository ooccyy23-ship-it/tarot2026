import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faLock } from "@fortawesome/free-solid-svg-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CoinFlipCard } from "../../../components/CoinFlipCard";
import { DrawSettings } from "../../../components/DrawSettings";
import { StatusMessage } from "../../../components/StatusMessage";
import { getCardSuitKey, TarotCardSuitMarker } from "../../../components/ui/TarotCardSuitMarker";
import { finalizeCoinFlip } from "../../../logic/flipCoin";
import { loadSavedDrawFormulaMode, padTwoDigits, saveDrawFormulaMode } from "../../../logic/generateSequences";
import { formatLocalDateKey, getSystemWeekday, getWeekdayFromDateKey, getWeekdayLabel } from "../../../logic/weekday";
import type { DrawCard, DrawFormulaMode, SingleSequenceResult, WeekdayKey } from "../../../types/tarot";
import { formatTimeInput, parseTimeInput } from "../logic/drawFlow";
import {
  buildSingleBatchCopyText,
  buildSingleCopyText,
  buildSingleDrawCard,
  calculateFairSingleSequence,
  calculateSingleSequenceByMode,
  formatTimeWithSeconds,
  formatTimeWithSecondsInput,
  getSingleSequenceIssue,
  parseTimeWithSecondsInput,
  type SingleSessionHistoryItem,
} from "../logic/singleDraw";
import { DrawDraftRecoveryPanel } from "./DrawDraftRecoveryPanel";
import {
  clearDraftDraw,
  loadDraftDraw,
  saveDraftDraw,
  type DrawDraftLoadResult,
} from "../storage/drawDraftStorage";
import { recordRngAuditEvent } from "../storage/rngAuditStorage";

type Props = {
  isActive?: boolean;
  onProgressChange?: (inProgress: boolean) => void;
  draftContextId?: string;
  draftQuestionGroupName?: string;
};

type LiveClockSnapshot = {
  dateKey: string;
  hour: number;
  minute: number;
  second: number;
  formattedTime: string;
  weekday: WeekdayKey;
};

function captureCurrentClock(now = new Date()): LiveClockSnapshot {
  const hour = now.getHours();
  const minute = now.getMinutes();
  const second = now.getSeconds();
  return {
    dateKey: formatLocalDateKey(now),
    hour,
    minute,
    second,
    formattedTime: formatTimeWithSeconds(hour, minute, second),
    weekday: getSystemWeekday(now),
  };
}

export function SingleCardDrawModule({
  isActive = true,
  onProgressChange,
  draftContextId = "draw-tool",
  draftQuestionGroupName = "一般單抽",
}: Props) {
  const systemWeekday = useMemo(() => getSystemWeekday(), []);
  const [formulaMode, setFormulaMode] = useState<DrawFormulaMode>(() => loadSavedDrawFormulaMode());
  const [drawDateKey, setDrawDateKey] = useState<string>(() => formatLocalDateKey());
  const [timeInput, setTimeInput] = useState("");
  const [weekday, setWeekday] = useState<WeekdayKey>(systemWeekday);
  const [liveClock, setLiveClock] = useState<LiveClockSnapshot>(() => captureCurrentClock());
  const [formError, setFormError] = useState<string | null>(null);
  const [sequenceResult, setSequenceResult] = useState<SingleSequenceResult | null>(null);
  const [card, setCard] = useState<DrawCard | null>(null);
  const [isFlipping, setIsFlipping] = useState(false);
  const [flipStartedAt, setFlipStartedAt] = useState<string | null>(null);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [copyMessageTone, setCopyMessageTone] = useState<"success" | "error">("success");
  const [copying, setCopying] = useState(false);
  const [settingsCollapsed, setSettingsCollapsed] = useState(false);
  const [sequenceCollapsed, setSequenceCollapsed] = useState(false);
  const [coinCollapsed, setCoinCollapsed] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [operationStatus, setOperationStatus] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [recoveryResult, setRecoveryResult] = useState<DrawDraftLoadResult>({ status: "none" });
  const [recoveryResolved, setRecoveryResolved] = useState(false);
  const [sessionHistory, setSessionHistory] = useState<SingleSessionHistoryItem[]>([]);

  // Read-only Plan B verification inputs (does NOT trigger live draw or coin flip)
  const [verifyDateKey, setVerifyDateKey] = useState<string>(() => formatLocalDateKey());
  const [verifyTimeInput, setVerifyTimeInput] = useState<string>("");

  const settingsPanelRef = useRef<HTMLElement | null>(null);
  const timeInputRef = useRef<HTMLInputElement | null>(null);
  const coinPanelRef = useRef<HTMLElement | null>(null);
  const coinButtonRef = useRef<HTMLButtonElement | null>(null);
  const finalResultRef = useRef<HTMLElement | null>(null);
  const guideToCoin = useRef(false);
  const wasLocked = useRef(false);
  const successTimer = useRef<number | null>(null);
  const lastSavedHistoryKey = useRef<string | null>(null);

  const isFairMode = formulaMode === "fair_datetime";
  const isLocked = card?.orientationResult?.locked ?? false;
  const drawInProgress = Boolean((isFairMode ? sequenceResult : timeInput || sequenceResult) || card || isFlipping) && !isLocked;

  // Tick live clock while waiting to draw in Plan B mode
  useEffect(() => {
    if (!isActive || !isFairMode || sequenceResult || isLocked) return;
    setLiveClock(captureCurrentClock());
    const timer = window.setInterval(() => {
      setLiveClock(captureCurrentClock());
    }, 250);
    return () => window.clearInterval(timer);
  }, [isActive, isFairMode, sequenceResult, isLocked]);

  // Read-only Plan B verification lookup
  const verifyPreview = useMemo(() => {
    if (!verifyTimeInput.trim()) return null;
    const parsed = parseTimeWithSecondsInput(verifyTimeInput);
    const derivedWeekday = getWeekdayFromDateKey(verifyDateKey);
    if (!parsed || !derivedWeekday) {
      return { valid: false as const, message: "請輸入完整日期與 6 位數字時間（HH:MM:SS，例如 23:35:19）。" };
    }
    const seq = calculateFairSingleSequence(verifyDateKey, parsed.hour, parsed.minute, parsed.second);
    const previewCard = buildSingleDrawCard(seq, derivedWeekday);
    return {
      valid: true as const,
      weekday: derivedWeekday,
      sequenceResult: seq,
      card: previewCard,
    };
  }, [verifyDateKey, verifyTimeInput]);

  useEffect(() => {
    if (!isActive || recoveryResolved) return;
    const result = loadDraftDraw(draftContextId);
    if ((result.status === "valid" || result.status === "expired") && result.draft.mode !== "single") {
      setRecoveryResult({ status: "none" });
      setRecoveryResolved(true);
      return;
    }
    setRecoveryResult(result);
    setRecoveryResolved(result.status === "none");
  }, [draftContextId, isActive, recoveryResolved]);

  useEffect(() => {
    const hasValidTime = isFairMode
      ? Boolean(sequenceResult && parseTimeWithSecondsInput(timeInput))
      : Boolean(parseTimeInput(timeInput));
    if (!isActive || !recoveryResolved || !hasValidTime || isLocked) return;
    try {
      saveDraftDraw({
        mode: "single",
        contextId: draftContextId,
        questionGroupName: draftQuestionGroupName,
        observationDate: new Date().toISOString(),
        formulaMode,
        drawDateKey,
        drawTime: timeInput,
        weekday,
        sequenceResult,
        validationIssues: [],
        cards: card ? [card] : [],
        progress: sequenceResult ? "sequences_ready" : "time_entered",
      });
      setDraftError(null);
    } catch (reason) {
      setDraftError(reason instanceof Error ? `未完成抽牌暫存失敗：${reason.message}` : "未完成抽牌暫存失敗。");
    }
  }, [
    card,
    draftContextId,
    draftQuestionGroupName,
    drawDateKey,
    formulaMode,
    isActive,
    isFairMode,
    isLocked,
    recoveryResolved,
    sequenceResult,
    timeInput,
    weekday,
  ]);

  useEffect(() => {
    if (isLocked) clearDraftDraw(draftContextId);
  }, [draftContextId, isLocked]);

  const showTemporarySuccess = useCallback((message: string) => {
    setSuccessMessage(message);
    if (successTimer.current !== null) window.clearTimeout(successTimer.current);
    successTimer.current = window.setTimeout(() => setSuccessMessage(null), 1800);
  }, []);

  useEffect(() => () => {
    if (successTimer.current !== null) window.clearTimeout(successTimer.current);
  }, []);

  useEffect(() => {
    onProgressChange?.(drawInProgress);
  }, [drawInProgress, onProgressChange]);

  useEffect(() => {
    if (isActive && !isFairMode && !sequenceResult) {
      window.requestAnimationFrame(() => timeInputRef.current?.focus());
    }
  }, [isActive, isFairMode, sequenceResult]);

  useEffect(() => {
    if (!isActive || !drawInProgress) return;
    const message = "目前單抽尚未完成，離開後本次未完成操作可能遺失。確定要離開嗎？";
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const handleRouteChange = (event: Event) => {
      if (!window.confirm(message)) event.preventDefault();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("tarot:before-route-change", handleRouteChange);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("tarot:before-route-change", handleRouteChange);
    };
  }, [drawInProgress, isActive]);

  useEffect(() => {
    if (!guideToCoin.current || !card || isLocked) return;
    guideToCoin.current = false;
    window.requestAnimationFrame(() => {
      coinPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      window.setTimeout(() => coinButtonRef.current?.focus({ preventScroll: true }), 300);
    });
  }, [card, isLocked]);

  useEffect(() => {
    if (!isLocked || wasLocked.current || !card || !sequenceResult) {
      wasLocked.current = isLocked;
      return;
    }
    wasLocked.current = true;
    setCoinCollapsed(true);

    const historyKey = `${drawDateKey}|${timeInput}|${card.orientationResult?.stoppedAt ?? ""}`;
    if (lastSavedHistoryKey.current !== historyKey) {
      lastSavedHistoryKey.current = historyKey;
      setSessionHistory((prev) => [
        ...prev,
        {
          id: `${drawDateKey}-${timeInput}-${prev.length + 1}`,
          order: prev.length + 1,
          dateKey: drawDateKey,
          drawTime: timeInput,
          weekday,
          formulaMode,
          seedHex: sequenceResult.seedHex,
          card,
        },
      ]);
    }

    showTemporarySuccess("單抽正逆位判定已完成，最終結果已鎖定。");
    window.requestAnimationFrame(() => finalResultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [card, drawDateKey, formulaMode, isLocked, sequenceResult, showTemporarySuccess, timeInput, weekday]);

  // Plan B instant second-locked draw handler
  const handleInstantPlanBDraw = async () => {
    if (isLocked || isFlipping || operationStatus) return;
    if (sequenceResult && !window.confirm("重新鎖定當下秒數將清除目前尚未完成的正逆位操作，是否繼續？")) return;

    const snap = captureCurrentClock();
    const lastCompleted = sessionHistory[sessionHistory.length - 1];
    if (
      lastCompleted
      && lastCompleted.formulaMode === "fair_datetime"
      && lastCompleted.dateKey === snap.dateKey
      && lastCompleted.drawTime === snap.formattedTime
    ) {
      setFormError(`秒數 ${snap.formattedTime} 剛完成過一次單抽，請稍候 1 秒再抽取下一張。`);
      return;
    }

    setOperationStatus("正在鎖定當下秒數並計算單抽序號…");
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));

    const result = calculateFairSingleSequence(snap.dateKey, snap.hour, snap.minute, snap.second);
    const issue = getSingleSequenceIssue(result);

    setLiveClock(snap);
    setDrawDateKey(snap.dateKey);
    setTimeInput(snap.formattedTime);
    setWeekday(snap.weekday);
    setSequenceResult(result);
    setFormError(issue);
    setCard(issue ? null : buildSingleDrawCard(result, snap.weekday));
    setCopyMessage(null);
    setSettingsCollapsed(!issue);
    setSequenceCollapsed(!issue);
    setCoinCollapsed(false);
    wasLocked.current = false;
    if (!issue) {
      guideToCoin.current = true;
      showTemporarySuccess(`已鎖定 ${snap.formattedTime} 產生單抽序號，請翻轉硬幣決定正逆位。`);
    }
    setOperationStatus(null);
  };

  // Legacy manual HH:MM calculate handler
  const handleLegacyCalculate = async () => {
    if (isLocked || isFlipping || operationStatus || (sequenceResult && !window.confirm("重新計算將清除目前的單抽序號與操作，是否繼續？"))) return;
    const parsedTime = parseTimeInput(timeInput);
    if (!parsedTime) {
      setFormError("請輸入有效時間，格式需為 HH:MM，且小時 00～23、分鐘 00～59。");
      setSequenceResult(null);
      setCard(null);
      return;
    }
    setOperationStatus("正在計算單抽序號…");
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    const result = calculateSingleSequenceByMode("legacy_time", parsedTime.hour, parsedTime.minute, drawDateKey);
    const issue = getSingleSequenceIssue(result);
    setOperationStatus(issue ? null : "正在產生牌卡…");
    if (!issue) await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    setSequenceResult(result);
    setFormError(issue);
    setCard(issue ? null : buildSingleDrawCard(result, weekday));
    setCopyMessage(null);
    setSettingsCollapsed(!issue);
    setSequenceCollapsed(!issue);
    setCoinCollapsed(false);
    wasLocked.current = false;
    if (!issue) {
      guideToCoin.current = true;
      showTemporarySuccess("單抽序號計算完成，已前往正逆位操作。");
    }
    setOperationStatus(null);
  };

  const handleFormulaModeChange = (mode: DrawFormulaMode) => {
    if (isLocked || isFlipping) return;
    setFormulaMode(mode);
    saveDrawFormulaMode(mode);
    setFormError(null);
    setSequenceResult(null);
    setCard(null);
    setCopyMessage(null);
    if (mode === "fair_datetime") {
      const snap = captureCurrentClock();
      setLiveClock(snap);
      setDrawDateKey(snap.dateKey);
      setTimeInput("");
      setWeekday(snap.weekday);
    } else if (timeInput.length > 5) {
      setTimeInput(timeInput.slice(0, 5));
    }
  };

  const handleDrawDateChange = (nextDateKey: string) => {
    if (isLocked || isFlipping) return;
    setDrawDateKey(nextDateKey);
    const derivedWeekday = getWeekdayFromDateKey(nextDateKey);
    if (derivedWeekday) setWeekday(derivedWeekday);
    setFormError(null);
    setSequenceResult(null);
    setCard(null);
    setCopyMessage(null);
  };

  const handleUseCurrentDateTime = () => {
    if (isLocked || isFlipping) return;
    const now = new Date();
    setDrawDateKey(formatLocalDateKey(now));
    setTimeInput(`${padTwoDigits(now.getHours())}:${padTwoDigits(now.getMinutes())}`);
    setWeekday(getSystemWeekday(now));
    setFormError(null);
    setSequenceResult(null);
    setCard(null);
    setCopyMessage(null);
  };

  const handleWeekdayChange = (value: WeekdayKey) => {
    if (isLocked) return;
    setWeekday(value);
    setCopyMessage(null);
    if (sequenceResult && !getSingleSequenceIssue(sequenceResult)) {
      setCard(buildSingleDrawCard(sequenceResult, value, card ?? undefined));
    }
  };

  const handleStop = () => {
    if (!card || !flipStartedAt) return;
    const prevLocked = Boolean(card.orientationResult?.locked);
    const nextOrientation = finalizeCoinFlip(flipStartedAt, card.orientationResult);
    if (!prevLocked) {
      const entry = recordRngAuditEvent({ mode: "single", position: 1, result: nextOrientation });
      void import("../storage/rngAuditCloudSync").then((module) => module.queueAndSyncRngAuditEntry(entry));
    }
    setCard({
      ...card,
      orientationResult: nextOrientation,
    });
    setIsFlipping(false);
  };

  const resetActiveDraw = useCallback(() => {
    const snap = captureCurrentClock();
    setLiveClock(snap);
    setDrawDateKey(snap.dateKey);
    setTimeInput("");
    setWeekday(snap.weekday);
    setFormError(null);
    setSequenceResult(null);
    setCard(null);
    setIsFlipping(false);
    setFlipStartedAt(null);
    setCopyMessage(null);
    setCopying(false);
    setSettingsCollapsed(false);
    setSequenceCollapsed(false);
    setCoinCollapsed(false);
    setSuccessMessage(null);
    guideToCoin.current = false;
    wasLocked.current = false;
    clearDraftDraw(draftContextId);
  }, [draftContextId]);

  const handleRestart = () => {
    // Once locked in Plan B mode, the completed draw is already kept in sessionHistory,
    // so starting the next draw within the same minute requires zero confirmation friction.
    if (!isLocked || !isFairMode) {
      if (!window.confirm("開始新的單抽將清除目前的設定、序號與已鎖定結果，是否繼續？")) return;
    }
    resetActiveDraw();
    window.requestAnimationFrame(() => settingsPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const handleRestoreDraft = () => {
    if (recoveryResult.status !== "valid" && recoveryResult.status !== "expired") return;
    const draft = recoveryResult.draft;
    if (draft.formulaMode) setFormulaMode(draft.formulaMode);
    if (draft.drawDateKey) setDrawDateKey(draft.drawDateKey);
    setTimeInput(draft.drawTime);
    setWeekday(draft.weekday);
    setSequenceResult(draft.sequenceResult as SingleSequenceResult | null);
    setCard(draft.cards[0] ?? null);
    setSettingsCollapsed(Boolean(draft.sequenceResult));
    setSequenceCollapsed(Boolean(draft.sequenceResult));
    setCoinCollapsed(false);
    setRecoveryResult({ status: "none" });
    setRecoveryResolved(true);
    showTemporarySuccess(`已恢復上次未完成的抽牌進度。已恢復進度：${draft.cards.filter((item) => item.orientationResult?.locked).length} / 1`);
    guideToCoin.current = Boolean(draft.cards[0] && !draft.cards[0].orientationResult?.locked);
  };

  const handleDiscardDraft = () => {
    if (recoveryResult.status !== "invalid" && !window.confirm("這會清除尚未完成的抽牌進度，已完成的正逆位也會被清除。是否確定？")) return;
    clearDraftDraw(draftContextId);
    setRecoveryResult({ status: "none" });
    setRecoveryResolved(true);
    showTemporarySuccess("已清除未完成抽牌。");
    if (!isFairMode) {
      window.requestAnimationFrame(() => timeInputRef.current?.focus());
    }
  };

  const handleCopy = async () => {
    if (!card || !isLocked || copying) return;
    setCopying(true);
    try {
      await navigator.clipboard.writeText(
        buildSingleCopyText(timeInput, weekday, card, {
          dateKey: isFairMode ? drawDateKey : undefined,
          seedHex: sequenceResult?.seedHex,
          formulaMode,
        }),
      );
      setCopyMessageTone("success");
      setCopyMessage("單抽結果已複製到剪貼簿。");
      window.setTimeout(() => setCopyMessage(null), 1500);
    } catch (error) {
      console.error(error);
      setCopyMessageTone("error");
      setCopyMessage("複製失敗，瀏覽器可能未允許剪貼簿權限，請確認權限後再試一次。");
    } finally {
      setCopying(false);
    }
  };

  const handleCopyBatch = async () => {
    if (sessionHistory.length === 0 || copying) return;
    setCopying(true);
    try {
      await navigator.clipboard.writeText(buildSingleBatchCopyText(sessionHistory));
      setCopyMessageTone("success");
      setCopyMessage(`已複製本次全部 ${sessionHistory.length} 張單抽結果。`);
      window.setTimeout(() => setCopyMessage(null), 1800);
    } catch (error) {
      console.error(error);
      setCopyMessageTone("error");
      setCopyMessage("複製失敗，瀏覽器可能未允許剪貼簿權限。");
    } finally {
      setCopying(false);
    }
  };

  const displayDate = (sequenceResult?.dateKey ?? liveClock.dateKey).replace(/-/g, "/");
  const displayTime = sequenceResult ? timeInput : liveClock.formattedTime;
  const displayWeekday = sequenceResult ? weekday : liveClock.weekday;
  const settingsDisabled = isLocked || isFlipping || Boolean(operationStatus);

  return (
    <div className="draw-module single-draw-module">
      {recoveryResult.status !== "none" ? (
        <DrawDraftRecoveryPanel
          result={recoveryResult}
          onRestore={recoveryResult.status === "invalid" ? undefined : handleRestoreDraft}
          onDiscard={handleDiscardDraft}
        />
      ) : null}

      {isFairMode ? (
        settingsCollapsed ? (
          <section
            ref={settingsPanelRef}
            className="draw-collapsed-strip"
            aria-label="步驟 1 單抽設定摘要"
          >
            <div className="draw-collapsed-left">
              <span className="draw-check-orb" aria-hidden="true">✓</span>
              <strong>步驟 1 單抽設定</strong>
              <span>Plan B 秒級鎖定 · {displayDate} {displayTime} · {getWeekdayLabel(displayWeekday)}</span>
            </div>
            <button
              className="ghost-button compact-button"
              type="button"
              onClick={() => setSettingsCollapsed(false)}
            >
              展開查看
            </button>
          </section>
        ) : (
        <section
          ref={settingsPanelRef}
          className="panel draw-panel draw-settings-panel single-planb-panel"
        >
          <div className="section-heading draw-step-heading">
            <div>
              <p className="eyebrow">步驟 1</p>
              <h2>單抽設定（Plan B 秒級鎖定）</h2>
            </div>
            <div className="draw-step-head-right">
              <span className="draw-step-meta-tag">方案 B · 精準至秒數鎖定</span>
              <button
                className="ghost-button compact-button"
                type="button"
                onClick={() => setSettingsCollapsed(true)}
              >
                收合
              </button>
            </div>
          </div>

            <>
              <div className="draw-formula-switcher" role="group" aria-label="單抽序號公式模式">
                <button
                  type="button"
                  className="draw-formula-pill is-active"
                  aria-pressed={true}
                  disabled={settingsDisabled}
                  onClick={() => handleFormulaModeChange("fair_datetime")}
                >
                  <span className="draw-formula-pill-top">
                    <strong>公平日期時間（方案 B · 鎖定秒數）</strong>
                    <em className="draw-formula-rec-tag">推薦</em>
                  </span>
                  <small>以當下 YYYY/MM/DD HH:MM:SS 即時鎖定抽牌，同分鐘連抽 2～3 次不撞號</small>
                </button>
                <button
                  type="button"
                  className="draw-formula-pill"
                  aria-pressed={false}
                  disabled={settingsDisabled}
                  onClick={() => handleFormulaModeChange("legacy_time")}
                >
                  <span className="draw-formula-pill-top">
                    <strong>舊版純時間公式</strong>
                  </span>
                  <small>手動輸入 HH:MM 四則運算，保留供早期紀錄對照與回推</small>
                </button>
              </div>

              <div className={`single-live-clock-card ${sequenceResult ? "is-locked-clock" : ""}`}>
                <div className="single-live-clock-head">
                  <span className={`single-live-badge ${sequenceResult ? "is-frozen" : "is-ticking"}`}>
                    <i className="single-live-dot" aria-hidden="true" />
                    {sequenceResult ? "已鎖定本次抽牌時間戳記" : "當下系統時間即時同步（鎖定至秒）"}
                  </span>
                  <span className="single-live-weekday">{getWeekdayLabel(displayWeekday)} · 115 年亂序表</span>
                </div>

                <div className="single-live-clock-display" aria-live="off">
                  <span className="single-live-date">{displayDate}</span>
                  <strong className="single-live-time">{displayTime}</strong>
                </div>

                <p className="single-live-clock-hint">
                  單張抽牌僅能以點擊當下的精準秒數鎖定抽牌，確保同一分鐘內連續補抽多張皆具獨立性且可依時間戳記重算驗證。
                </p>
              </div>

              {formError ? <StatusMessage tone="error" message={formError} /> : null}

              <div className="draw-settings-actions">
                <button
                  className="primary-button draw-submit-button"
                  type="button"
                  disabled={settingsDisabled}
                  onClick={() => void handleInstantPlanBDraw()}
                >
                  {sequenceResult ? "已鎖定秒數" : "鎖定當下秒數抽一張"}
                </button>
                {settingsDisabled ? (
                  <small className="draw-disabled-reason">
                    {isFlipping
                      ? "硬幣翻轉中，請待本次單抽完成。"
                      : isLocked
                        ? "本次結果已鎖定，請點下方「再抽下一張（當下秒數）」。"
                        : operationStatus ?? ""}
                  </small>
                ) : null}
              </div>

              <details className="details-panel single-verify-drawer">
                <summary>依時間回推驗證單抽牌卡（Plan B 唯讀查核）</summary>
                <div className="details-content single-verify-content">
                  <p className="single-verify-note">
                    僅供事後依已記錄的日期與秒數（HH:MM:SS）重算核對對應牌卡，不觸發實際抽牌或正逆位判定。
                  </p>
                  <div className="single-verify-grid">
                    <label className="field">
                      <span className="field-label">驗證日期</span>
                      <input
                        className="text-input draw-input"
                        type="date"
                        value={verifyDateKey}
                        onChange={(event) => setVerifyDateKey(event.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">驗證時間（含秒 HH:MM:SS）</span>
                      <input
                        className="text-input draw-input"
                        type="text"
                        inputMode="numeric"
                        maxLength={8}
                        placeholder="請輸入 23:35:19"
                        value={verifyTimeInput}
                        onChange={(event) => setVerifyTimeInput(formatTimeWithSecondsInput(event.target.value))}
                      />
                    </label>
                  </div>
                  {verifyPreview ? (
                    verifyPreview.valid ? (
                      <div className="single-verify-result">
                        <div className="single-verify-result-main">
                          <TarotCardSuitMarker cardName={verifyPreview.card.mapping.cardName} showLabel />
                          <strong>{verifyPreview.card.mapping.cardName}</strong>
                        </div>
                        <div className="single-verify-result-meta">
                          <span>序號 {verifyPreview.sequenceResult.formattedSequence}</span>
                          <span>牌號 {verifyPreview.card.mapping.cardNumber}</span>
                          <span>{getWeekdayLabel(verifyPreview.weekday)}</span>
                          <span>雜湊 #{verifyPreview.sequenceResult.seedHex}</span>
                        </div>
                      </div>
                    ) : (
                      <p className="single-verify-hint">{verifyPreview.message}</p>
                    )
                  ) : null}
                </div>
              </details>
            </>
        </section>
        )
      ) : (
        <div ref={(el) => { settingsPanelRef.current = el; }}>
          <DrawSettings
            formulaMode={formulaMode}
            drawDateKey={drawDateKey}
            timeInput={timeInput}
            weekday={weekday}
            systemWeekday={systemWeekday}
            error={formError}
            inputRef={timeInputRef}
            collapsed={settingsCollapsed}
            onToggleCollapsed={() => setSettingsCollapsed((value) => !value)}
            disabled={settingsDisabled}
            disabledReason={isFlipping ? "抽牌進行中，暫時不能重新計算。" : isLocked ? "結果已鎖定，請先開始新的單抽。" : undefined}
            submitLabel="計算單抽序號"
            onFormulaModeChange={handleFormulaModeChange}
            onDrawDateChange={handleDrawDateChange}
            onUseCurrentDateTime={handleUseCurrentDateTime}
            onTimeInputChange={(value) => {
              setTimeInput(formatTimeInput(value));
              setFormError(null);
              setSequenceResult(null);
              setCard(null);
              setCopyMessage(null);
            }}
            onWeekdayChange={handleWeekdayChange}
            onSubmit={() => void handleLegacyCalculate()}
          />
        </div>
      )}

      {successMessage ? <StatusMessage tone="success" message={successMessage} /> : null}
      {operationStatus ? <StatusMessage tone="info" message={operationStatus} /> : null}
      {draftError ? <StatusMessage tone="error" message={draftError} onDismiss={() => setDraftError(null)} /> : null}

      {sequenceResult ? (
        sequenceCollapsed ? (
          <section className="draw-collapsed-strip" aria-label="步驟 2 單抽序號摘要">
            <div className="draw-collapsed-left">
              <span className="draw-check-orb" aria-hidden="true">✓</span>
              <strong>步驟 2 單抽序號</strong>
              <span className="draw-collapsed-seq-chips">
                <b>{sequenceResult.formattedSequence}</b>
              </span>
              {sequenceResult.seedHex ? <span>#{sequenceResult.seedHex}</span> : null}
            </div>
            <button
              className="ghost-button compact-button"
              type="button"
              onClick={() => setSequenceCollapsed(false)}
            >
              展開計算過程
            </button>
          </section>
        ) : (
          <section className="panel draw-panel single-sequence-panel">
            <div className="section-heading draw-step-heading">
              <div><p className="eyebrow">步驟 2</p><h2>單抽序號計算結果</h2></div>
              <button
                className="ghost-button compact-button"
                type="button"
                onClick={() => setSequenceCollapsed(true)}
              >
                收合
              </button>
            </div>
            <article className="sequence-card single-sequence-card">
              <span>單抽序號</span>
              <strong>{sequenceResult.formattedSequence}</strong>
            </article>
            {formError ? (
              <StatusMessage tone="error" message={formError} />
            ) : (
              <StatusMessage tone="success" message="序號有效，已可進行正逆位硬幣操作。" />
            )}
            <details className="details-panel">
              <summary>查看計算過程</summary>
              <div className="details-content"><p>{sequenceResult.explanation}</p></div>
            </details>
          </section>
        )
      ) : null}

      {card ? (
        coinCollapsed ? (
          <section className="draw-collapsed-strip" ref={coinPanelRef} aria-label="步驟 3 正逆位判定摘要">
            <div className="draw-collapsed-left">
              <span className="draw-check-orb" aria-hidden="true">✓</span>
              <strong>步驟 3 決定正逆位</strong>
              <span>正逆位判定已完成</span>
            </div>
            <button
              className="ghost-button compact-button"
              type="button"
              onClick={() => setCoinCollapsed(false)}
            >
              展開查看
            </button>
          </section>
        ) : (
          <section
            className="panel draw-panel coin-operation-panel single-coin-panel"
            ref={coinPanelRef}
          >
            <div className="section-heading draw-step-heading">
              <div><p className="eyebrow">步驟 3</p><h2>決定正逆位</h2></div>
              <button
                className="ghost-button compact-button"
                type="button"
                onClick={() => setCoinCollapsed(true)}
              >
                收合
              </button>
            </div>
            <p className="section-description">點擊開始後將自動完成抽牌，以硬幣正面決定正位、反面決定逆位。</p>
            <div className="single-coin-wrap">
              <CoinFlipCard
                card={card}
                canInteract={!isLocked}
                isFlipping={isFlipping}
                buttonRef={coinButtonRef}
                disabledReason="請先取得有效單抽序號"
                onStart={() => {
                  setFlipStartedAt(new Date().toISOString());
                  setIsFlipping(true);
                  setCopyMessage(null);
                }}
                onStop={handleStop}
              />
            </div>
            <div className="coin-lock-note">
              <FontAwesomeIcon className="coin-lock-icon" icon={faLock} aria-hidden="true" />
              <span>抽牌完成後結果立即鎖定；如需同分鐘連續補抽，完成後按「再抽下一張（當下秒數）」即可。</span>
            </div>
          </section>
        )
      ) : null}

      {card && isLocked ? (() => {
        const singleSuit = getCardSuitKey(card.mapping.cardName);
        return (
        <section className="panel draw-panel final-results-panel single-final-panel" ref={finalResultRef}>
          <div className="section-heading draw-step-heading">
            <div>
              <p className="eyebrow">步驟 4</p>
              <h2>最終單抽結果</h2>
            </div>
          </div>
          <article className={`final-card single-final-card is-suit-${singleSuit}`}>
            <div className="final-card-header">
              <div className="final-card-title-group">
                <h3>單抽牌卡</h3>
                <TarotCardSuitMarker cardName={card.mapping.cardName} suit={singleSuit} showLabel />
              </div>
              <span
                className={`final-card-chip ${
                  card.orientationResult?.orientation === "upright" ? "is-upright" : "is-reversed"
                }`}
              >
                {card.orientationResult?.orientation === "upright" ? "正位" : "逆位"}
              </span>
            </div>
            <strong className={`final-card-name${singleSuit === "major" ? " is-major-name" : ""}`}>{card.mapping.cardName}</strong>
            <div className="final-card-meta">
              <span>序號 {card.formattedSequence}</span>
              <span>牌號 {card.mapping.cardNumber}</span>
              <span>硬幣 {card.orientationResult?.coinSide === "heads" ? "正面" : "反面"}</span>
              <span>抽牌時間 {isFairMode ? `${drawDateKey.replace(/-/g, "/")} ${timeInput}` : timeInput}</span>
              <span>對照表 {getWeekdayLabel(weekday)}</span>
              {sequenceResult?.seedHex ? <span>雜湊 #{sequenceResult.seedHex}</span> : null}
            </div>
          </article>
          <div className="actions-row final-actions-row">
            <button className="primary-button" type="button" onClick={handleRestart}>
              {isFairMode ? "✦ 再抽下一張（當下秒數）" : "開始新的單抽"}
            </button>
            <button className="ghost-button" type="button" disabled={copying} onClick={() => void handleCopy()}>
              {copying ? "複製中…" : "複製單抽結果"}
            </button>
          </div>
        </section>
        );
      })() : null}

      {sessionHistory.length > 0 ? (
        <section className="panel draw-panel single-history-panel">
          <div className="section-heading draw-step-heading">
            <div>
              <p className="eyebrow">本次暫存</p>
              <h2>本次連續單抽紀錄（共 {sessionHistory.length} 張）</h2>
            </div>
            <div className="single-history-actions">
              <button
                className="ghost-button compact-button"
                type="button"
                disabled={copying}
                onClick={() => void handleCopyBatch()}
              >
                複製全部
              </button>
              <button
                className="ghost-button compact-button"
                type="button"
                onClick={() => {
                  if (window.confirm("確定清空本次頁面的連續單抽暫存紀錄嗎？")) {
                    setSessionHistory([]);
                  }
                }}
              >
                清空
              </button>
            </div>
          </div>
          <ol className="single-history-list">
            {sessionHistory.map((item) => {
              const isUpright = item.card.orientationResult?.orientation === "upright";
              const itemSuit = getCardSuitKey(item.card.mapping.cardName);
              return (
                <li key={item.id} className="single-history-item">
                  <span className="single-history-order">#{item.order}</span>
                  <span className="single-history-time">{item.drawTime}</span>
                  <span className="single-history-seq">序號 {item.card.formattedSequence}</span>
                  <span className={`single-history-card is-suit-${itemSuit}`}>
                    <TarotCardSuitMarker cardName={item.card.mapping.cardName} suit={itemSuit} />
                    <strong>{item.card.mapping.cardName}</strong>
                  </span>
                  <span className={`final-card-chip ${isUpright ? "is-upright" : "is-reversed"}`}>
                    {isUpright ? "正位" : "逆位"}
                  </span>
                  {item.seedHex ? <span className="single-history-seed">#{item.seedHex}</span> : null}
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      {copyMessage ? <StatusMessage tone={copyMessageTone} message={copyMessage} /> : null}
    </div>
  );
}
