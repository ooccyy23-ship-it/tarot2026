import type { TarotRecordImportSource } from "../types/tarotRecord";

const SOURCE_CONFIG: Record<TarotRecordImportSource | "unknown", { label: string; className: string }> = {
  draw_result: { label: "系統抽牌", className: "is-draw-result" },
  manual_text: { label: "手動匯入", className: "is-manual-text" },
  unknown: { label: "未標記來源", className: "is-unknown" },
};

export function ImportSourceBadge({ importSource }: { importSource?: TarotRecordImportSource }) {
  const config = SOURCE_CONFIG[importSource ?? "unknown"];
  return (
    <span className={`import-source-badge ${config.className}`}>
      {config.label}
    </span>
  );
}
