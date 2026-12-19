import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DrawFormulaDropdown } from "../../../components/DrawFormulaDropdown";
import { DrawSettings } from "../../../components/DrawSettings";
import { StatusMessage } from "../../../components/StatusMessage";
import {
  getCardSuitKey,
  SUIT_VISUAL_INFO,
  TarotCardSuitMarker,
  TarotElementIcon,
} from "../../../components/ui/TarotCardSuitMarker";
import { getTarotCardEnglishDisplay } from "../../../data/tarotCardCatalog";
import { finalizeCoinFlip } from "../../../logic/flipCoin";
import { DEFAULT_DRAW_FORMULA_MODE, padTwoDigits } from "../../../logic/generateSequences";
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
import { createSequentialSingleImportDraft } from "../../records/logic/drawResultImport";
import { saveTarotImportDraft } from "../../records/storage/tarotImportDraftStorage";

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

function StageOrnamentLayer({ accent = "gold" }: { accent?: "gold" | "emerald" }) {
  return (
    <div className="single-stage-ornament-layer" aria-hidden="true">
      <span className="single-stage-corner tl" />
      <span className="single-stage-corner tr" />
      <span className="single-stage-corner bl" />
      <span className="single-stage-corner br" />
      <svg className="single-stage-celestial-bg" viewBox="0 0 220 220" fill="none">
        <circle cx="110" cy="110" r="92" stroke="#e5c158" strokeWidth="0.9" strokeDasharray="3 6" />
        <circle
          cx="110"
          cy="110"
          r="68"
          stroke={accent === "emerald" ? "#34d399" : "#e5c158"}
          strokeWidth="0.7"
          opacity={accent === "emerald" ? "0.55" : "0.65"}
        />
        <circle cx="110" cy="110" r="44" stroke="#e5c158" strokeWidth="0.6" strokeDasharray="2 5" opacity="0.5" />
        <path d="M110 8V28M110 192V212M8 110H28M192 110H212" stroke="#e5c158" strokeWidth="0.8" opacity="0.6" />
        <path d="M110 14L112 19L117 21L112 23L110 28L108 23L103 21L108 19Z" fill="#f8e3a0" />
        <path d="M36 44L37.4 47.4L40.8 48.8L37.4 50.2L36 53.6L34.6 50.2L31.2 48.8L34.6 47.4Z" fill="#e5c158" />
        <path
          d="M178 164L179.4 167.4L182.8 168.8L179.4 170.2L178 173.6L176.6 170.2L173.2 168.8L176.6 167.4Z"
          fill={accent === "emerald" ? "#6ee7b7" : "#e5c158"}
        />
      </svg>
    </div>
  );
}

export function SingleCardDrawModule({
  isActive = true,
  onProgressChange,
  draftContextId = "draw-tool",
  draftQuestionGroupName = "一般單抽",
}: Props) {
  const systemWeekday = useMemo(() => getSystemWeekday(), []);
  const [formulaMode, setFormulaMode] = useState<DrawFormulaMode>(DEFAULT_DRAW_FORMULA_MODE);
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
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [operationStatus, setOperationStatus] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [recoveryResult, setRecoveryResult] = useState<DrawDraftLoadResult>({ status: "none" });
  const [recoveryResolved, setRecoveryResolved] = useState(false);
  const [sessionHistory, setSessionHistory] = useState<SingleSessionHistoryItem[]>([]);
  const [sessionId, setSessionId] = useState<string>(() => `sgl_sess_${Date.now().toString(36)}`);
  const [sessionWasReset, setSessionWasReset] = useState(false);
  const [lastExcludedSnapshot, setLastExcludedSnapshot] = useState<number[]>([]);
  const [lastRngEventId, setLastRngEventId] = useState<string | null>(null);

  // Read-only Plan B verification inputs (does NOT trigger live draw or coin flip)
  const [verifyDateKey, setVerifyDateKey] = useState<string>(() => formatLocalDateKey());
  const [verifyTimeInput, setVerifyTimeInput] = useState<string>("");
  const [verifyExcludedInput, setVerifyExcludedInput] = useState<string>("");

  const altarPanelRef = useRef<HTMLElement | null>(null);
  const timeInputRef = useRef<HTMLInputElement | null>(null);
  const coinButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasLocked = useRef(false);
  const successTimer = useRef<number | null>(null);
  const flipStopRef = useRef<() => void>(() => undefined);
  const lastSavedHistoryKey = useRef<string | null>(null);

  const isFairMode = formulaMode === "fair_datetime";
  const isLocked = card?.orientationResult?.locked ?? false;
  const drawInProgress = Boolean((isFairMode ? sequenceResult : timeInput || sequenceResult) || card || isFlipping) && !isLocked;

  // Determine current 3-step stage (1: Lock, 2: Blind Coin Flip, 3: Revealed)
  const activeStep: 1 | 2 | 3 = card && isLocked ? 3 : card ? 2 : 1;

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
    const excluded = verifyExcludedInput
      .split(/[\s,，、]+/)
      .map((token) => Number(token.trim()))
      .filter((num) => Number.isInteger(num) && num >= 1 && num <= 78);
    const seq = calculateFairSingleSequence(verifyDateKey, parsed.hour, parsed.minute, parsed.second, excluded);
    const previewCard = buildSingleDrawCard(seq, derivedWeekday);
    return {
      valid: true as const,
      weekday: derivedWeekday,
      sequenceResult: seq,
      card: previewCard,
    };
  }, [verifyDateKey, verifyExcludedInput, verifyTimeInput]);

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
    if (!isLocked || wasLocked.current || !card || !sequenceResult) {
      wasLocked.current = isLocked;
      return;
    }
    wasLocked.current = true;

    const historyKey = `${drawDateKey}|${timeInput}|${card.orientationResult?.stoppedAt ?? ""}`;
    if (lastSavedHistoryKey.current !== historyKey) {
      lastSavedHistoryKey.current = historyKey;
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || null;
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
          excludedSequencesSnapshot: [...lastExcludedSnapshot],
          perCardDrawResultId: `SGL-${drawDateKey.replace(/-/g, "")}-${timeInput.replace(/:/g, "")}-${prev.length + 1}`,
          orientationRngEventId: lastRngEventId,
          timezone: tz,
          card,
        },
      ]);
    }
  }, [card, drawDateKey, formulaMode, isLocked, lastExcludedSnapshot, lastRngEventId, sequenceResult, timeInput, weekday]);

  const handleStop = useCallback(() => {
    if (!card || !flipStartedAt) return;
    const prevLocked = Boolean(card.orientationResult?.locked);
    const nextOrientation = finalizeCoinFlip(flipStartedAt, card.orientationResult);
    if (!prevLocked) {
      const entry = recordRngAuditEvent({ mode: "single", position: 1, result: nextOrientation });
      setLastRngEventId(entry?.id ?? null);
      void import("../storage/rngAuditCloudSync").then((module) => module.queueAndSyncRngAuditEntry(entry));
    }
    setCard({
      ...card,
      orientationResult: nextOrientation,
    });
    setIsFlipping(false);
  }, [card, flipStartedAt]);

  flipStopRef.current = handleStop;

  useEffect(() => {
    if (!isFlipping) return;
    const timer = window.setTimeout(() => flipStopRef.current(), 900);
    return () => window.clearTimeout(timer);
  }, [isFlipping]);

  const handleStartCoinFlip = () => {
    if (!card || isLocked || isFlipping) return;
    setFlipStartedAt(new Date().toISOString());
    setIsFlipping(true);
    setCopyMessage(null);
  };

  // Plan B instant second-locked draw handler
  const handleInstantPlanBDraw = async () => {
    if (isLocked || isFlipping || operationStatus) return;
    if (sequenceResult && !window.confirm("重新鎖定當下秒數將清除目前尚未完成的正逆位操作，是否繼續？")) return;

    const snap = captureCurrentClock();
    const drawnCardNames = new Set(sessionHistory.map((item) => item.card.mapping.cardName));
    if (drawnCardNames.size >= 78) {
      setFormError("本次暫存已抽滿全部 78 張牌，請先點擊右側「清空」重新洗牌。");
      return;
    }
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

    setOperationStatus("正在鎖定當下秒數…");
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));

    const excludedSequences = sessionHistory.map((item) => item.card.sequenceValue);
    setLastExcludedSnapshot(excludedSequences);
    setLastRngEventId(null);
    const result = calculateFairSingleSequence(
      snap.dateKey,
      snap.hour,
      snap.minute,
      snap.second,
      excludedSequences,
    );
    const issue = getSingleSequenceIssue(result);

    setLiveClock(snap);
    setDrawDateKey(snap.dateKey);
    setTimeInput(snap.formattedTime);
    setWeekday(snap.weekday);
    setSequenceResult(result);
    setFormError(issue);
    setCard(issue ? null : buildSingleDrawCard(result, snap.weekday));
    setCopyMessage(null);
    wasLocked.current = false;
    setOperationStatus(null);
    if (!issue) {
      window.requestAnimationFrame(() => coinButtonRef.current?.focus({ preventScroll: true }));
    }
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
    setSequenceResult(result);
    setFormError(issue);
    setCard(issue ? null : buildSingleDrawCard(result, weekday));
    setCopyMessage(null);
    setSettingsCollapsed(!issue);
    wasLocked.current = false;
    setOperationStatus(null);
  };

  const handleFormulaModeChange = (mode: DrawFormulaMode) => {
    if (isLocked || isFlipping) return;
    setFormulaMode(mode);
    setFormError(null);
    setSequenceResult(null);
    setCard(null);
    setCopyMessage(null);
    setSettingsCollapsed(false);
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
    setSuccessMessage(null);
    wasLocked.current = false;
    clearDraftDraw(draftContextId);
  }, [draftContextId]);

  const handleRestart = () => {
    if (!isLocked && sequenceResult) {
      if (!window.confirm("重新鎖定將清除目前尚未完成的單抽，是否繼續？")) return;
    } else if (!isFairMode) {
      if (!window.confirm("開始新的單抽將清除目前的設定、序號與已鎖定結果，是否繼續？")) return;
    }
    resetActiveDraw();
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
    setRecoveryResult({ status: "none" });
    setRecoveryResolved(true);
    showTemporarySuccess(`已恢復上次未完成的單抽進度。`);
  };

  const handleDiscardDraft = () => {
    if (recoveryResult.status !== "invalid" && !window.confirm("這會清除尚未完成的抽牌進度，是否確定？")) return;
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

  const handleCopyHistoryItem = async (item: SingleSessionHistoryItem) => {
    if (copying) return;
    setCopying(true);
    try {
      await navigator.clipboard.writeText(
        buildSingleCopyText(item.drawTime, item.weekday, item.card, {
          dateKey: item.formulaMode === "fair_datetime" ? item.dateKey : undefined,
          seedHex: item.seedHex,
          formulaMode: item.formulaMode,
        }),
      );
      setCopyMessageTone("success");
      setCopyMessage(`已複製第 #${item.order} 張（${item.card.mapping.cardName}）。`);
      window.setTimeout(() => setCopyMessage(null), 1500);
    } catch (error) {
      console.error(error);
      setCopyMessageTone("error");
      setCopyMessage("複製失敗，瀏覽器可能未允許剪貼簿權限。");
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

  /** FIX-03：將連續單抽（3 或 5 張）連同逐牌秒級時間、工作階段、排除集合、重置狀態與 RNG 事件承接至有題觀測草稿 */
  const handleImportSequentialBatch = () => {
    if (sessionHistory.length !== 3 && sessionHistory.length !== 5) return;
    try {
      const drawBatchId = `sgl_batch_${Date.now().toString(36)}`;
      const group = createSequentialSingleImportDraft({
        items: sessionHistory,
        sessionId,
        drawBatchId,
        sessionWasReset,
        questionGroupName: draftQuestionGroupName,
      });
      saveTarotImportDraft({ source: "draw_result", input: "", group });
      window.location.hash = "/import";
    } catch (reason) {
      setCopyMessageTone("error");
      setCopyMessage(reason instanceof Error ? reason.message : "無法建立連續單抽匯入草稿。");
    }
  };

  const displayTime = sequenceResult ? timeInput : liveClock.formattedTime;
  const displayWeekday = sequenceResult ? weekday : liveClock.weekday;
  const settingsDisabled = isLocked || isFlipping || Boolean(operationStatus);
  const shortWeekday = getWeekdayLabel(displayWeekday).replace(/^星期/, "週");

  const revealedSuit = card ? getCardSuitKey(card.mapping.cardName) : "major";
  const revealedSuitMeta = SUIT_VISUAL_INFO[revealedSuit];
  const revealedEnglish = card ? getTarotCardEnglishDisplay(card.mapping.cardName) : null;
  const isRevealedUpright = card?.orientationResult?.orientation === "upright";

  return (
    <div className="draw-module single-draw-module single-altar-shell">
      {recoveryResult.status !== "none" ? (
        <DrawDraftRecoveryPanel
          result={recoveryResult}
          onRestore={recoveryResult.status === "invalid" ? undefined : handleRestoreDraft}
          onDiscard={handleDiscardDraft}
        />
      ) : null}

      {/* Compact 3-Step Ribbon */}
      <nav className="single-step-ribbon" aria-label="單抽進度">
        <div className={`single-step-item${activeStep === 1 ? " is-current" : " is-done"}`}>
          <span className="single-step-num">{activeStep > 1 ? "✓" : "1"}</span>
          <strong>{isFairMode ? "秒級鎖定" : "輸入時間"}</strong>
        </div>
        <div
          className={`single-step-item${
            activeStep === 2 ? " is-current" : activeStep > 2 ? " is-done" : ""
          }`}
        >
          <span className="single-step-num">{activeStep > 2 ? "✓" : "2"}</span>
          <strong>盲抽正逆位</strong>
        </div>
        <div className={`single-step-item${activeStep === 3 ? " is-current" : ""}`}>
          <span className="single-step-num">3</span>
          <strong>揭曉與複製</strong>
        </div>
      </nav>

      {/* Legacy Plan A Setup (only when user manually switches to Plan A) */}
      {!isFairMode ? (
        <DrawSettings
          formulaMode={formulaMode}
          formulaVariant="single"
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
      ) : null}

      {/* Main 2-Column Single-Screen Altar */}
      <div className="single-altar-grid">
        {/* Left: In-place 3-state Tarot Altar */}
        <section className="panel single-altar-panel" ref={altarPanelRef}>
          {isFairMode ? (
            <div className="single-altar-top">
              <span className="single-live-pill">
                <i className={`single-live-dot${sequenceResult ? " is-frozen" : ""}`} aria-hidden="true" />
                <span>
                  {sequenceResult
                    ? `已鎖定時間戳記 ${displayTime} · ${getWeekdayLabel(displayWeekday)} · 115 年亂序表`
                    : `當下系統時間即時同步 · ${getWeekdayLabel(displayWeekday)} · 115 年亂序表`}
                </span>
              </span>
              <DrawFormulaDropdown
                formulaMode={formulaMode}
                onChange={handleFormulaModeChange}
                disabled={settingsDisabled}
                variant="single"
              />
            </div>
          ) : null}

          {/* Step 1: Awaiting Lock */}
          {activeStep === 1 ? (
            <div className="single-stage-box is-clock">
              <StageOrnamentLayer accent="gold" />
              <div className="single-stage-split">
                <div className="single-tarot-card" aria-hidden="true">
                  <div className="single-tarot-card-inner">
                    <span className="single-card-top-seq">{isFairMode ? "PLAN B · V2" : "PLAN A · LEGACY"}</span>
                    <div className="single-card-center">
                      <svg width="102" height="124" viewBox="9 4 46 56" fill="none">
                        <rect x="11" y="6" width="42" height="52" rx="6" stroke="#e5c158" strokeWidth="1.4" opacity="0.85" />
                        <rect x="14.5" y="9.5" width="35" height="45" rx="4" stroke="#e5c158" strokeWidth="0.7" opacity="0.32" />
                        <path d="M19.5 18.5V45.5M32 18.5V45.5M32 18.5H44.5M19.5 32H42" stroke="#f8e3a0" strokeWidth="2.6" strokeLinecap="round" />
                        <path d="M42 37.3L43.4 41.1L47.2 42.5L43.4 43.9L42 47.7L40.6 43.9L36.8 42.5L40.6 41.1Z" fill="#f8e3a0" />
                      </svg>
                    </div>
                    <span className="single-card-back-label">AWAITING LOCK</span>
                  </div>
                </div>

                <div className="single-stage-info">
                  <div className="single-stage-kicker">
                    {isFairMode ? "SECOND-LOCKED DRAW" : "MANUAL TIME DRAW"}
                  </div>
                  <div className="single-clock-digits" aria-live="off">
                    {isFairMode ? displayTime : (timeInput || "--:--")}
                  </div>
                  <div className="single-info-metrics is-cols-2">
                    <div className="single-metric-cell">
                      <span>亂序基準</span>
                      <strong>115 年 · {shortWeekday}</strong>
                    </div>
                    <div className="single-metric-cell">
                      <span>本次已抽</span>
                      <strong className="is-gold">{sessionHistory.length} 張</strong>
                    </div>
                  </div>
                  <div className="single-ornament-divider" aria-hidden="true">✦</div>
                  {isFairMode ? (
                    <button
                      className="single-primary-cta"
                      type="button"
                      disabled={settingsDisabled}
                      onClick={() => void handleInstantPlanBDraw()}
                    >
                      ✦ 鎖定當下秒數抽一張
                    </button>
                  ) : (
                    <button
                      className="single-primary-cta"
                      type="button"
                      disabled={settingsDisabled}
                      onClick={() => void handleLegacyCalculate()}
                    >
                      ✦ 計算單抽序號
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {/* Step 2: Blind Card with 4-Element Compass + Coin Toss */}
          {activeStep === 2 && card && sequenceResult ? (
            <div className="single-stage-box is-coin">
              <StageOrnamentLayer accent="gold" />
              <div className="single-stage-split">
                <div className="single-tarot-card is-locked-blind">
                  <div className="single-tarot-card-inner">
                    <span className="single-card-top-seq">SEQ #{card.formattedSequence}</span>
                    <button
                      type="button"
                      className={`single-four-elements${isFlipping ? " is-flipping" : ""}`}
                      disabled={isFlipping}
                      onClick={handleStartCoinFlip}
                      title="點擊以加密亂數判定正逆位"
                      aria-label="點擊四元素羅盤拋硬幣鎖定正逆位"
                    >
                      <svg className="single-elem-bg" viewBox="0 0 92 92" fill="none" aria-hidden="true">
                        <path d="M46 14L78 46L46 78L14 46Z" stroke="#e5c158" strokeWidth="0.9" opacity="0.45" />
                        <path d="M46 24V68M24 46H68" stroke="#e5c158" strokeWidth="0.7" strokeDasharray="2 3" opacity="0.38" />
                        <path d="M46 38.5L48.1 43.9L53.5 46L48.1 48.1L46 53.5L43.9 48.1L38.5 46L43.9 43.9Z" fill="#f8e3a0" />
                      </svg>
                      <span className="single-elem-node is-fire" aria-hidden="true">
                        <TarotElementIcon suit="wands" size={13} strokeWidth={2} />
                      </span>
                      <span className="single-elem-node is-air" aria-hidden="true">
                        <TarotElementIcon suit="swords" size={13} strokeWidth={2} />
                      </span>
                      <span className="single-elem-node is-water" aria-hidden="true">
                        <TarotElementIcon suit="cups" size={13} strokeWidth={2} />
                      </span>
                      <span className="single-elem-node is-earth" aria-hidden="true">
                        <TarotElementIcon suit="pentacles" size={13} strokeWidth={2} />
                      </span>
                    </button>
                    <span className="single-card-back-label">
                      {isFlipping ? "FLIPPING..." : "BLIND DRAW"}
                    </span>
                  </div>
                </div>

                <div className="single-stage-info">
                  <div className="single-stage-kicker">ORIENTATION COIN TOSS</div>
                  <h3 className="single-stage-title">
                    {isFlipping ? "加密亂數擲幣中…" : "盲抽已鎖定 · 等待擲幣"}
                  </h3>
                  <div className="single-info-metrics">
                    <div className="single-metric-cell">
                      <span>鎖定時刻</span>
                      <strong>{displayTime}</strong>
                    </div>
                    <div className="single-metric-cell">
                      <span>牌序編號</span>
                      <strong className="is-gold">#{card.formattedSequence} / 78</strong>
                    </div>
                    <div className="single-metric-cell">
                      <span>亂數機制</span>
                      <strong>CSPRNG</strong>
                    </div>
                  </div>
                  <div className="single-ornament-divider" aria-hidden="true">✦</div>
                  <div className="single-action-row">
                    <button
                      ref={coinButtonRef}
                      className="single-primary-cta"
                      type="button"
                      disabled={isFlipping}
                      onClick={handleStartCoinFlip}
                    >
                      {isFlipping ? "擲幣判定中…" : "拋硬幣鎖定正逆位"}
                    </button>
                    <button
                      className="single-sec-btn"
                      type="button"
                      disabled={isFlipping}
                      onClick={handleRestart}
                    >
                      重新鎖定
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* Step 3: Revealed English Tarot Card Face + Chinese Details */}
          {activeStep === 3 && card && revealedEnglish ? (
            <div className={`single-stage-box is-revealed${isRevealedUpright ? "" : " is-reversed-stage"}`}>
              <StageOrnamentLayer accent={isRevealedUpright ? "emerald" : "gold"} />
              <div className="single-stage-split">
                <div className={`single-tarot-card is-revealed is-suit-${revealedSuit}${isRevealedUpright ? "" : " is-rev-card"}`}>
                  <div className="single-tarot-card-inner">
                    <span className="single-card-top-seq">{revealedEnglish.topLabel}</span>
                    <div className="single-card-center">
                      <div className={`single-card-suit-orb is-suit-${revealedSuit}`} aria-hidden="true">
                        <TarotElementIcon suit={revealedSuit} size={20} strokeWidth={1.75} />
                      </div>
                      <div className="single-card-face-name">{revealedEnglish.englishName}</div>
                      <div className="single-card-face-rule" aria-hidden="true" />
                      <div className="single-card-face-sub">{revealedEnglish.elementSub}</div>
                    </div>
                    <span className={`single-card-ori-pill${isRevealedUpright ? "" : " is-rev"}`}>
                      {isRevealedUpright ? "UPRIGHT" : "REVERSED"}
                    </span>
                  </div>
                </div>

                <div className="single-stage-info">
                  <div className="single-revealed-title">
                    <span>{card.mapping.cardName}</span>
                    <span className={`single-ori-badge${isRevealedUpright ? "" : " is-rev"}`}>
                      {isRevealedUpright ? "正位" : "逆位"}
                    </span>
                  </div>
                  <div className="single-info-metrics">
                    <div className="single-metric-cell">
                      <span>鎖定時刻</span>
                      <strong>{displayTime}</strong>
                    </div>
                    <div className="single-metric-cell">
                      <span>元素屬性</span>
                      <strong>
                        <TarotElementIcon suit={revealedSuit} size={12} strokeWidth={2} />
                        <span>{revealedSuitMeta.isMajor ? "大牌" : `${revealedSuitMeta.elementLabel}元素`}</span>
                      </strong>
                    </div>
                    <div className="single-metric-cell">
                      <span>牌序編號</span>
                      <strong className="is-gold">#{card.formattedSequence} / 78</strong>
                    </div>
                  </div>
                  <div className="single-ornament-divider" aria-hidden="true">✦</div>
                  <div className="single-action-row">
                    <button
                      className="single-sec-btn"
                      type="button"
                      disabled={copying}
                      onClick={() => void handleCopy()}
                    >
                      {copying ? "複製中…" : "複製此張"}
                    </button>
                    <button
                      className="single-primary-cta"
                      type="button"
                      onClick={handleRestart}
                    >
                      ✦ 再抽下一張
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {formError ? <StatusMessage tone="error" message={formError} /> : null}
          {successMessage ? <StatusMessage tone="success" message={successMessage} /> : null}
          {operationStatus ? <StatusMessage tone="info" message={operationStatus} /> : null}
          {draftError ? <StatusMessage tone="error" message={draftError} onDismiss={() => setDraftError(null)} /> : null}
          {copyMessage ? <StatusMessage tone={copyMessageTone} message={copyMessage} /> : null}
        </section>

        {/* Right: Always-visible Session History Rail */}
        <aside className="panel single-history-rail" aria-label="本次單抽暫存紀錄">
          <div className="single-history-head">
            <h2>本次單抽暫存（{sessionHistory.length} 張）</h2>
            <div className="single-history-head-actions">
              {sessionHistory.length === 3 || sessionHistory.length === 5 ? (
                <button
                  className="single-mini-btn"
                  type="button"
                  onClick={handleImportSequentialBatch}
                >
                  存為觀測
                </button>
              ) : null}
              <button
                className="single-mini-btn"
                type="button"
                disabled={sessionHistory.length === 0 || copying}
                onClick={() => void handleCopyBatch()}
              >
                複製全部
              </button>
              <button
                className="single-mini-btn"
                type="button"
                disabled={sessionHistory.length === 0}
                onClick={() => {
                  if (window.confirm("確定清空本次頁面的連續單抽暫存紀錄嗎？")) {
                    setSessionHistory([]);
                    setSessionId(`sgl_sess_${Date.now().toString(36)}`);
                    setSessionWasReset(true);
                  }
                }}
              >
                清空
              </button>
            </div>
          </div>

          {sessionHistory.length === 0 ? (
            <div className="single-history-empty">
              尚無暫存紀錄，完成單抽後會自動累積於此，方便同分鐘連續補抽與整批複製。
            </div>
          ) : (
            <ol className="single-history-rail-list">
              {[...sessionHistory].reverse().map((item) => {
                const isUpright = item.card.orientationResult?.orientation === "upright";
                const itemSuit = getCardSuitKey(item.card.mapping.cardName);
                return (
                  <li key={item.id} className="single-history-rail-row">
                    <div className="single-history-rail-left">
                      <strong>
                        <TarotElementIcon suit={itemSuit} size={14} strokeWidth={1.9} />
                        <span>#{item.order} · {item.card.mapping.cardName}</span>
                        <span className={`single-history-ori${isUpright ? " is-up" : " is-rev"}`}>
                          {isUpright ? "正位" : "逆位"}
                        </span>
                      </strong>
                      <small>
                        {item.drawTime} · 序號 {item.card.formattedSequence}
                        {item.formulaMode === "fair_datetime" ? " · Plan B" : " · Plan A"}
                      </small>
                    </div>
                    <button
                      className="single-mini-btn"
                      type="button"
                      disabled={copying}
                      onClick={() => void handleCopyHistoryItem(item)}
                    >
                      複製
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </aside>
      </div>

      {/* Bottom Collapsible Read-Only Verification & Formula Explanation Drawers */}
      {isFairMode ? (
        <details className="details-panel single-verify-drawer">
          <summary>依時間回推驗證單抽牌卡（Plan B 秒級唯讀查核）</summary>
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
              <label className="field">
                <span className="field-label">同輪已抽序號（選填，僅撞號順延時需填）</span>
                <input
                  className="text-input draw-input"
                  type="text"
                  placeholder="例如 74, 42（未撞號可留空）"
                  value={verifyExcludedInput}
                  onChange={(event) => setVerifyExcludedInput(event.target.value)}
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
      ) : null}

      {sequenceResult ? (
        <details className="details-panel single-verify-drawer">
          <summary>查看本次單抽序號計算過程（序號 {sequenceResult.formattedSequence}{sequenceResult.seedHex ? ` · #${sequenceResult.seedHex}` : ""}）</summary>
          <div className="details-content">
            <p style={{ margin: 0 }}>{sequenceResult.explanation}</p>
          </div>
        </details>
      ) : null}
    </div>
  );
}
