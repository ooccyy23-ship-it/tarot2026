import type { Ref } from "react";
import { getWeekdayFromDateKey, getWeekdayLabel, weekdayOptions } from "../logic/weekday";
import type { DrawFormulaMode, WeekdayKey } from "../types/tarot";
import { DrawFormulaDropdown } from "./DrawFormulaDropdown";
import { StatusMessage } from "./StatusMessage";

type DrawSettingsProps = {
  formulaMode: DrawFormulaMode;
  formulaVariant?: "five" | "single";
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
  formulaVariant = "five",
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
          <DrawFormulaDropdown
            formulaMode={formulaMode}
            onChange={onFormulaModeChange}
            disabled={disabled}
            variant={formulaVariant}
          />
          {onToggleCollapsed ? (
            <button className="ghost-button compact-button" type="button" onClick={onToggleCollapsed}>
              收合
            </button>
          ) : null}
        </div>
      </div>

      {formulaMode === "legacy_time" ? (
        <div className="draw-legacy-banner" role="status">
          <span>
            ⚠ 目前處於 <strong>舊版純時間公式（Plan A）</strong>，僅供歷史紀錄對照；重新整理頁面後會自動恢復為 Plan B。
          </span>
          <button
            type="button"
            className="draw-return-planb-button"
            disabled={disabled}
            onClick={() => onFormulaModeChange("fair_datetime")}
          >
            ↺ 切回 Plan B
          </button>
        </div>
      ) : null}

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
