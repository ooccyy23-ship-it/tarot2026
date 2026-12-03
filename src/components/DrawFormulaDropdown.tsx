import { useEffect, useRef, useState } from "react";
import type { DrawFormulaMode } from "../types/tarot";

type DrawFormulaDropdownProps = {
  formulaMode: DrawFormulaMode;
  onChange: (mode: DrawFormulaMode) => void;
  disabled?: boolean;
  variant?: "five" | "single";
};

export function DrawFormulaDropdown({
  formulaMode,
  onChange,
  disabled = false,
  variant = "five",
}: DrawFormulaDropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const isLegacy = formulaMode === "legacy_time";

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);

  const handleSelect = (nextMode: DrawFormulaMode) => {
    setOpen(false);
    if (nextMode !== formulaMode) {
      onChange(nextMode);
    }
  };

  const planBLabel = variant === "single" ? "公平日期時間（Plan B · 鎖定秒數）" : "公平日期時間（Plan B）";
  const planBDesc = variant === "single"
    ? "本期正式主要公式｜當下秒數即時鎖定、同分鐘連抽不撞號"
    : "本期正式主要公式｜依日期＋時間決定性均勻洗牌、100% 有效不撞號";
  const planADesc = variant === "single"
    ? "僅供早期紀錄回推與對照使用（手動輸入 HH:MM）"
    : "僅供歷史紀錄回推與對照使用（HH:MM 四則運算）";

  return (
    <div className="draw-formula-dropdown" ref={rootRef}>
      <button
        type="button"
        className={`draw-formula-pill-trigger${isLegacy ? " is-legacy" : ""}${open ? " is-open" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        <span>{isLegacy ? "⚠ Plan A 舊版公式" : "✦ Plan B 公平公式"}</span>
        <span className="draw-formula-pill-chevron" aria-hidden="true">
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
            <path d="M2.5 4.25L6 7.75L9.5 4.25" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>

      {open ? (
        <div className="draw-formula-menu" role="menu" aria-label="切換抽牌公式">
          <button
            type="button"
            role="menuitemradio"
            aria-checked={!isLegacy}
            className={`draw-formula-menu-option${!isLegacy ? " is-active" : ""}`}
            onClick={() => handleSelect("fair_datetime")}
          >
            <span className="draw-formula-menu-top">
              <strong>{planBLabel}</strong>
              {!isLegacy ? <em className="draw-formula-menu-check" aria-hidden="true">✓</em> : null}
            </span>
            <small>{planBDesc}</small>
          </button>

          <button
            type="button"
            role="menuitemradio"
            aria-checked={isLegacy}
            className={`draw-formula-menu-option is-legacy-option${isLegacy ? " is-active" : ""}`}
            onClick={() => handleSelect("legacy_time")}
          >
            <span className="draw-formula-menu-top">
              <strong>舊版純時間公式（Plan A）</strong>
              {isLegacy ? <em className="draw-formula-menu-check" aria-hidden="true">✓</em> : null}
            </span>
            <small>{planADesc}</small>
          </button>
        </div>
      ) : null}
    </div>
  );
}
