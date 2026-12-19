import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faLock } from "@fortawesome/free-solid-svg-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CoinFlipCard } from "../../../components/CoinFlipCard";
import { DrawSettings } from "../../../components/DrawSettings";
import { FinalResults } from "../../../components/FinalResults";
import { SequenceResults } from "../../../components/SequenceResults";
import { StatusMessage } from "../../../components/StatusMessage";
import { finalizeCoinFlip } from "../../../logic/flipCoin";
import { DEFAULT_DRAW_FORMULA_MODE, generateSequencesByMode, padTwoDigits } from "../../../logic/generateSequences";
import { validateSequences } from "../../../logic/validateSequences";
import { formatLocalDateKey, getSystemWeekday, getWeekdayFromDateKey, getWeekdayLabel, parseLocalDateKey } from "../../../logic/weekday";
import type { DrawCard, DrawFormulaMode, DrawResult, ObservationQuestion, OrientationResult, SequenceResult, ValidationIssue, WeekdayKey } from "../../../types/tarot";


import { buildCopyText, buildDrawCards, buildDrawResult, formatTimeInput, parseTimeInput } from "../logic/drawFlow";
import { CompletedDrawSummary } from "./CompletedDrawSummary";
import { useOnlineStatus } from "../../../hooks/useOnlineStatus";
import { DrawDraftRecoveryPanel } from "./DrawDraftRecoveryPanel";
import {
  clearDraftDraw,
  loadDraftDraw,
  saveDraftDraw,
  type DrawDraftLoadResult,
} from "../storage/drawDraftStorage";
import { recordRngAuditEvent } from "../storage/rngAuditStorage";
import { createDrawResultImportDraft } from "../../records/logic/drawResultImport";
import { saveTarotImportDraft } from "../../records/storage/tarotImportDraftStorage";
import { buildOpenObservationGroup, createOpenObservationCode, validateOpenObservation } from "../../records/logic/openObservation";
import { requestGeminiOpenObservationNote } from "../../records/logic/geminiOpenObservation";
import { tarotRecordStorageErrorMessage } from "../../records/storage/tarotRecordError";
import { loadGeminiApiKey, loadGeminiModel, saveGeminiApiKey } from "../../timeAnalysis/logic/geminiTimeAnalysis";
import { ResearchDirectionSelector } from "../../records/components/ResearchDirectionSelector";
import type {
  TarotResearchDirectionCode,
  TarotResearchDirectionCodingSource,
} from "../../records/types/tarotRecord";

type Props = {
  fixedTime?: string;
  fixedWeekday?: WeekdayKey;
  questions?: ObservationQuestion[];
  completedResult?: DrawResult | null;
  onComplete?: (result: DrawResult) => void | Promise<void>;
  lockAfterComplete?: boolean;
  isActive?: boolean;
  onProgressChange?: (inProgress: boolean) => void;
  draftContextId?: string;
  draftQuestionGroupId?: string;
  draftQuestionGroupName?: string;
};

export function FiveCardDrawModule({
  fixedTime,
  fixedWeekday,
  questions = [],
  completedResult,
  onComplete,
  lockAfterComplete = false,
  isActive = true,
  onProgressChange,
  draftContextId = "draw-tool",
  draftQuestionGroupId,
  draftQuestionGroupName = "一般五抽",
}: Props) {
  const embedded = fixedTime !== undefined && fixedWeekday !== undefined;
  const systemWeekday = useMemo(() => getSystemWeekday(), []);
  const online = useOnlineStatus();
  const [formulaMode, setFormulaMode] = useState<DrawFormulaMode>(DEFAULT_DRAW_FORMULA_MODE);
  const [drawDateKey, setDrawDateKey] = useState<string>(() => formatLocalDateKey());
  const [timeInput, setTimeInput] = useState(fixedTime ?? "");
  const [weekday, setWeekday] = useState<WeekdayKey>(fixedWeekday ?? systemWeekday);
  const [formError, setFormError] = useState<string | null>(null);
  const [sequenceResult, setSequenceResult] = useState<SequenceResult | null>(null);
  const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>([]);
  const [cards, setCards] = useState<DrawCard[]>([]);
  const [activeFlipIndex, setActiveFlipIndex] = useState<number | null>(null);
  const [flipStarts, setFlipStarts] = useState<Record<number, string>>({});
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [observationDate, setObservationDate] = useState<Date | null>(null);
  const [completionSaving, setCompletionSaving] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const [settingsCollapsed, setSettingsCollapsed] = useState(false);
  const [sequenceCollapsed, setSequenceCollapsed] = useState(false);
  const [coinCollapsed, setCoinCollapsed] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [operationStatus, setOperationStatus] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [savingOpenObservation, setSavingOpenObservation] = useState(false);
  const [generatingOpenObservationNote, setGeneratingOpenObservationNote] = useState(false);
  const [hasGeminiApiKey, setHasGeminiApiKey] = useState(() => Boolean(loadGeminiApiKey()));
  const [openObservationSavedGroupId, setOpenObservationSavedGroupId] = useState<string | null>(null);
  const [openObservationSavedCode, setOpenObservationSavedCode] = useState<string | null>(null);
  const [openObservationError, setOpenObservationError] = useState<string | null>(null);
  const [primaryResearchDirection, setPrimaryResearchDirection] = useState<TarotResearchDirectionCode | null>(null);
  const [secondaryResearchDirections, setSecondaryResearchDirections] = useState<TarotResearchDirectionCode[]>([]);
  const [researchDirectionCodingSource, setResearchDirectionCodingSource] = useState<TarotResearchDirectionCodingSource | null>(null);
  const [recoveryResult, setRecoveryResult] = useState<DrawDraftLoadResult>({ status: "none" });
  const [recoveryResolved, setRecoveryResolved] = useState(false);
  const completionSent = useRef(false);
  const completionAttempted = useRef(false);
  const pendingCompletion = useRef<DrawResult | null>(null);
  const timeInputRef = useRef<HTMLInputElement | null>(null);
  const sequencePanelRef = useRef<HTMLDivElement | null>(null);
  const coinPanelRef = useRef<HTMLElement | null>(null);
  const finalResultsRef = useRef<HTMLDivElement | null>(null);
  const coinButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const previousLockedCount = useRef(0);
  const guideToCoins = useRef(false);
  const successTimer = useRef<number | null>(null);

  useEffect(() => {
    if (fixedTime !== undefined) setTimeInput(fixedTime);
    if (fixedWeekday !== undefined) setWeekday(fixedWeekday);
  }, [fixedTime, fixedWeekday]);

  const allCoinsCompleted = cards.length === 5 && cards.every((card) => card.orientationResult?.locked);
  const lockedCount = cards.filter((card) => card.orientationResult?.locked).length;
  const drawInProgress = Boolean(timeInput || sequenceResult || cards.length > 0 || activeFlipIndex !== null)
    && (!allCoinsCompleted || Boolean(onComplete && !completionSent.current));
  const showDebugPanel = import.meta.env.DEV;

  useEffect(() => {
    if (!isActive || recoveryResolved || completedResult) return;
    const result = loadDraftDraw(draftContextId);
    if ((result.status === "valid" || result.status === "expired") && result.draft.mode !== "five") {
      setRecoveryResult({ status: "none" });
      setRecoveryResolved(true);
      return;
    }
    if ((result.status === "valid" || result.status === "expired")
      && draftQuestionGroupId && result.draft.questionGroupId !== draftQuestionGroupId) {
      setRecoveryResult({ status: "invalid", errors: ["暫存題組與目前題組不一致。"], raw: JSON.stringify(result.draft) });
      return;
    }
    setRecoveryResult(result);
    setRecoveryResolved(result.status === "none");
  }, [completedResult, draftContextId, draftQuestionGroupId, isActive, recoveryResolved]);

  useEffect(() => {
    if (completedResult) clearDraftDraw(draftContextId);
  }, [completedResult, draftContextId]);

  useEffect(() => {
    if (!isActive || !recoveryResolved || !parseTimeInput(timeInput) || completionSent.current || (embedded && !sequenceResult)) return;
    const shouldSaveCompleted = allCoinsCompleted && Boolean(onComplete);
    if (allCoinsCompleted && !shouldSaveCompleted) return;
    try {
      saveDraftDraw({
        mode: "five",
        contextId: draftContextId,
        questionGroupId: draftQuestionGroupId,
        questionGroupName: draftQuestionGroupName,
        observationDate: (observationDate ?? parseLocalDateKey(drawDateKey) ?? new Date()).toISOString(),
        formulaMode,
        drawDateKey,
        drawTime: timeInput,
        weekday,
        sequenceResult,
        validationIssues,
        cards,
        progress: allCoinsCompleted
          ? "awaiting_save"
          : lockedCount > 0
            ? "orientations_in_progress"
            : sequenceResult
              ? "sequences_ready"
              : "time_entered",
        primaryResearchDirection,
        secondaryResearchDirections,
        researchDirectionCodingSource,
      });
      setDraftError(null);
    } catch (reason) {
      setDraftError(reason instanceof Error ? `未完成抽牌暫存失敗：${reason.message}` : "未完成抽牌暫存失敗。");
    }
  }, [allCoinsCompleted, cards, draftContextId, draftQuestionGroupId, draftQuestionGroupName, embedded, isActive, lockedCount, observationDate, onComplete, primaryResearchDirection, recoveryResolved, researchDirectionCodingSource, secondaryResearchDirections, sequenceResult, timeInput, validationIssues, weekday]);

  useEffect(() => {
    if (allCoinsCompleted && !onComplete) clearDraftDraw(draftContextId);
  }, [allCoinsCompleted, draftContextId, onComplete]);

  useEffect(() => {
    if (!savedAt) return;
    const timer = window.setTimeout(() => setSavedAt(null), 4000);
    return () => window.clearTimeout(timer);
  }, [savedAt]);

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
    if (!isActive || !drawInProgress) return;
    const message = "目前尚未完成五張正逆位判定，離開後本次未完成操作可能遺失。確定要離開嗎？";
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
    if (isActive && !embedded && !sequenceResult) {
      window.requestAnimationFrame(() => timeInputRef.current?.focus());
    }
  }, [embedded, isActive, sequenceResult]);

  useEffect(() => {
    if (!guideToCoins.current || cards.length !== 5 || validationIssues.length > 0) return;
    guideToCoins.current = false;
    window.requestAnimationFrame(() => {
      coinPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      window.setTimeout(() => coinButtonRefs.current[0]?.focus({ preventScroll: true }), 350);
    });
  }, [cards.length, validationIssues.length]);

  useEffect(() => {
    if (lockedCount <= previousLockedCount.current) {
      previousLockedCount.current = lockedCount;
      return;
    }
    previousLockedCount.current = lockedCount;
    if (lockedCount < 5) {
      showTemporarySuccess(`第 ${lockedCount} 張正逆位判定完成，已解鎖第 ${lockedCount + 1} 張。`);
      window.requestAnimationFrame(() => {
        const nextButton = coinButtonRefs.current[lockedCount];
        nextButton?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
        window.setTimeout(() => nextButton?.focus({ preventScroll: true }), 250);
      });
      return;
    }
    setCoinCollapsed(true);
    showTemporarySuccess("五張正逆位判定已完成，最終牌組結果已產生。");
    window.requestAnimationFrame(() => {
      finalResultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [lockedCount, showTemporarySuccess]);

  const persistCompletion = useCallback(async (result: DrawResult) => {
    if (!onComplete || completionSaving || completionSent.current) return;
    setCompletionError(null);
    setSavingOpenObservation(false);
    setOpenObservationSavedGroupId(null);
    setOpenObservationSavedCode(null);
    setOpenObservationError(null);
    if (!online) {
      setCompletionError("目前網路已中斷，抽牌結果尚未儲存；本機進度會保留，請恢復連線後重新嘗試。");
      return;
    }
    setCompletionSaving(true);
    try {
      await onComplete(result);
      completionSent.current = true;
      clearDraftDraw(draftContextId);
      setSavedAt(new Date().toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit" }));
      showTemporarySuccess("已儲存至雲端。");
    } catch (reason) {
      setCompletionError(reason instanceof Error ? reason.message : "抽牌結果保存失敗，請稍後重試。");
    } finally {
      setCompletionSaving(false);
    }
  }, [completionSaving, draftContextId, onComplete, online, showTemporarySuccess]);

  useEffect(() => {
    if (
      !allCoinsCompleted
      || !sequenceResult
      || !onComplete
      || completionAttempted.current
    ) return;
    const result = buildDrawResult(timeInput, weekday, sequenceResult, cards, questions);
    pendingCompletion.current = result;
    completionAttempted.current = true;
    void persistCompletion(result);
  }, [allCoinsCompleted, cards, onComplete, persistCompletion, questions, sequenceResult, timeInput, weekday]);

  if (completedResult) return <CompletedDrawSummary result={completedResult} questions={questions} />;

  const resetDrawState = () => {
    setSequenceResult(null);
    setValidationIssues([]);
    setCards([]);
    setActiveFlipIndex(null);
    setFlipStarts({});
    setCopyMessage(null);
    setObservationDate(null);
    setCompletionSaving(false);
    setCompletionError(null);
    setSavingOpenObservation(false);
    setOpenObservationSavedGroupId(null);
    setOpenObservationSavedCode(null);
    setOpenObservationError(null);
    setSettingsCollapsed(false);
    setSequenceCollapsed(false);
    setCoinCollapsed(false);
    setSuccessMessage(null);
    setPrimaryResearchDirection(null);
    setSecondaryResearchDirections([]);
    setResearchDirectionCodingSource(null);
    previousLockedCount.current = 0;
    guideToCoins.current = false;
    completionSent.current = false;
    completionAttempted.current = false;
    pendingCompletion.current = null;
  };

  const confirmRecalculateIfNeeded = (): boolean => {
    if (sequenceResult || cards.length > 0 || activeFlipIndex !== null) {
      return window.confirm("重新計算將清除目前的序號與正逆位操作，是否繼續？");
    }
    return true;
  };

  const handleCalculate = async () => {
    if (activeFlipIndex !== null || completionSaving || operationStatus || !confirmRecalculateIfNeeded()) return;
    const parsedTime = parseTimeInput(timeInput);
    if (!parsedTime) {
      setFormError("請輸入有效時間，格式需為 HH:MM，且小時 00～23、分鐘 00～59。");
      resetDrawState();
      return;
    }
    setOperationStatus("正在計算五序號…");
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    if (formulaMode === "fair_datetime" && !parseLocalDateKey(drawDateKey)) {
      setFormError("請選擇有效的抽牌日期。");
      resetDrawState();
      return;
    }
    const nextSequenceResult = generateSequencesByMode(formulaMode, parsedTime.hour, parsedTime.minute, drawDateKey);
    const nextValidationIssues = validateSequences(nextSequenceResult);
    setOperationStatus(nextValidationIssues.length > 0 ? null : "正在產生牌卡…");
    if (nextValidationIssues.length === 0) await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    setFormError(null);
    setSequenceResult(nextSequenceResult);
    setValidationIssues(nextValidationIssues);
    setActiveFlipIndex(null);
    setFlipStarts({});
    setCopyMessage(null);
    completionSent.current = false;
    const resolvedDate = formulaMode === "fair_datetime"
      ? (parseLocalDateKey(drawDateKey) ?? new Date())
      : new Date();
    setObservationDate(nextValidationIssues.length > 0 ? null : resolvedDate);
    setCards(nextValidationIssues.length > 0 ? [] : buildDrawCards(nextSequenceResult, weekday));
    setSettingsCollapsed(nextValidationIssues.length === 0);
    setSequenceCollapsed(nextValidationIssues.length === 0);
    setCoinCollapsed(false);
    previousLockedCount.current = 0;
    if (nextValidationIssues.length === 0) {
      guideToCoins.current = true;
      showTemporarySuccess("五個序號計算完成，已前往正逆位抽牌。");
    } else {
      window.requestAnimationFrame(() => sequencePanelRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
    }
    setOperationStatus(null);
  };

  const handleFormulaModeChange = (mode: DrawFormulaMode) => {
    if (activeFlipIndex !== null || completionSaving || operationStatus) return;
    if ((sequenceResult || cards.length > 0) && !window.confirm("切換序號公式將清除目前的序號與正逆位操作，是否繼續？")) return;
    setFormulaMode(mode);
    setFormError(null);
    resetDrawState();
  };

  const handleDrawDateChange = (nextDateKey: string) => {
    if (activeFlipIndex !== null || completionSaving || operationStatus) return;
    setDrawDateKey(nextDateKey);
    const derivedWeekday = getWeekdayFromDateKey(nextDateKey);
    if (derivedWeekday) setWeekday(derivedWeekday);
    setFormError(null);
    setCopyMessage(null);
  };

  const handleUseCurrentDateTime = () => {
    if (activeFlipIndex !== null || completionSaving || operationStatus) return;
    const now = new Date();
    setDrawDateKey(formatLocalDateKey(now));
    setTimeInput(`${padTwoDigits(now.getHours())}:${padTwoDigits(now.getMinutes())}`);
    setWeekday(getSystemWeekday(now));
    setFormError(null);
    setCopyMessage(null);
  };

  const handleWeekdayChange = (value: WeekdayKey) => {
    setWeekday(value);
    setCopyMessage(null);
    if (sequenceResult && validationIssues.length === 0) {
      setCards((currentCards) => buildDrawCards(sequenceResult, value, currentCards));
    }
  };

  const handleStopFlip = (index: number) => {
    const startedAt = flipStarts[index];
    const targetCard = cards[index];
    if (!startedAt || !targetCard) {
      setActiveFlipIndex(null);
      return;
    }
    const wasLocked = Boolean(targetCard.orientationResult?.locked);
    const nextOrientation = finalizeCoinFlip(startedAt, targetCard.orientationResult as OrientationResult | null);
    if (!wasLocked) {
      const entry = recordRngAuditEvent({ mode: "five", position: index + 1, result: nextOrientation });
      void import("../storage/rngAuditCloudSync").then((module) => module.queueAndSyncRngAuditEntry(entry));
    }
    setCards((currentCards) => currentCards.map((card, currentIndex) => {
      if (currentIndex !== index || card.orientationResult?.locked) return card;
      return { ...card, orientationResult: nextOrientation };
    }));
    setActiveFlipIndex(null);
  };

  const handleRestart = () => {
    if (!window.confirm("重新開始將清除目前的抽牌設定、序號與正逆位結果，是否繼續？")) return;
    if (!embedded) {
      setDrawDateKey(formatLocalDateKey());
      setTimeInput("");
      setWeekday(systemWeekday);
    }
    setFormError(null);
    resetDrawState();
    clearDraftDraw(draftContextId);
  };

  const handleRestoreDraft = () => {
    if (recoveryResult.status !== "valid" && recoveryResult.status !== "expired") return;
    const draft = recoveryResult.draft;
    if (draft.formulaMode) setFormulaMode(draft.formulaMode);
    if (draft.drawDateKey) setDrawDateKey(draft.drawDateKey);
    setTimeInput(draft.drawTime);
    setWeekday(draft.weekday);
    setSequenceResult(draft.sequenceResult as SequenceResult | null);
    setValidationIssues(draft.validationIssues);
    setCards(draft.cards);
    setObservationDate(new Date(draft.observationDate));
    setPrimaryResearchDirection((draft.primaryResearchDirection as TarotResearchDirectionCode | null) ?? null);
    setSecondaryResearchDirections((draft.secondaryResearchDirections as TarotResearchDirectionCode[] | undefined) ?? []);
    setResearchDirectionCodingSource(draft.researchDirectionCodingSource ?? null);
    setSettingsCollapsed(Boolean(draft.sequenceResult));
    setSequenceCollapsed(Boolean(draft.sequenceResult));
    setCoinCollapsed(false);
    previousLockedCount.current = draft.cards.filter((card) => card.orientationResult?.locked).length;
    pendingCompletion.current = null;
    completionAttempted.current = false;
    completionSent.current = false;
    setRecoveryResult({ status: "none" });
    setRecoveryResolved(true);
    const restoredCount = draft.cards.filter((card) => card.orientationResult?.locked).length;
    showTemporarySuccess(`已恢復上次未完成的抽牌進度。已恢復進度：${restoredCount} / 5`);
    window.requestAnimationFrame(() => {
      if (draft.sequenceResult && draft.cards.length > 0) {
        coinPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        window.setTimeout(() => coinButtonRefs.current[restoredCount]?.focus({ preventScroll: true }), 300);
      } else {
        timeInputRef.current?.focus();
      }
    });
  };

  const handleDiscardDraft = () => {
    if (recoveryResult.status !== "invalid" && !window.confirm("這會清除尚未完成的抽牌進度，已完成的正逆位也會被清除。是否確定？")) return;
    clearDraftDraw(draftContextId);
    setRecoveryResult({ status: "none" });
    setRecoveryResolved(true);
    if (!embedded) {
      setDrawDateKey(formatLocalDateKey());
      setTimeInput("");
      setWeekday(systemWeekday);
    }
    resetDrawState();
    showTemporarySuccess("已清除未完成抽牌。");
    window.requestAnimationFrame(() => timeInputRef.current?.focus());
  };

  const handleCopy = async (): Promise<boolean> => {
    if (!allCoinsCompleted || !observationDate) return false;
    try {
      await navigator.clipboard.writeText(buildCopyText(timeInput, weekday, cards, observationDate));
      setCopyMessage(null);
      return true;
    } catch (error) {
      console.error(error);
      setCopyMessage("複製完整結果失敗，瀏覽器可能未允許剪貼簿權限，請確認權限後再試一次。");
      return false;
    }
  };

  const handleImportRecord = () => {
    if (!allCoinsCompleted || !observationDate) return;
    const group = createDrawResultImportDraft({
      observationDate,
      drawTime: timeInput,
      weekday,
      cards,
      questions,
      questionGroupId: draftQuestionGroupId,
      questionGroupName: draftQuestionGroupName,
      primaryResearchDirection,
      secondaryResearchDirections,
      researchDirectionCodingSource,
      formulaMode,
      seedHex: sequenceResult?.seedHex ?? null,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || null,
    });
    saveTarotImportDraft({ source: "draw_result", input: "", group });
    window.location.hash = "/import";
  };

  const handleGenerateOpenObservationNote = async (apiKeyOverride?: string): Promise<string | null> => {
    if (!allCoinsCompleted || !observationDate || generatingOpenObservationNote) return null;
    if (!online) {
      setOpenObservationError("目前網路已中斷，無法連線至 Gemini，請恢復連線後再試。");
      return null;
    }
    const apiKey = apiKeyOverride?.trim() || loadGeminiApiKey();
    if (!apiKey) {
      setOpenObservationError("請先輸入 Gemini API Key（與時間分析頁共用）。");
      return null;
    }
    const date = `${observationDate.getFullYear()}-${String(observationDate.getMonth() + 1).padStart(2, "0")}-${String(observationDate.getDate()).padStart(2, "0")}`;
    setGeneratingOpenObservationNote(true);
    setOpenObservationError(null);
    try {
      const summary = await requestGeminiOpenObservationNote(
        {
          observationDate: date,
          drawTime: timeInput,
          weekdayLabel: getWeekdayLabel(weekday),
          cards: cards.map((card, index) => ({
            position: index + 1,
            cardName: card.mapping.cardName,
            orientationLabel: card.orientationResult?.orientation === "reversed" ? "逆位" : "正位",
          })),
        },
        apiKey,
        loadGeminiModel(),
      );
      showTemporarySuccess("Gemini 無題摘要已生成，確認後按儲存即可。");
      return summary;
    } catch (reason) {
      setOpenObservationError(reason instanceof Error ? reason.message : "Gemini 解讀失敗，請稍後重試。");
      return null;
    } finally {
      setGeneratingOpenObservationNote(false);
    }
  };

  const handleSaveGeminiKey = (nextKey: string) => {
    saveGeminiApiKey(nextKey);
    setHasGeminiApiKey(Boolean(nextKey.trim()));
    setOpenObservationError(null);
  };

  const handleOpenObservation = async (noteText = "") => {
    if (!allCoinsCompleted || !observationDate || savingOpenObservation || openObservationSavedGroupId) return;
    if (!online) {
      setOpenObservationError("目前網路已中斷，無法儲存至雲端。請恢復連線後重試。");
      return;
    }
    const date = `${observationDate.getFullYear()}-${String(observationDate.getMonth() + 1).padStart(2, "0")}-${String(observationDate.getDate()).padStart(2, "0")}`;
    const openInput = {
      source: "draw_result" as const,
      observationDate: date,
      drawTime: timeInput,
      weekdayLabel: getWeekdayLabel(weekday),
      drawMethod: formulaMode === "fair_datetime" ? "公平日期時間五序號抽牌" : "時間五序號抽牌",
      note: noteText.trim(),
      cards: cards.map((card, index) => ({
        position: index + 1,
        serialNumber: card.sequenceValue,
        cardName: card.mapping.cardName,
        orientation: card.orientationResult?.orientation ?? ("" as const),
      })),
    };
    const validationErrors = validateOpenObservation(openInput);
    if (validationErrors.length > 0) {
      setOpenObservationError(validationErrors[0]);
      return;
    }
    setSavingOpenObservation(true);
    setOpenObservationError(null);
    try {
      const { getTarotRecordService } = await import("../../records/storage/tarotRecordService");
      const saved = await getTarotRecordService().saveGroup(buildOpenObservationGroup(openInput));
      setOpenObservationSavedGroupId(saved.groupId);
      setOpenObservationSavedCode(createOpenObservationCode(date, timeInput));
      showTemporarySuccess("已儲存為無題觀測。");
    } catch (reason) {
      setOpenObservationError(tarotRecordStorageErrorMessage(reason));
    } finally {
      setSavingOpenObservation(false);
    }
  };



  const step1Done = Boolean(sequenceResult);
  const step2Done = Boolean(sequenceResult && validationIssues.length === 0);
  const step3Done = allCoinsCompleted;
  const activeStep = step3Done ? 4 : step2Done ? 3 : step1Done ? 2 : 1;

  return (
    <div className="draw-module">
      <nav className="draw-step-ribbon" aria-label="五牌抽取進度">
        <div className={`draw-step-pill${step1Done ? " is-done" : activeStep === 1 ? " is-current" : ""}`}>
          <span className="draw-step-num">{step1Done ? "✓" : "1"}</span>
          <div>
            <strong>抽牌設定</strong>
            <small>{step1Done ? `${formulaMode === "fair_datetime" ? `${drawDateKey.replace(/-/g, "/")} ` : ""}${timeInput}` : "選擇日期時間與公式"}</small>
          </div>
        </div>
        <div className={`draw-step-pill${step2Done ? " is-done" : activeStep === 2 ? " is-current" : ""}`}>
          <span className="draw-step-num">{step2Done ? "✓" : "2"}</span>
          <div>
            <strong>五序號計算</strong>
            <small>{step2Done ? "5 組序號有效" : validationIssues.length > 0 ? "序號需重新計算" : "產生 5 組不重複序號"}</small>
          </div>
        </div>
        <div className={`draw-step-pill${step3Done ? " is-done" : activeStep === 3 ? " is-current" : ""}`}>
          <span className="draw-step-num">{step3Done ? "✓" : "3"}</span>
          <div>
            <strong>正逆位抽牌</strong>
            <small>{step3Done ? "5 ／ 5 已鎖定" : cards.length > 0 ? `進度 ${lockedCount} ／ 5 張` : "盲抽鎖定五次硬幣"}</small>
          </div>
        </div>
        <div className={`draw-step-pill${activeStep === 4 ? " is-current" : ""}`}>
          <span className="draw-step-num">4</span>
          <div>
            <strong>最終牌組</strong>
            <small>{step3Done ? "已揭示完整結果" : "待五張完成揭示"}</small>
          </div>
        </div>
      </nav>

      {recoveryResult.status !== "none" ? <DrawDraftRecoveryPanel result={recoveryResult} onRestore={recoveryResult.status === "invalid" ? undefined : handleRestoreDraft} onDiscard={handleDiscardDraft} /> : null}
      {embedded ? (
        <section className="panel fixed-draw-settings">
          <div className="section-heading"><p className="eyebrow">抽牌設定</p><h2>使用觀測基本資料</h2></div>
          <div className="draw-context-summary">
            <span>抽牌時間<strong>{timeInput}</strong></span>
            <span>牌卡對照<strong>{getWeekdayLabel(weekday)}</strong></span>
          </div>
          {formError ? <StatusMessage tone="error" message={formError} /> : null}
          <button className="primary-button" type="button" disabled={activeFlipIndex !== null || completionSaving || Boolean(operationStatus)} onClick={() => void handleCalculate()}>計算五個序號</button>
          {activeFlipIndex !== null || completionSaving ? <small className="draw-disabled-reason">抽牌或保存進行中，暫時不能重新計算。</small> : null}
        </section>
      ) : (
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
          disabled={activeFlipIndex !== null || completionSaving || Boolean(operationStatus)}
          disabledReason="抽牌或保存進行中，暫時不能重新計算。"
          onFormulaModeChange={handleFormulaModeChange}
          onDrawDateChange={handleDrawDateChange}
          onUseCurrentDateTime={handleUseCurrentDateTime}
          onTimeInputChange={(value) => { setTimeInput(formatTimeInput(value)); setFormError(null); setCopyMessage(null); }}
          onWeekdayChange={handleWeekdayChange}
          onSubmit={() => void handleCalculate()}
        />
      )}
      {!embedded ? (
        <section className="panel" aria-label="抽牌前研究面向事前登記">
          <ResearchDirectionSelector
            primary={primaryResearchDirection}
            secondary={secondaryResearchDirections}
            codingSource={researchDirectionCodingSource}
            locked={step1Done}
            mode="pre_draw"
            onChange={(next) => {
              setPrimaryResearchDirection(next.primaryResearchDirection);
              setSecondaryResearchDirections(next.secondaryResearchDirections);
              setResearchDirectionCodingSource(next.researchDirectionCodingSource);
            }}
          />
        </section>
      ) : null}

      {successMessage ? <StatusMessage tone="success" message={successMessage} /> : null}
      {operationStatus ? <StatusMessage tone="info" message={operationStatus} /> : null}
      {draftError ? <StatusMessage tone="error" message={draftError} onDismiss={() => setDraftError(null)} /> : null}
      <div ref={sequencePanelRef}><SequenceResults sequenceResult={sequenceResult} validationIssues={validationIssues} collapsed={sequenceCollapsed} onToggleCollapsed={() => setSequenceCollapsed((value) => !value)} /></div>

      {cards.length > 0 ? (
        coinCollapsed ? (
          <section className="draw-collapsed-strip" ref={coinPanelRef} aria-label="步驟 3 正逆位抽牌摘要">
            <div className="draw-collapsed-left">
              <span className="draw-check-orb" aria-hidden="true">✓</span>
              <strong>步驟 3 正逆位抽牌</strong>
              <span>已完成 {lockedCount}／5 張正逆位判定</span>
            </div>
            <button className="ghost-button compact-button" type="button" onClick={() => setCoinCollapsed(false)}>
              展開查看
            </button>
          </section>
        ) : (
          <section className={`panel draw-panel coin-operation-panel ${allCoinsCompleted ? "is-complete" : ""}`} ref={coinPanelRef}>
            <div className="section-heading draw-step-heading">
              <div>
                <p className="eyebrow">步驟 3</p>
                <h2>正逆位抽牌（盲抽鎖定）</h2>
              </div>
              <div className="draw-step-head-right">
                <span className={`draw-progress-chip${allCoinsCompleted ? " is-complete" : ""}`}>
                  已完成 {lockedCount} ／ 5 張
                </span>
                <button className="ghost-button compact-button" type="button" onClick={() => setCoinCollapsed(true)}>
                  收合
                </button>
              </div>
            </div>
            <p className="section-description">請依序點擊開始；每張完成後會自動解鎖下一張。</p>
            {validationIssues.length > 0 ? <StatusMessage tone="error" message={validationIssues[0].reason} /> : null}
            <div className="coin-grid">
              {cards.map((card, index) => {
                const previousCardLocked = index === 0 || cards[index - 1].orientationResult?.locked;
                const canInteract = Boolean(previousCardLocked) && !card.orientationResult?.locked;
                return (
                  <div className="coin-step" key={card.sequenceKey}>
                    <CoinFlipCard
                      card={card}
                      canInteract={canInteract}
                      isFlipping={activeFlipIndex === index}
                      revealResult={allCoinsCompleted}
                      buttonRef={(element) => { coinButtonRefs.current[index] = element; }}
                      disabledReason={index === 0 ? "等待有效序號" : `請先完成第 ${index} 張`}
                      onStart={() => {
                        setActiveFlipIndex(index);
                        setFlipStarts((current) => ({ ...current, [index]: new Date().toISOString() }));
                        setCopyMessage(null);
                      }}
                      onStop={() => handleStopFlip(index)}
                    />
                  </div>
                );
              })}
            </div>
            {!allCoinsCompleted ? <StatusMessage tone="warning" message={`目前尚未完成五張正逆位判定，無法產生最終結果。（已完成 ${lockedCount}／5 張）`} /> : null}
            {allCoinsCompleted ? (
              <div className="orientation-summary" aria-live="polite">
                <h3>正逆位結果</h3>
                <div className="orientation-summary-list">
                  {cards.map((card) => (
                    <span
                      className={card.orientationResult?.orientation === "upright" ? "is-upright" : "is-reversed"}
                      key={card.sequenceKey}
                    >
                      {card.orientationResult?.orientation === "upright" ? "正位" : "逆位"}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="coin-lock-note">
              <FontAwesomeIcon className="coin-lock-icon" icon={faLock} aria-hidden="true" />
              <span>完成五次抽牌後，將顯示正逆位結果與對應牌。</span>
            </div>
          </section>
        )
      ) : null}

      {allCoinsCompleted && observationDate ? (
        <div ref={finalResultsRef}><FinalResults
          drawTime={timeInput}
          observationDate={observationDate}
          weekday={weekday}
          cards={cards}
          onCopy={handleCopy}
          onImport={handleImportRecord}
          onSaveOpenObservation={(note) => void handleOpenObservation(note)}
          onGenerateOpenObservationNote={handleGenerateOpenObservationNote}
          hasGeminiApiKey={hasGeminiApiKey}
          onSaveGeminiApiKey={handleSaveGeminiKey}
          generatingOpenObservationNote={generatingOpenObservationNote}
          savingOpenObservation={savingOpenObservation}
          openObservationSavedGroupId={openObservationSavedGroupId}
          openObservationSavedCode={openObservationSavedCode}
          openObservationError={openObservationError}
          onRestart={lockAfterComplete ? undefined : handleRestart}
        /></div>
      ) : null}
      {completionSaving ? <StatusMessage tone="info" message="正在將鎖定結果寫入 Firestore…" /> : null}
      {savedAt ? <StatusMessage tone="success" message={`已儲存至雲端。儲存時間：${savedAt}`} /> : null}
      {completionError ? (
        <section className="panel draw-save-error">
          <StatusMessage tone="error" message={completionError} />
          <button
            className="primary-button"
            type="button"
            disabled={completionSaving || !online}
            onClick={() => {
              if (pendingCompletion.current) void persistCompletion(pendingCompletion.current);
            }}
          >
            {online ? "重新嘗試保存" : "等待網路恢復"}
          </button>
        </section>
      ) : null}
      {copyMessage ? <StatusMessage tone="error" message={copyMessage} /> : null}
      {showDebugPanel && cards.length > 0 ? (
        <section className="panel draw-debug-panel">
          <div className="section-heading">
            <p className="eyebrow">開發除錯</p>
            <h2>硬幣結果檢查</h2>
          </div>
          <p className="section-description">這個區塊只會在本機開發模式顯示，用來確認停止時間與結果記錄。</p>
          <div className="debug-grid">
            {cards.map((card) => {
              const orientationResult = card.orientationResult;
              return (
                <article className="debug-card" key={card.sequenceKey}>
                  <strong>第{card.order}張牌｜序號 {card.formattedSequence}</strong>
                  <span>開始時間：{orientationResult?.startedAt ?? "尚未開始"}</span>
                  <span>停止時間：{orientationResult?.stoppedAt ?? "尚未停止"}</span>
                  <span>耗時：{orientationResult ? `${orientationResult.durationMs} ms` : "未產生"}</span>
                  <span>硬幣：{orientationResult ? (orientationResult.coinSide === "heads" ? "正面" : "反面") : "未產生"}</span>
                  <span>正逆位：{orientationResult ? (orientationResult.orientation === "upright" ? "正位" : "逆位") : "未產生"}</span>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
