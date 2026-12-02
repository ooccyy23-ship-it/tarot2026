import type { Ref } from "react";
import { getWeekdayFromDateKey, getWeekdayLabel, weekdayOptions } from "../logic/weekday";
import type { DrawFormulaMode, WeekdayKey } from "../types/tarot";
import { StatusMessage } from "./StatusMessage";

type DrawSettingsProps = {
  formulaMode: DrawFormulaMode;
  drawDateKey: string;
  timeInput: string;
  weekday: WeekdayKey;
  systemWeekday: WeekdayKey;
  error: string | null;
  onFormulaModeChange: (mode: DrawFormulaMode) => void;
  onDrawDateChange: (dateKey: string) => void;
  onUseCurrentDateTime?: () => void;
  onTimeInputChange: (value: string) => void;
  onWeekdayChange: (value: WeekdayKey) => void;
  onSubmit: () => void;
  submitLabel?: string;
  disabled?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  disabledReason?: string;
};

export function DrawSettings({
  formulaMode,
  drawDateKey,
  timeInput,
  weekday,
  systemWeekday,
  error,
  onFormulaModeChange,
  onDrawDateChange,
  onUseCurrentDateTime,
  onTimeInputChange,
  onWeekdayChange,
  onSubmit,
  submitLabel = "計算五個序號",
  disabled = false,
  inputRef,
  collapsed = false,
  onToggleCollapsed,
  disabledReason,
}: DrawSettingsProps) {
  const expectedWeekday = formulaMode === "fair_datetime"
    ? (getWeekdayFromDateKey(drawDateKey) ?? systemWeekday)
    : systemWeekday;
  const formulaLabel = formulaMode === "fair_datetime" ? "公平日期時間" : "舊版純時間";

  if (collapsed) {
    return (
      <section className="draw-collapsed-strip" aria-label="步驟 1 抽牌設定摘要">
        <div className="draw-collapsed-left">
          <span className="draw-check-orb" aria-hidden="true">✓</span>
          <strong>步驟 1 抽牌設定</strong>
          <span>
            {formulaLabel} · {formulaMode === "fair_datetime" ? `${drawDateKey.replace(/-/g, "/")} ` : ""}{timeInput || "尚未輸入"} · {getWeekdayLabel(weekday)}
          </span>
        </div>
        {onToggleCollapsed ? (
          <button className="ghost-button compact-button" type="button" onClick={onToggleCollapsed}>
            展開查看
          </button>
        ) : null}
      </section>
    );
  }

  return (
    <section className="panel draw-panel draw-settings-panel">
      <div className="section-heading draw-step-heading">
        <div>
          <p className="eyebrow">步驟 1</p>
          <h2>抽牌設定</h2>
        </div>
        <div className="draw-step-head-right">
          <span className="draw-step-meta-tag">
            {formulaMode === "fair_datetime" ? "Plan B 公平時期 · 115 年亂序表" : "舊版純時間 · 115 年亂序表"}
          </span>
          {onToggleCollapsed ? (
            <button className="ghost-button compact-button" type="button" onClick={onToggleCollapsed}>
              收合
            </button>
          ) : null}
        </div>
      </div>

      <div className="draw-formula-switcher" role="group" aria-label="序號公式模式">
        <button
          type="button"
          className={`draw-formula-pill ${formulaMode === "fair_datetime" ? "is-active" : ""}`}
          aria-pressed={formulaMode === "fair_datetime"}
          disabled={disabled}
          onClick={() => onFormulaModeChange("fair_datetime")}
        >
          <span className="draw-formula-pill-top">
            <strong>公平日期時間（方案 B）</strong>
            <em className="draw-formula-rec-tag">推薦</em>
          </span>
          <small>依日期＋時間決定性均勻洗牌，100% 有效不撞號、可回推重算</small>
        </button>
        <button
          type="button"
          className={`draw-formula-pill ${formulaMode === "legacy_time" ? "is-active" : ""}`}
          aria-pressed={formulaMode === "legacy_time"}
          disabled={disabled}
          onClick={() => onFormulaModeChange("legacy_time")}
        >
          <span className="draw-formula-pill-top">
            <strong>舊版純時間公式</strong>
          </span>
          <small>僅依 HH:MM 四則運算，保留供歷史紀錄對照與回推</small>
        </button>
      </div>

      <div className={`settings-grid draw-input-well ${formulaMode === "fair_datetime" ? "is-three-col" : ""}`}>
        {formulaMode === "fair_datetime" ? (
          <label className="field">
            <span className="field-label">抽牌日期</span>
            <input
              className="text-input draw-input"
              type="date"
              value={drawDateKey}
              disabled={disabled}
              onChange={(event) => onDrawDateChange(event.target.value)}
            />
            <small>選擇當下或歷史日期，切換日期會自動同步星期對照表。</small>
          </label>
        ) : null}

        <label className="field">
          <span className="field-label-row">
            <span className="field-label">抽牌時間</span>
            {onUseCurrentDateTime ? (
              <button
                className="draw-now-chip-button"
                type="button"
                disabled={disabled}
                onClick={onUseCurrentDateTime}
              >
                帶入當下時間
              </button>
            ) : null}
          </span>
          <input
            className="text-input draw-input"
            type="text"
            inputMode="numeric"
            maxLength={5}
            placeholder="請輸入 09:55"
            value={timeInput}
            disabled={disabled}
            ref={inputRef}
            onChange={(event) => onTimeInputChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !disabled) {
                event.preventDefault();
                onSubmit();
              }
            }}
          />
          <small>輸入 4 位數字自動補齊 HH:MM，按 Enter 快速計算。</small>
        </label>

        <label className="field">
          <span className="field-label">對照表星期（115 年亂序表）</span>
          <select
            className="select-input draw-input"
            value={weekday}
            disabled={disabled}
            onChange={(event) => onWeekdayChange(event.target.value as WeekdayKey)}
          >
            {weekdayOptions.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
          <small>
            {formulaMode === "fair_datetime"
              ? `依抽牌日期對應為 ${getWeekdayLabel(expectedWeekday)}。`
              : `系統今日預設為 ${getWeekdayLabel(systemWeekday)}。`}
          </small>
        </label>
      </div>

      {weekday !== expectedWeekday ? (
        <StatusMessage tone="warning" message="目前選擇的對照表星期與抽牌日期不一致" />
      ) : null}
      {error ? <StatusMessage tone="error" message={error} /> : null}

      <div className="draw-settings-actions draw-settings-footer">
        <span className="draw-settings-hint">
          {disabled && disabledReason ? disabledReason : "完成計算後將自動收合步驟 1 並導引至盲抽步驟。"}
        </span>
        <button className="primary-button draw-submit-button" type="button" disabled={disabled} onClick={onSubmit}>
          ✦ {submitLabel}
        </button>
      </div>
    </section>
  );
}
