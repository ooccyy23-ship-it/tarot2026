import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FinalResults } from "../../../components/FinalResults";
import { StatusMessage } from "../../../components/StatusMessage";
import { finalizeCoinFlip } from "../../../logic/flipCoin";
import { DEFAULT_DRAW_FORMULA_MODE, generateSequencesByMode, padTwoDigits } from "../../../logic/generateSequences";
import { validateSequences } from "../../../logic/validateSequences";
import {
  formatLocalDateKey,
  getSystemWeekday,
  getWeekdayFromDateKey,
  getWeekdayLabel,
  parseLocalDateKey,
} from "../../../logic/weekday";
import type {
  DrawCard,
  DrawFormulaMode,
  DrawResult,
  ObservationQuestion,
  OrientationResult,
  SequenceResult,
  ValidationIssue,
  WeekdayKey,
} from "../../../types/tarot";
import { buildCopyText, buildDrawCards, buildDrawResult, parseTimeInput } from "../logic/drawFlow";
import { CompletedDrawSummary } from "./CompletedDrawSummary";
import { useOnlineStatus } from "../../../hooks/useOnlineStatus";
import { DrawDraftRecoveryPanel } from "./DrawDraftRecoveryPanel";
import { FiveCardBlindAltar, FiveCardSetupAltar } from "./FiveCardSetupAltar";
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
import { RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE } from "../../answerCoverage/types/answerCoverage";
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
  const [directionDrawerOpen, setDirectionDrawerOpen] = useState(false);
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
  const flipStopRef = useRef<(index: number) => void>(() => {});
  const successTimer = useRef<number | null>(null);

  useEffect(() => {
    if (fixedTime !== undefined) setTimeInput(fixedTime);
    if (fixedWeekday !== undefined) setWeekday(fixedWeekday);
  }, [fixedTime, fixedWeekday]);

  const allCoinsCompleted = cards.length === 5 && cards.every((card) => card.orientationResult?.locked);
  const lockedCount = cards.filter((card) => card.orientationResult?.locked).length;
  const drawInProgress = Boolean(timeInput || sequenceResult || cards.length > 0 || activeFlipIndex !== null)
    && (!allCoinsCompleted || Boolean(onComplete && !completionSent.current));
  const isFairMode = formulaMode === "fair_datetime";

  // 3-State Phase: 1 = Setup, 2 = Blind 5-Coin 4-Element Compass, 3 = Revealed
  const phase: 1 | 2 | 3 = allCoinsCompleted
    ? 3
    : sequenceResult && validationIssues.length === 0 && cards.length === 5
      ? 2
      : 1;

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
  }, [allCoinsCompleted, cards, draftContextId, draftQuestionGroupId, draftQuestionGroupName, drawDateKey, embedded, formulaMode, isActive, lockedCount, observationDate, onComplete, primaryResearchDirection, recoveryResolved, researchDirectionCodingSource, secondaryResearchDirections, sequenceResult, timeInput, validationIssues, weekday]);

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

  const handleStopFlip = useCallback((index: number) => {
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
  }, [cards, flipStarts]);

  flipStopRef.current = handleStopFlip;

  // 900ms ceremonial 4-element diamond compass spin (matching SingleCardDrawModule)
  useEffect(() => {
    if (activeFlipIndex === null) return;
    const idx = activeFlipIndex;
    const timer = window.setTimeout(() => flipStopRef.current(idx), 900);
    return () => window.clearTimeout(timer);
  }, [activeFlipIndex]);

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
    setSuccessMessage(null);
    setPrimaryResearchDirection(null);
    setSecondaryResearchDirections([]);
    setResearchDirectionCodingSource(null);
    setDirectionDrawerOpen(false);
    completionSent.current = false;
    completionAttempted.current = false;
    pendingCompletion.current = null;
  };

  const runCalculation = async (targetDateKey: string, targetTime: string, targetWeekday: WeekdayKey) => {
    if (activeFlipIndex !== null || completionSaving || operationStatus) return;
    const parsedTime = parseTimeInput(targetTime);
    if (!parsedTime) {
      setFormError("請輸入有效時間，格式需為 HH:MM（例如 09:55），且小時 00～23、分鐘 00～59。");
      return;
    }
    if (formulaMode === "fair_datetime" && !parseLocalDateKey(targetDateKey)) {
      setFormError("請選擇有效的抽牌日期。");
      return;
    }
    setOperationStatus("正在計算五序號…");
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    const nextSequenceResult = generateSequencesByMode(formulaMode, parsedTime.hour, parsedTime.minute, targetDateKey);
    const nextValidationIssues = validateSequences(nextSequenceResult);
    setFormError(null);
    setSequenceResult(nextSequenceResult);
    setValidationIssues(nextValidationIssues);
    setActiveFlipIndex(null);
    setFlipStarts({});
    setCopyMessage(null);
    completionSent.current = false;
    const resolvedDate = formulaMode === "fair_datetime"
      ? (parseLocalDateKey(targetDateKey) ?? new Date())
      : new Date();
    setObservationDate(nextValidationIssues.length > 0 ? null : resolvedDate);
    setCards(nextValidationIssues.length > 0 ? [] : buildDrawCards(nextSequenceResult, targetWeekday));
    setDirectionDrawerOpen(false);
    setOperationStatus(null);
  };

  const handleInstantStartNow = () => {
    if (activeFlipIndex !== null || completionSaving || operationStatus) return;
    const now = new Date();
    const nextDateKey = formatLocalDateKey(now);
    const nextTime = `${padTwoDigits(now.getHours())}:${padTwoDigits(now.getMinutes())}`;
    const nextWeekday = getSystemWeekday(now);
    setDrawDateKey(nextDateKey);
    setTimeInput(nextTime);
    setWeekday(nextWeekday);
    setFormError(null);
    void runCalculation(nextDateKey, nextTime, nextWeekday);
  };

  const handleManualCalculate = () => {
    void runCalculation(drawDateKey, timeInput, weekday);
  };

  const handleStartNextBlindFlip = () => {
    if (activeFlipIndex !== null || allCoinsCompleted || cards.length !== 5) return;
    const nextIndex = cards.findIndex((c) => !c.orientationResult?.locked);
    if (nextIndex < 0) return;
    setFlipStarts((current) => ({ ...current, [nextIndex]: new Date().toISOString() }));
    setActiveFlipIndex(nextIndex);
    setCopyMessage(null);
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
    pendingCompletion.current = null;
    completionAttempted.current = false;
    completionSent.current = false;
    setRecoveryResult({ status: "none" });
    setRecoveryResolved(true);
    const restoredCount = draft.cards.filter((card) => card.orientationResult?.locked).length;
    showTemporarySuccess(`已恢復上次未完成的抽牌進度（${restoredCount} / 5）。`);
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

  const currentBlindIndex = cards.findIndex((c) => !c.orientationResult?.locked);
  const currentBlindCard = currentBlindIndex >= 0 ? cards[currentBlindIndex] : null;
  const isFlipping = activeFlipIndex !== null;
  const primaryDirShort = primaryResearchDirection
    ? `${primaryResearchDirection} ${(RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[primaryResearchDirection] ?? "").replace(/^\d{2}\s+/, "")}`
    : "";

  return (
    <div className="draw-module five-c-module">
      {/* Compact 3-Step Indicator Bar */}
      <nav className="five-c-stepbar" aria-label="五牌抽取進度">
        <span className={`five-c-step${phase === 1 ? " is-active" : " is-done"}`}>
          {phase > 1 ? "✓" : "1."} 時間設定
        </span>
        <span className="five-c-step-arrow" aria-hidden="true">→</span>
        <span className={`five-c-step${phase === 2 ? " is-active" : phase > 2 ? " is-done" : ""}`}>
          {phase > 2 ? "✓" : "2."} 盲抽 5 枚硬幣{phase === 2 ? ` (${lockedCount}/5)` : ""}
        </span>
        <span className="five-c-step-arrow" aria-hidden="true">→</span>
        <span className={`five-c-step${phase === 3 ? " is-active" : ""}`}>
          3. 同步揭曉
        </span>
      </nav>

      {recoveryResult.status !== "none" ? (
        <DrawDraftRecoveryPanel
          result={recoveryResult}
          onRestore={recoveryResult.status === "invalid" ? undefined : handleRestoreDraft}
          onDiscard={handleDiscardDraft}
        />
      ) : null}

      {successMessage ? <StatusMessage tone="success" message={successMessage} /> : null}
      {operationStatus ? <StatusMessage tone="info" message={operationStatus} /> : null}
      {draftError ? <StatusMessage tone="error" message={draftError} onDismiss={() => setDraftError(null)} /> : null}

      {/* ==================== STATE 1: COMPACT FOCUS SETUP ALTAR ==================== */}
      {phase === 1 ? (
        <FiveCardSetupAltar
          embedded={embedded}
          isFairMode={isFairMode}
          formulaMode={formulaMode}
          drawDateKey={drawDateKey}
          timeInput={timeInput}
          weekday={weekday}
          systemWeekday={systemWeekday}
          operationStatus={operationStatus}
          formError={formError}
          validationIssues={validationIssues}
          primaryDirShort={primaryDirShort}
          directionDrawerOpen={directionDrawerOpen}
          primaryResearchDirection={primaryResearchDirection}
          secondaryResearchDirections={secondaryResearchDirections}
          researchDirectionCodingSource={researchDirectionCodingSource}
          timeInputRef={timeInputRef}
          onToggleDirectionDrawer={() => setDirectionDrawerOpen((open) => !open)}
          onFormulaModeChange={handleFormulaModeChange}
          onDrawDateChange={handleDrawDateChange}
          onTimeInputChange={(value) => {
            setTimeInput(value);
            setFormError(null);
            setCopyMessage(null);
          }}
          onUseCurrentDateTime={handleUseCurrentDateTime}
          onWeekdayChange={(nextWeekday) => {
            setWeekday(nextWeekday);
            setCopyMessage(null);
          }}
          onInstantStartNow={handleInstantStartNow}
          onManualCalculate={handleManualCalculate}
          onResearchDirectionChange={(next) => {
            setPrimaryResearchDirection(next.primaryResearchDirection);
            setSecondaryResearchDirections(next.secondaryResearchDirections);
            setResearchDirectionCodingSource(next.researchDirectionCodingSource);
          }}
        />
      ) : null}

      {/* ==================== STATE 2: BLIND 5-COIN 4-ELEMENT COMPASS ALTAR ==================== */}
      {phase === 2 && currentBlindCard && sequenceResult ? (
        <FiveCardBlindAltar
          isFairMode={isFairMode}
          drawDateKey={drawDateKey}
          timeInput={timeInput}
          weekday={weekday}
          cards={cards}
          currentBlindIndex={currentBlindIndex}
          currentBlindCard={currentBlindCard}
          lockedCount={lockedCount}
          isFlipping={isFlipping}
          onRestart={handleRestart}
          onStartNextBlindFlip={handleStartNextBlindFlip}
        />
      ) : null}

      {/* ==================== STATE 3: FULL 5-CARD REVEAL ==================== */}
      {phase === 3 && observationDate ? (
        <FinalResults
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
        />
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
    </div>
  );
}
