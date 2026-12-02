import { useEffect, useId, useRef, useState } from "react";
import type { SelectedEraSummary } from "../logic/eraFilter";
import type { ArchiveEraOption, SelectableArchiveEraId } from "../types/archive";

export type EraFilterDropdownProps = {
  options: ArchiveEraOption[];
  selectedEras: SelectableArchiveEraId[];
  summary: SelectedEraSummary;
  onToggleEra: (eraId: SelectableArchiveEraId) => void;
  onSelectSingleEra: (eraId: SelectableArchiveEraId) => void;
  onSelectAllEras: () => void;
  loadingArchiveData?: boolean;
  archiveError?: string;
  onOpenManager?: () => void;
  variant?: "toolbar" | "standalone" | "header";
};

export function EraFilterDropdown({
  options,
  selectedEras,
  summary,
  onToggleEra,
  onSelectSingleEra,
  onSelectAllEras,
  loadingArchiveData = false,
  archiveError = "",
  onOpenManager,
  variant = "toolbar",
}: EraFilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (options.length <= 1) return null;

  const selectedSet = new Set<SelectableArchiveEraId>(selectedEras);
  const toneClass = summary.isMerged
    ? "is-merged-era"
    : summary.isOnlyActive
      ? "is-active-era"
      : "is-historical-era";

  return (
    <div
      className={`era-dropdown-wrap is-${variant}${open ? " is-open" : ""}`}
      ref={wrapRef}
    >
      <div className="era-dropdown-trigger-group">
        {variant !== "header" ? (
          <span className="era-dropdown-field-label">檢視紀元</span>
        ) : null}
        <button
          type="button"
          className={`era-dropdown-trigger ${toneClass}`}
          aria-expanded={open}
          aria-controls={popoverId}
          aria-haspopup="dialog"
          title={`檢視紀元：${summary.fullTitle}`}
          onClick={() => setOpen((current) => !current)}
        >
          {summary.isMerged ? (
            <span className="era-dropdown-glyph is-merged" aria-hidden="true">◈</span>
          ) : summary.isOnlyActive ? (
            <i className="archive-era-dot is-live" aria-hidden="true" />
          ) : (
            <span className="era-dropdown-glyph is-archive" aria-hidden="true">◷</span>
          )}
          <strong className="era-dropdown-trigger-label">{summary.pillLabel}</strong>
          <span className="era-dropdown-trigger-count">{summary.totalGroupCount} 組</span>
          <span className="era-dropdown-chevron" aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path
                d="M2.5 4.25L6 7.75L9.5 4.25"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </button>
      </div>

      {loadingArchiveData ? (
        <span className="era-dropdown-inline-status" aria-live="polite">載入中…</span>
      ) : null}

      {open ? (
        <div
          id={popoverId}
          className="era-dropdown-popover"
          role="dialog"
          aria-label="選擇要檢視或合併的資料紀元"
        >
          <div className="era-dropdown-popover-head">
            <div>
              <strong>勾選要納入分析的紀元</strong>
              <small>
                已選 {summary.selectedCount} / {options.length} 期 · 共 {summary.totalGroupCount} 組
              </small>
            </div>
            <div className="era-dropdown-quick-actions">
              <button
                type="button"
                className="era-dropdown-mini-btn"
                disabled={summary.isOnlyActive}
                onClick={() => onSelectSingleEra("active")}
              >
                只看本期
              </button>
              <button
                type="button"
                className="era-dropdown-mini-btn"
                disabled={summary.isAllSelected}
                onClick={onSelectAllEras}
              >
                全選
              </button>
            </div>
          </div>

          <div className="era-dropdown-option-list" role="group" aria-label="資料紀元清單">
            {options.map((option) => {
              const eraId = option.id as SelectableArchiveEraId;
              const checked = selectedSet.has(eraId);
              const isOnlySelected = checked && selectedSet.size === 1;
              return (
                <div
                  key={option.id}
                  className={`era-dropdown-option${checked ? " is-checked" : ""}${option.isHistorical ? " is-historical" : " is-live"}`}
                >
                  <label className="era-dropdown-check-label">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isOnlySelected}
                      onChange={() => onToggleEra(eraId)}
                    />
                    <span className="era-dropdown-option-indicator" aria-hidden="true">
                      {option.id === "active" ? (
                        <i className="archive-era-dot is-live" />
                      ) : (
                        <span className="era-dropdown-glyph is-archive">◷</span>
                      )}
                    </span>
                    <span className="era-dropdown-option-text">
                      <strong>{option.label}</strong>
                      <small>
                        {option.dateRange ? `${option.dateRange} · ` : ""}
                        {option.groupCount ?? 0} 組
                        {option.isReadOnly ? " · 唯讀封存" : ""}
                      </small>
                    </span>
                  </label>
                  {!isOnlySelected ? (
                    <button
                      type="button"
                      className="era-dropdown-only-btn"
                      onClick={() => onSelectSingleEra(eraId)}
                      title={`僅檢視「${option.label}」`}
                    >
                      單選
                    </button>
                  ) : (
                    <span className="era-dropdown-current-tag">目前</span>
                  )}
                </div>
              );
            })}
          </div>

          {archiveError ? (
            <p className="status-message error era-dropdown-error" role="alert">{archiveError}</p>
          ) : null}

          <div className="era-dropdown-popover-foot">
            {onOpenManager ? (
              <button
                type="button"
                className="era-dropdown-manage-link"
                onClick={() => {
                  setOpen(false);
                  onOpenManager();
                }}
              >
                ⚙ 封存與歸零設定
              </button>
            ) : (
              <a
                className="era-dropdown-manage-link"
                href="#/records"
                onClick={() => setOpen(false)}
              >
                ⚙ 封存與歸零設定
              </a>
            )}
            <button
              type="button"
              className="secondary-button compact-button"
              onClick={() => setOpen(false)}
            >
              完成
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
