import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createObservationId, formatObservationDate } from "../features/draw/logic/observationMetadata";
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
  onSaveOpenObservation?: () => void;
  savingOpenObservation?: boolean;
  openObservationSavedGroupId?: string | null;
  openObservationSavedCode?: string | null;
  openObservationError?: string | null;
  onSendToTimeAnalysis?: () => void;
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
  savingOpenObservation = false,
  openObservationSavedGroupId = null,
  openObservationSavedCode = null,
  openObservationError = null,
  onSendToTimeAnalysis,
  onRestart,
}: FinalResultsProps) {
  const [copied, setCopied] = useState(false);
  const [copying, setCopying] = useState(false);
  const resetTimer = useRef<number | null>(null);
  const observationId = createObservationId(observationDate, drawTime);

  useEffect(() => () => {
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
  }, []);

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

  const hasDestinationRow = Boolean(onImport || onSaveOpenObservation || onSendToTimeAnalysis);

  return (
    <section className="panel draw-panel final-results-panel">
      <div className="section-heading">
        <p className="eyebrow">步驟 4</p>
        <h2>最終牌組結果</h2>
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

      <div className="copy-preview final-copy-preview">
        <p>觀測編號：{observationId}</p>
        <p>觀測日期：{formatObservationDate(observationDate)}</p>
        <p>抽牌時間：{drawTime}</p>
        <p>星期對照：{getWeekdayLabel(weekday)}</p>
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
                className={`secondary-button${openObservationSavedGroupId ? " is-saved" : ""}`}
                type="button"
                disabled={savingOpenObservation || Boolean(openObservationSavedGroupId)}
                onClick={onSaveOpenObservation}
              >
                {savingOpenObservation
                  ? "儲存無題觀測中…"
                  : openObservationSavedGroupId
                    ? "已存為無題觀測 ✓"
                    : "直接存為無題觀測"}
              </button>
            ) : null}
            {onSendToTimeAnalysis ? <button className="secondary-button" type="button" onClick={onSendToTimeAnalysis}>帶入時間分析</button> : null}
          </div>
        ) : null}
        {openObservationSavedGroupId ? (
          <div className="final-open-obs-banner" role="status" aria-live="polite">
            <span>
              無題觀測 <strong>{openObservationSavedCode ?? openObservationSavedGroupId}</strong> 已直接寫入雲端資料庫。
            </span>
            <a
              className="ghost-button compact-button button-link"
              href={`#/records/detail?groupId=${encodeURIComponent(openObservationSavedGroupId)}`}
            >
              查看並補備註
            </a>
          </div>
        ) : null}
        {openObservationError ? (
          <p className="status-message error" role="alert">
            {openObservationError}
          </p>
        ) : null}
      </div>
    </section>
  );
}
