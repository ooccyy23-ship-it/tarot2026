import {
  getCardSuitKey,
  TarotCardSuitMarker,
  TarotElementIcon,
} from "../../../components/ui/TarotCardSuitMarker";
import { getWeekdayLabel } from "../../../logic/weekday";
import type { DrawCard, SingleSequenceResult, WeekdayKey } from "../../../types/tarot";
import { formatTimeWithSecondsInput, type SingleSessionHistoryItem } from "../logic/singleDraw";

export interface SingleDrawHistoryRailProps {
  sessionHistory: SingleSessionHistoryItem[];
  copying: boolean;
  onImportSequentialBatch: () => void;
  onCopyBatch: () => void;
  onClearHistory: () => void;
  onCopyHistoryItem: (item: SingleSessionHistoryItem) => void;
}

export function SingleDrawHistoryRail({
  sessionHistory,
  copying,
  onImportSequentialBatch,
  onCopyBatch,
  onClearHistory,
  onCopyHistoryItem,
}: SingleDrawHistoryRailProps) {
  return (
    <aside className="panel single-history-rail" aria-label="本次單抽暫存紀錄">
      <div className="single-history-head">
        <h2>本次單抽暫存（{sessionHistory.length} 張）</h2>
        <div className="single-history-head-actions">
          {sessionHistory.length === 3 || sessionHistory.length === 5 ? (
            <button className="single-mini-btn" type="button" onClick={onImportSequentialBatch}>
              存為觀測
            </button>
          ) : null}
          <button
            className="single-mini-btn"
            type="button"
            disabled={sessionHistory.length === 0 || copying}
            onClick={onCopyBatch}
          >
            複製全部
          </button>
          <button
            className="single-mini-btn"
            type="button"
            disabled={sessionHistory.length === 0}
            onClick={onClearHistory}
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
                  onClick={() => onCopyHistoryItem(item)}
                >
                  複製
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}

export type SingleVerifyPreview =
  | {
    valid: true;
    card: DrawCard;
    sequenceResult: SingleSequenceResult;
    weekday: WeekdayKey;
  }
  | {
    valid: false;
    message: string;
  }
  | null;

export interface SingleDrawVerifyDrawerProps {
  verifyDateKey: string;
  verifyTimeInput: string;
  verifyExcludedInput: string;
  verifyPreview: SingleVerifyPreview;
  onVerifyDateKeyChange: (value: string) => void;
  onVerifyTimeInputChange: (value: string) => void;
  onVerifyExcludedInputChange: (value: string) => void;
}

export function SingleDrawVerifyDrawer({
  verifyDateKey,
  verifyTimeInput,
  verifyExcludedInput,
  verifyPreview,
  onVerifyDateKeyChange,
  onVerifyTimeInputChange,
  onVerifyExcludedInputChange,
}: SingleDrawVerifyDrawerProps) {
  return (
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
              onChange={(event) => onVerifyDateKeyChange(event.target.value)}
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
              onChange={(event) => onVerifyTimeInputChange(formatTimeWithSecondsInput(event.target.value))}
            />
          </label>
          <label className="field">
            <span className="field-label">同輪已抽序號（選填，僅撞號順延時需填）</span>
            <input
              className="text-input draw-input"
              type="text"
              placeholder="例如 74, 42（未撞號可留空）"
              value={verifyExcludedInput}
              onChange={(event) => onVerifyExcludedInputChange(event.target.value)}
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
  );
}
