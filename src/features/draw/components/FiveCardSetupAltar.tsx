import type { RefObject } from "react";
import { DrawFormulaDropdown } from "../../../components/DrawFormulaDropdown";
import { StatusMessage } from "../../../components/StatusMessage";
import { getWeekdayLabel, weekdayOptions } from "../../../logic/weekday";
import type { DrawCard, DrawFormulaMode, ValidationIssue, WeekdayKey } from "../../../types/tarot";
import { ResearchDirectionSelector } from "../../records/components/ResearchDirectionSelector";
import type {
  TarotResearchDirectionCode,
  TarotResearchDirectionCodingSource,
} from "../../records/types/tarotRecord";
import { formatTimeInput } from "../logic/drawFlow";
import { DrawStageOrnamentLayer, FourElementCompassCard } from "./DrawAltarVisuals";

export interface FiveCardSetupAltarProps {
  embedded: boolean;
  isFairMode: boolean;
  formulaMode: DrawFormulaMode;
  drawDateKey: string;
  timeInput: string;
  weekday: WeekdayKey;
  systemWeekday: WeekdayKey;
  operationStatus: string | null;
  formError: string | null;
  validationIssues: ValidationIssue[];
  primaryDirShort: string;
  directionDrawerOpen: boolean;
  primaryResearchDirection: TarotResearchDirectionCode | null;
  secondaryResearchDirections: TarotResearchDirectionCode[];
  researchDirectionCodingSource: TarotResearchDirectionCodingSource | null;
  timeInputRef: RefObject<HTMLInputElement>;
  onToggleDirectionDrawer: () => void;
  onFormulaModeChange: (mode: DrawFormulaMode) => void;
  onDrawDateChange: (dateKey: string) => void;
  onTimeInputChange: (value: string) => void;
  onUseCurrentDateTime: () => void;
  onWeekdayChange: (weekday: WeekdayKey) => void;
  onInstantStartNow: () => void;
  onManualCalculate: () => void;
  onResearchDirectionChange: (next: {
    primaryResearchDirection: TarotResearchDirectionCode | null;
    secondaryResearchDirections: TarotResearchDirectionCode[];
    researchDirectionCodingSource: TarotResearchDirectionCodingSource | null;
  }) => void;
}

export function FiveCardSetupAltar({
  embedded,
  isFairMode,
  formulaMode,
  drawDateKey,
  timeInput,
  weekday,
  systemWeekday,
  operationStatus,
  formError,
  validationIssues,
  primaryDirShort,
  directionDrawerOpen,
  primaryResearchDirection,
  secondaryResearchDirections,
  researchDirectionCodingSource,
  timeInputRef,
  onToggleDirectionDrawer,
  onFormulaModeChange,
  onDrawDateChange,
  onTimeInputChange,
  onUseCurrentDateTime,
  onWeekdayChange,
  onInstantStartNow,
  onManualCalculate,
  onResearchDirectionChange,
}: FiveCardSetupAltarProps) {
  return (
    <section className="panel five-c-altar" aria-label="五牌抽取設定">
      <div className="five-c-altar-top">
        <span className="single-live-pill">
          <i className="single-live-dot" aria-hidden="true" />
          <span>
            {isFairMode
              ? `Plan B 公平日期時間公式 · 115 年亂序表（${getWeekdayLabel(weekday)}）`
              : "舊版 Plan A 純時間公式 · 僅供歷史紀錄回推對照"}
          </span>
        </span>
        <div className="five-c-top-right">
          {!embedded ? (
            <button
              type="button"
              className={`five-c-dir-pill${primaryResearchDirection ? " is-set" : ""}${directionDrawerOpen ? " is-open" : ""}`}
              aria-expanded={directionDrawerOpen}
              onClick={onToggleDirectionDrawer}
            >
              🎯 {primaryDirShort || "事前研究面向（選填）"}
            </button>
          ) : null}
          {!embedded ? (
            <DrawFormulaDropdown
              formulaMode={formulaMode}
              onChange={onFormulaModeChange}
              disabled={Boolean(operationStatus)}
              variant="five"
            />
          ) : null}
        </div>
      </div>

      {!isFairMode ? (
        <div className="draw-legacy-banner" role="status">
          <span>目前處於舊版 Plan A 純時間公式（僅供歷史紀錄回推對照），部分分鐘可能產生無效或重複序號。</span>
          <button
            type="button"
            className="ghost-button compact-button"
            onClick={() => onFormulaModeChange("fair_datetime")}
          >
            ↺ 切回 Plan B
          </button>
        </div>
      ) : null}

      <div className="single-stage-box is-clock five-c-stage-box">
        <DrawStageOrnamentLayer accent="gold" variant="five" />
        <div className="five-c-setup-body">
          <div className="five-c-setup-head">
            <p className="single-stage-kicker">FIVE-CARD BLIND DRAW</p>
            <h3>選擇抽牌時間，一鍵啟動五牌盲抽</h3>
          </div>

          {embedded ? (
            <div className="draw-context-summary">
              <span>抽牌時間<strong>{timeInput}</strong></span>
              <span>牌卡對照<strong>{getWeekdayLabel(weekday)}</strong></span>
            </div>
          ) : (
            <div className="five-c-inputs-row">
              {isFairMode ? (
                <label className="five-c-field">
                  <span>抽牌日期</span>
                  <input
                    type="date"
                    value={drawDateKey}
                    onChange={(event) => onDrawDateChange(event.target.value)}
                  />
                </label>
              ) : null}
              <label className="five-c-field">
                <span>抽牌時間（HH:MM）</span>
                <div className="five-c-time-inline">
                  <input
                    ref={timeInputRef}
                    type="text"
                    inputMode="numeric"
                    placeholder="09:55"
                    value={timeInput}
                    onChange={(event) => onTimeInputChange(formatTimeInput(event.target.value))}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        onManualCalculate();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="ghost-button compact-button"
                    onClick={onUseCurrentDateTime}
                  >
                    帶入當下
                  </button>
                </div>
              </label>
              <label className="five-c-field">
                <span>對照表星期</span>
                <select
                  value={weekday}
                  onChange={(event) => onWeekdayChange(event.target.value as WeekdayKey)}
                >
                  {weekdayOptions.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.label}{item.key === systemWeekday ? "（今天）" : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {formError ? <StatusMessage tone="error" message={formError} /> : null}
          {validationIssues.length > 0 ? (
            <StatusMessage tone="error" message={`序號無效：${validationIssues[0].reason}（請更換時間或切回 Plan B 公平公式）`} />
          ) : null}

          <div className="five-c-cta-row">
            {!embedded ? (
              <button
                type="button"
                className="single-primary-cta five-c-main-cta"
                disabled={Boolean(operationStatus)}
                onClick={onInstantStartNow}
              >
                ✦ 帶入當下並開始盲抽
              </button>
            ) : null}
            <button
              type="button"
              className={embedded ? "single-primary-cta five-c-main-cta" : "single-sec-btn five-c-sec-cta"}
              disabled={Boolean(operationStatus) || (!embedded && !timeInput.trim())}
              onClick={onManualCalculate}
            >
              {embedded ? "✦ 計算五序號並開始盲抽" : "計算指定時間五序號"}
            </button>
          </div>
        </div>
      </div>

      {!embedded && directionDrawerOpen ? (
        <div className="five-c-dir-drawer">
          <ResearchDirectionSelector
            primary={primaryResearchDirection}
            secondary={secondaryResearchDirections}
            codingSource={researchDirectionCodingSource}
            locked={false}
            mode="pre_draw"
            onChange={onResearchDirectionChange}
          />
        </div>
      ) : null}
    </section>
  );
}

export interface FiveCardBlindAltarProps {
  isFairMode: boolean;
  drawDateKey: string;
  timeInput: string;
  weekday: WeekdayKey;
  cards: DrawCard[];
  currentBlindIndex: number;
  currentBlindCard: DrawCard;
  lockedCount: number;
  isFlipping: boolean;
  onRestart: () => void;
  onStartNextBlindFlip: () => void;
}

export function FiveCardBlindAltar({
  isFairMode,
  drawDateKey,
  timeInput,
  weekday,
  cards,
  currentBlindIndex,
  currentBlindCard,
  lockedCount,
  isFlipping,
  onRestart,
  onStartNextBlindFlip,
}: FiveCardBlindAltarProps) {
  return (
    <section className="panel five-c-altar" aria-label="五牌盲抽四元素羅盤">
      <div className="five-c-altar-top">
        <span className="single-live-pill">
          <i className="single-live-dot is-frozen" aria-hidden="true" />
          <span>
            已鎖定時間 {isFairMode ? `${drawDateKey.replace(/-/g, "/")} ` : ""}{timeInput} · {getWeekdayLabel(weekday)} · {isFairMode ? "Plan B" : "Plan A"}
          </span>
        </span>
        <button
          type="button"
          className="ghost-button compact-button"
          disabled={isFlipping}
          onClick={onRestart}
        >
          ↺ 重新設定
        </button>
      </div>

      {/* 5 Sequence Slot Pills */}
      <div className="five-c-seq-strip" role="list" aria-label="五張序號盲抽進度">
        {cards.map((c, idx) => {
          const isLocked = Boolean(c.orientationResult?.locked);
          const isCurrent = idx === currentBlindIndex;
          return (
            <div
              key={c.sequenceKey}
              role="listitem"
              className={`five-c-seq-pill${isLocked ? " is-done" : isCurrent ? " is-now" : ""}`}
            >
              <span>第 {c.order} 牌</span>
              <strong>
                #{c.formattedSequence} {isLocked ? "✓" : isCurrent ? "●" : ""}
              </strong>
              <small>{isLocked ? "已鎖定" : isCurrent ? (isFlipping ? "旋轉中…" : "待擲幣") : "排隊中"}</small>
            </div>
          );
        })}
      </div>

      {/* Shared 4-Element Rotating Compass Stage */}
      <div className="single-stage-box is-coin five-c-coin-stage">
        <DrawStageOrnamentLayer accent="gold" variant="five" />
        <div className="single-stage-split">
          <FourElementCompassCard
            topLabel={`CARD ${currentBlindCard.order}/5 · #${currentBlindCard.formattedSequence}`}
            isFlipping={isFlipping}
            onFlip={onStartNextBlindFlip}
            title="點擊四元素羅盤拋硬幣鎖定正逆位"
            ariaLabel={`點擊四元素羅盤鎖定第 ${currentBlindCard.order} 張牌正逆位`}
          />

          <div className="single-stage-info">
            <div className="single-stage-kicker">
              ORIENTATION COIN TOSS · {lockedCount} / 5 LOCKED
            </div>
            <h3 className="single-stage-title">
              {isFlipping
                ? `第 ${currentBlindCard.order} 張正逆位判定中…`
                : `準備鎖定第 ${currentBlindCard.order} 張牌（序號 #${currentBlindCard.formattedSequence}）`}
            </h3>
            <p className="five-c-blind-hint">
              採盲抽延遲揭露機制：點擊左側四元素羅盤或下方按鈕以加密亂數鎖定正逆位，第 5 張鎖定完成後即一次揭曉全部五張牌面。
            </p>
            <div className="single-ornament-divider" aria-hidden="true">✦</div>
            <div className="single-stage-actions">
              <button
                type="button"
                className="single-primary-cta"
                disabled={isFlipping}
                onClick={onStartNextBlindFlip}
              >
                {isFlipping
                  ? `第 ${currentBlindCard.order} 張擲幣旋轉中…`
                  : `✦ 拋硬幣鎖定第 ${currentBlindCard.order} ／ 5 張`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
