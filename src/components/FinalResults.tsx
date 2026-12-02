import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createObservationId, formatObservationDate } from "../features/draw/logic/observationMetadata";
import {
  OPEN_OBSERVATION_NOTE_MAX_CHARS,
  OPEN_OBSERVATION_NOTE_MIN_CHARS,
  countOpenObservationNoteChars,
  isWithinOpenObservationLength,
} from "../features/records/logic/geminiOpenObservation";
import { createOpenObservationCode } from "../features/records/logic/openObservation";
import { getWeekdayLabel } from "../logic/weekday";
import type { DrawCard, WeekdayKey } from "../types/tarot";
import { getCardSuitKey, TarotCardSuitMarker } from "./ui/TarotCardSuitMarker";

type FinalResultsProps = {
  drawTime: string;
  observationDate: Date;
  weekday: WeekdayKey;
  cards: DrawCard[];
  onCopy: () => Promise<boolean>;
  onImport?: () => void;
  onSaveOpenObservation?: (note: string) => void | Promise<void>;
  onGenerateOpenObservationNote?: (apiKeyOverride?: string) => Promise<string | null>;
  hasGeminiApiKey?: boolean;
  onSaveGeminiApiKey?: (apiKey: string) => void;
  generatingOpenObservationNote?: boolean;
  savingOpenObservation?: boolean;
  openObservationSavedGroupId?: string | null;
  openObservationSavedCode?: string | null;
  openObservationError?: string | null;
  onRestart?: () => void;
};

export function FinalResults({
  drawTime,
  observationDate,
  weekday,
  cards,
  onCopy,
  onImport,
  onSaveOpenObservation,
  onGenerateOpenObservationNote,
  hasGeminiApiKey = false,
  onSaveGeminiApiKey,
  generatingOpenObservationNote = false,
  savingOpenObservation = false,
  openObservationSavedGroupId = null,
  openObservationSavedCode = null,
  openObservationError = null,
  onRestart,
}: FinalResultsProps) {
  const [copied, setCopied] = useState(false);
  const [copying, setCopying] = useState(false);
  const [openObsPanelOpen, setOpenObsPanelOpen] = useState(false);
  const [openObsNote, setOpenObsNote] = useState("");
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const resetTimer = useRef<number | null>(null);
  const observationId = createObservationId(observationDate, drawTime);
  const dateKey = `${observationDate.getFullYear()}-${String(observationDate.getMonth() + 1).padStart(2, "0")}-${String(observationDate.getDate()).padStart(2, "0")}`;
  const previewOpenObsCode = createOpenObservationCode(dateKey, drawTime);

  useEffect(() => () => {
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
  }, []);

  // Collapse drawer automatically once saved
  useEffect(() => {
    if (openObservationSavedGroupId) {
      setOpenObsPanelOpen(false);
    }
  }, [openObservationSavedGroupId]);

  const handleCopy = async () => {
    if (copying) return;
    setCopying(true);
    try {
      const succeeded = await onCopy();
      if (!succeeded) return;
      setCopied(true);
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
      resetTimer.current = window.setTimeout(() => setCopied(false), 1500);
    } finally {
      setCopying(false);
    }
  };

  const handleTriggerGemini = async () => {
    if (!onGenerateOpenObservationNote || generatingOpenObservationNote) return;
    if (!hasGeminiApiKey && !apiKeyDraft.trim()) {
      setShowKeyInput(true);
      return;
    }
    const effectiveKey = apiKeyDraft.trim() || undefined;
    if (effectiveKey && onSaveGeminiApiKey) {
      onSaveGeminiApiKey(effectiveKey);
      setApiKeyDraft("");
      setShowKeyInput(false);
    }
    const generated = await onGenerateOpenObservationNote(effectiveKey);
    if (generated) {
      setOpenObsNote(generated);
    }
  };

  const noteCharCount = countOpenObservationNoteChars(openObsNote);
  const noteLengthValid = isWithinOpenObservationLength(openObsNote);
  const hasDestinationRow = Boolean(onImport || onSaveOpenObservation);

  const uprightCount = cards.filter((card) => card.orientationResult?.orientation === "upright").length;
  const reversedCount = cards.length - uprightCount;

  return (
    <section className="panel draw-panel final-results-panel">
      <div className="section-heading draw-step-heading">
        <div>
          <p className="eyebrow">步驟 4</p>
          <h2>最終牌組結果</h2>
        </div>
        <span className="final-orientation-summary-chip">
          <b className="is-up">正位 {uprightCount}</b>
          <i aria-hidden="true">·</i>
          <b className="is-rev">逆位 {reversedCount}</b>
        </span>
      </div>

      <div className="final-results">
        {cards.map((card, index) => {
          const suit = getCardSuitKey(card.mapping.cardName);
          const orientation = card.orientationResult?.orientation === "upright" ? "upright" : "reversed";
          return (
            <article
              key={card.sequenceKey}
              className={`final-card is-suit-${suit} is-${orientation}`}
              style={{ "--card-index": index } as CSSProperties}
            >
              <div className="final-card-header">
                <h3>第{card.order}張</h3>
                <span className={`final-card-chip is-${orientation}`}>
                  {orientation === "upright" ? "正位" : "逆位"}
                </span>
              </div>
              <div className="final-card-suit-row">
                <TarotCardSuitMarker cardName={card.mapping.cardName} suit={suit} showLabel />
              </div>
              <strong className={`final-card-name${suit === "major" ? " is-major-name" : ""}`}>
                {card.mapping.cardName}
              </strong>
              <div className="final-card-meta">
                <span>序號 {card.formattedSequence}</span>
                <span>牌號 {card.mapping.cardNumber}</span>
                <span>硬幣 {card.orientationResult?.coinSide === "heads" ? "正面" : "反面"}</span>
              </div>
            </article>
          );
        })}
      </div>

      <div className="copy-preview final-copy-preview final-meta-bar">
        <div><span>觀測編號</span><strong>{observationId}</strong></div>
        <div><span>觀測日期</span><strong>{formatObservationDate(observationDate)}</strong></div>
        <div><span>抽牌時間</span><strong>{drawTime}</strong></div>
        <div><span>星期對照</span><strong>{getWeekdayLabel(weekday)}</strong></div>
      </div>

      <div className="final-actions-stack">
        <div className={`actions-row final-actions-row${onRestart ? "" : " is-single"}`}>
          <button className="primary-button" type="button" disabled={copying} onClick={() => void handleCopy()}>
            {copying ? "複製中…" : copied ? "已複製完整結果" : "複製完整結果"}
          </button>
          {onRestart ? (
            <button className="ghost-button" type="button" onClick={onRestart}>
              重新開始
            </button>
          ) : null}
        </div>
        {hasDestinationRow ? (
          <div className="final-destination-row" role="group" aria-label="帶入紀錄與分析">
            {onImport ? <button className="secondary-button" type="button" onClick={onImport}>匯入抽牌紀錄</button> : null}
            {onSaveOpenObservation ? (
              <button
                className={`secondary-button final-open-obs-cta${openObservationSavedGroupId ? " is-saved" : openObsPanelOpen ? " is-active-drawer" : ""}`}
                type="button"
                disabled={savingOpenObservation || Boolean(openObservationSavedGroupId)}
                aria-expanded={openObsPanelOpen}
                onClick={() => setOpenObsPanelOpen((prev) => !prev)}
              >
                {savingOpenObservation
                  ? "儲存無題觀測中…"
                  : openObservationSavedGroupId
                    ? "已存為無題觀測 ✓"
                    : openObsPanelOpen
                      ? "收合無題觀測面板"
                      : "✦ 儲存為無題觀測"}
              </button>
            ) : null}
          </div>
        ) : null}

        {openObsPanelOpen && onSaveOpenObservation && !openObservationSavedGroupId ? (
          <div className="final-open-obs-drawer" aria-label="無題觀測備註與儲存">
            <div className="final-open-obs-drawer-head">
              <div>
                <p className="eyebrow">Open Observation · {previewOpenObsCode}</p>
                <h3>無題觀測備註與儲存</h3>
              </div>
              <span
                className={`final-open-obs-char-badge${
                  noteCharCount === 0
                    ? ""
                    : noteLengthValid
                      ? " is-valid"
                      : " is-warning"
                }`}
              >
                {noteCharCount === 0
                  ? `建議 ${OPEN_OBSERVATION_NOTE_MIN_CHARS}～${OPEN_OBSERVATION_NOTE_MAX_CHARS} 字`
                  : noteLengthValid
                    ? `${noteCharCount} 字 · 符合 80～100 字`
                    : `${noteCharCount} 字（規範 ${OPEN_OBSERVATION_NOTE_MIN_CHARS}～${OPEN_OBSERVATION_NOTE_MAX_CHARS} 字）`}
              </span>
            </div>

            {onGenerateOpenObservationNote ? (
              <div className="final-open-obs-ai-bar">
                <button
                  className="secondary-button"
                  type="button"
                  disabled={generatingOpenObservationNote || savingOpenObservation}
                  onClick={() => void handleTriggerGemini()}
                >
                  {generatingOpenObservationNote
                    ? "Gemini 解讀中…"
                    : openObsNote.trim()
                      ? "✦ 重新讓 Gemini 解讀（80～100 字）"
                      : "✦ Gemini 自動解讀（80～100 字）"}
                </button>
                {hasGeminiApiKey && !showKeyInput ? (
                  <button
                    className="ghost-button compact-button"
                    type="button"
                    onClick={() => setShowKeyInput(true)}
                  >
                    更換金鑰
                  </button>
                ) : null}
              </div>
            ) : null}

            {showKeyInput ? (
              <div className="final-open-obs-key-row">
                <input
                  className="text-input draw-input"
                  type="password"
                  placeholder="貼上 Gemini API Key（與時間分析共用，僅存本機瀏覽器）"
                  value={apiKeyDraft}
                  onChange={(event) => setApiKeyDraft(event.target.value)}
                />
                <button
                  className="secondary-button compact-button"
                  type="button"
                  disabled={!apiKeyDraft.trim()}
                  onClick={() => {
                    if (apiKeyDraft.trim() && onSaveGeminiApiKey) {
                      onSaveGeminiApiKey(apiKeyDraft.trim());
                      setApiKeyDraft("");
                      setShowKeyInput(false);
                    }
                  }}
                >
                  儲存金鑰
                </button>
              </div>
            ) : null}

            <label className="final-open-obs-note-field">
              <span>觀測備註（確認內容後按儲存，可微調或留空）</span>
              <textarea
                rows={3}
                value={openObsNote}
                disabled={generatingOpenObservationNote || savingOpenObservation}
                placeholder="點上方「Gemini 自動解讀（80～100 字）」產生客觀牌面摘要，檢視滿意後直接按儲存。"
                onChange={(event) => setOpenObsNote(event.target.value)}
              />
            </label>

            {openObservationError ? (
              <p className="status-message error" role="alert">
                {openObservationError}
              </p>
            ) : null}

            <div className="final-open-obs-drawer-actions">
              <button
                className="primary-button"
                type="button"
                disabled={savingOpenObservation || generatingOpenObservationNote}
                onClick={() => void onSaveOpenObservation(openObsNote.trim())}
              >
                {savingOpenObservation ? "正在儲存無題觀測…" : "確認儲存無題觀測"}
              </button>
              <button
                className="ghost-button"
                type="button"
                disabled={savingOpenObservation}
                onClick={() => setOpenObsPanelOpen(false)}
              >
                取消
              </button>
            </div>
          </div>
        ) : null}

        {openObservationSavedGroupId ? (
          <div className="final-open-obs-banner" role="status" aria-live="polite">
            <div className="final-open-obs-banner-copy">
              <span>
                無題觀測 <strong>{openObservationSavedCode ?? openObservationSavedGroupId}</strong> 已寫入雲端資料庫。
              </span>
              {openObsNote.trim() ? <small className="final-open-obs-saved-note">備註：{openObsNote.trim()}</small> : null}
            </div>
            <a
              className="ghost-button compact-button button-link"
              href={`#/records/detail?groupId=${encodeURIComponent(openObservationSavedGroupId)}`}
            >
              查看這筆觀測
            </a>
          </div>
        ) : null}
        {!openObsPanelOpen && openObservationError ? (
          <p className="status-message error" role="alert">
            {openObservationError}
          </p>
        ) : null}
      </div>
    </section>
  );
}
