import type { ArchiveEraOption, ArchiveEraSelection } from "../types/archive";

type ArchiveEraBarProps = {
  options: ArchiveEraOption[];
  selectedEra: ArchiveEraSelection;
  onSelectEra: (era: ArchiveEraSelection) => void;
  loadingArchiveData?: boolean;
  archiveError?: string;
  onOpenManager?: () => void;
};

export function ArchiveEraBar({
  options,
  selectedEra,
  onSelectEra,
  loadingArchiveData = false,
  archiveError = "",
  onOpenManager,
}: ArchiveEraBarProps) {
  if (options.length <= 1 && !onOpenManager) return null;

  const current = options.find((item) => item.id === selectedEra) ?? options[0];

  return (
    <section className="archive-era-bar" aria-label="資料紀元切換">
      <div className="archive-era-bar-head">
        <div className="archive-era-bar-title">
          <span className="eyebrow">Data Era</span>
          <strong>檢視紀元</strong>
        </div>
        {onOpenManager ? (
          <button
            type="button"
            className="ghost-button compact-button"
            onClick={onOpenManager}
          >
            管理封存與匯入
          </button>
        ) : (
          <a className="ghost-button compact-button button-link" href="#/records">
            封存設定
          </a>
        )}
      </div>

      <div className="archive-era-pills" role="tablist" aria-label="選擇資料紀元">
        {options.map((option) => {
          const active = option.id === selectedEra;
          return (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`archive-era-pill${active ? " is-active" : ""}${option.isHistorical ? " is-historical" : ""}`}
              onClick={() => onSelectEra(option.id)}
              title={option.description}
            >
              {option.id === "active" ? (
                <i className="archive-era-dot is-live" aria-hidden="true" />
              ) : option.id === "all" ? (
                <span className="archive-era-glyph is-all" aria-hidden="true">◈</span>
              ) : (
                <span className="archive-era-glyph is-archive" aria-hidden="true">◷</span>
              )}
              <span className="archive-era-pill-label">{option.shortLabel}</span>
              {typeof option.groupCount === "number" ? (
                <small className="archive-era-pill-count">{option.groupCount} 組</small>
              ) : null}
            </button>
          );
        })}
      </div>

      {loadingArchiveData ? (
        <p className="archive-era-loading" role="status">正在從私人雲端載入此歷史封存紀元的牌卡紀錄…</p>
      ) : null}

      {archiveError ? (
        <p className="status-message error" role="alert">{archiveError}</p>
      ) : null}

      {current?.isHistorical ? (
        <div className="archive-historical-banner" role="status">
          <div>
            <strong>歷史封存回顧模式：{current.label}</strong>
            <p>
              {current.description}
              {current.dateRange ? `（日期範圍：${current.dateRange}，共 ${current.groupCount ?? 0} 組 / ${current.recordCount ?? 0} 張牌）` : ""}
            </p>
          </div>
          <button
            type="button"
            className="secondary-button compact-button"
            onClick={() => onSelectEra("active")}
          >
            返回本期 Plan B
          </button>
        </div>
      ) : null}
    </section>
  );
}
