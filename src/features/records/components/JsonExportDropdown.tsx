import { useEffect, useId, useRef, useState } from "react";
import type { ResearchAcExportTier } from "../logic/tarotRecordBackup";

export type JsonExportDropdownProps = {
  selectionLabel: string;
  selectedGroupCount: number;
  selectedRecordCount: number;
  chatgptAcCount?: number;
  geminiAcCount?: number;
  dualGroupCount?: number;
  exportingSelected: boolean;
  exportingFull: boolean;
  disabledSelected: boolean;
  disabledFull: boolean;
  onExportSelected: (tier: ResearchAcExportTier) => void;
  onExportFull: () => void;
};

export function JsonExportDropdown({
  selectionLabel,
  selectedGroupCount,
  selectedRecordCount,
  chatgptAcCount = 0,
  geminiAcCount = 0,
  dualGroupCount = 0,
  exportingSelected,
  exportingFull,
  disabledSelected,
  disabledFull,
  onExportSelected,
  onExportFull,
}: JsonExportDropdownProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const busy = exportingSelected || exportingFull;
  const allDisabled = disabledSelected && disabledFull;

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

  const triggerLabel = exportingSelected
    ? "研究檔匯出中…"
    : exportingFull
      ? "完整備份中…"
      : "匯出 JSON";

  return (
    <div
      className={`records-export-dropdown${open ? " is-open" : ""}`}
      ref={wrapRef}
    >
      <button
        type="button"
        className="secondary-button records-header-compact-btn records-export-trigger"
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="menu"
        disabled={allDisabled || busy}
        onClick={() => setOpen((current) => !current)}
      >
        <span>{triggerLabel}</span>
        <span className="records-export-chevron" aria-hidden="true">
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
            <path
              d="M2.5 4.25L6 7.75L9.5 4.25"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>

      {open ? (
        <div
          id={menuId}
          className="records-export-popover"
          role="menu"
          aria-label="JSON 匯出選項"
        >
          <div className="records-export-section-label">研究用分層匯出（{selectionLabel} · {selectedGroupCount} 組／{selectedRecordCount} 張）</div>
          <button
            type="button"
            role="menuitem"
            className="records-export-item"
            disabled={disabledSelected || busy}
            onClick={() => {
              setOpen(false);
              onExportSelected("chatgpt");
            }}
          >
            <div className="records-export-item-head">
              <strong>ChatGPT 評估層 JSON</strong>
              <span className="records-export-tag is-chatgpt">ChatGPT · {chatgptAcCount} 筆</span>
            </div>
            <small>完整牌卡與題組 ＋ 僅含 ChatGPT AC 評估</small>
          </button>

          <button
            type="button"
            role="menuitem"
            className="records-export-item"
            disabled={disabledSelected || busy}
            onClick={() => {
              setOpen(false);
              onExportSelected("gemini");
            }}
          >
            <div className="records-export-item-head">
              <strong>Gemini 評估層 JSON</strong>
              <span className="records-export-tag is-gemini">Gemini · {geminiAcCount} 筆</span>
            </div>
            <small>完整牌卡與題組 ＋ 僅含 Gemini AC 評估</small>
          </button>

          <button
            type="button"
            role="menuitem"
            className="records-export-item"
            disabled={disabledSelected || busy || dualGroupCount === 0}
            onClick={() => {
              setOpen(false);
              onExportSelected("dual_shared");
            }}
          >
            <div className="records-export-item-head">
              <strong>共同評估層 JSON（雙評對照）</strong>
              <span className="records-export-tag is-dual">共同雙評 · {dualGroupCount} 組</span>
            </div>
            <small>僅含同時具 ChatGPT＋Gemini 評估之完整題組與雙方 AC</small>
          </button>

          <button
            type="button"
            role="menuitem"
            className="records-export-item"
            disabled={disabledSelected || busy}
            onClick={() => {
              setOpen(false);
              onExportSelected("all");
            }}
          >
            <div className="records-export-item-head">
              <strong>全部研究用 JSON（不區分 AI）</strong>
              <span className="records-export-tag is-research">全部研究</span>
            </div>
            <small>勾選時期全部牌卡、時間分析與所有 AC 評估</small>
          </button>

          <div className="records-export-divider" role="separator" />

          <button
            type="button"
            role="menuitem"
            className="records-export-item"
            disabled={disabledFull || busy}
            onClick={() => {
              setOpen(false);
              onExportFull();
            }}
          >
            <div className="records-export-item-head">
              <strong>匯出完整 JSON 備份</strong>
              <span className="records-export-tag is-backup">全庫備份</span>
            </div>
            <small>
              包含雲端主庫、全部歷史封存集、時間分析與 RNG 稽核摘要
            </small>
          </button>
        </div>
      ) : null}
    </div>
  );
}
