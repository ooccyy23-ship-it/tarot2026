import type { RefObject } from "react";
import { tarotCardNames } from "../../../data/tarotCardCatalog";
import {
  RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE,
  RNTC_RESEARCH_DIRECTIONS,
  type RntcResearchDirectionCode,
} from "../../answerCoverage/types/answerCoverage";
import type { TarotRecordSortDirection } from "../logic/tarotRecordNavigation";
import type {
  TarotArcanaType,
  TarotOrientation,
  TarotRecordFilters,
  TarotRecordImportSourceFilter,
  TarotRecordType,
  TarotSuit,
} from "../types/tarotRecord";

export type RecordsAcStatusFilter =
  | ""
  | "dual_complete"
  | "chatgpt_complete"
  | "chatgpt_pending"
  | "gemini_complete"
  | "gemini_pending"
  | "complete"
  | "partial"
  | "unassessed"
  | "na";

export interface RecordsRoleTagOption {
  tag: string;
  subtitle: string;
  count: number;
}

export interface RecordsActiveFilterChip {
  key: keyof TarotRecordFilters;
  label: string;
}

export interface RecordsFilterBarProps {
  searchInput: string;
  searchInputRef?: RefObject<HTMLInputElement>;
  onSearchInputChange: (value: string) => void;
  onSearchSubmit: () => void;
  primaryDirectionFilter: RntcResearchDirectionCode | "unassigned" | "";
  onPrimaryDirectionFilterChange: (value: RntcResearchDirectionCode | "unassigned" | "") => void;
  acStatusFilter: RecordsAcStatusFilter;
  onAcStatusFilterChange: (value: RecordsAcStatusFilter) => void;
  sortDirection: TarotRecordSortDirection;
  onSortDirectionChange: (value: TarotRecordSortDirection) => void;
  filtersOpen: boolean;
  onToggleFiltersOpen: () => void;
  onCloseFiltersOpen: () => void;
  advancedFilterCount: number;
  onlyTimeTarot: boolean;
  onOnlyTimeTarotChange: (value: boolean) => void;
  filters: TarotRecordFilters;
  onUpdateFilter: <Key extends keyof TarotRecordFilters>(key: Key, value: TarotRecordFilters[Key]) => void;
  groupOptions: [string, string][];
  selectedRoleTag: string;
  onSelectedRoleTagChange: (value: string) => void;
  availableRoleTags: RecordsRoleTagOption[];
  activeFilters: RecordsActiveFilterChip[];
  onClearFilters: () => void;
}

export function RecordsFilterBar({
  searchInput,
  searchInputRef,
  onSearchInputChange,
  onSearchSubmit,
  primaryDirectionFilter,
  onPrimaryDirectionFilterChange,
  acStatusFilter,
  onAcStatusFilterChange,
  sortDirection,
  onSortDirectionChange,
  filtersOpen,
  onToggleFiltersOpen,
  onCloseFiltersOpen,
  advancedFilterCount,
  onlyTimeTarot,
  onOnlyTimeTarotChange,
  filters,
  onUpdateFilter,
  groupOptions,
  selectedRoleTag,
  onSelectedRoleTagChange,
  availableRoleTags,
  activeFilters,
  onClearFilters,
}: RecordsFilterBarProps) {
  return (
    <div className="records-filter-toolbar records-filter-toolbar-v4">
      <div className="records-primary-bar">
        <label className="records-search-field">
          <span className="sr-only">搜尋紀錄</span>
          <span className="records-search-icon" aria-hidden="true">⌕</span>
          <input
            ref={searchInputRef}
            type="search"
            value={searchInput}
            placeholder="搜尋題組、題目、牌名或現實理論意義…"
            title="按 / 快速聚焦搜尋，按 Esc 收合篩選抽屜"
            onChange={(event) => onSearchInputChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") onSearchSubmit();
            }}
          />
        </label>
        <select
          className="records-inline-select"
          aria-label="十二大研究面向（主要面向）"
          value={primaryDirectionFilter}
          onChange={(event) =>
            onPrimaryDirectionFilterChange(event.target.value as RntcResearchDirectionCode | "unassigned" | "")
          }
        >
          <option value="">全部主要面向</option>
          {RNTC_RESEARCH_DIRECTIONS.map((dir) => (
            <option key={dir.code} value={dir.code}>
              {dir.code} {dir.label.replace(/^\d{2}\s+/, "")}
            </option>
          ))}
          <option value="unassigned">○ 未分類面向</option>
        </select>
        <select
          className="records-inline-select"
          aria-label="AC 評估狀態"
          value={acStatusFilter}
          onChange={(event) => onAcStatusFilterChange(event.target.value as RecordsAcStatusFilter)}
        >
          <option value="">全部 AC 狀態</option>
          <option value="dual_complete">✦ 共同評估完成（雙評）</option>
          <option value="chatgpt_complete">✓ ChatGPT AC 已完成</option>
          <option value="chatgpt_pending">○ ChatGPT AC 待評估</option>
          <option value="gemini_complete">✓ Gemini AC 已完成</option>
          <option value="gemini_pending">○ Gemini AC 待評估</option>
          <option value="complete">任一 AI 已完成</option>
          <option value="partial">任一 AI 進行中</option>
          <option value="unassessed">雙 AI 皆未評估</option>
          <option value="na">AC 不適用</option>
        </select>
        <select
          className="records-inline-select"
          aria-label="日期排序"
          value={sortDirection}
          onChange={(event) => onSortDirectionChange(event.target.value as TarotRecordSortDirection)}
        >
          <option value="desc">最新優先</option>
          <option value="asc">最舊優先</option>
        </select>
        <button
          className={`records-adv-toggle${filtersOpen ? " is-open" : ""}${advancedFilterCount > 0 ? " has-active" : ""}`}
          type="button"
          aria-expanded={filtersOpen}
          onClick={onToggleFiltersOpen}
        >
          <span>進階篩選</span>
          {advancedFilterCount > 0 ? <em className="records-adv-badge">{advancedFilterCount}</em> : null}
          <span className="records-adv-chevron" aria-hidden="true">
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

      {filtersOpen ? (
        <div className="records-advanced-drawer">
          <label>
            <span>資料類型</span>
            <select
              value={onlyTimeTarot ? "time_tarot" : filters.recordType}
              onChange={(event) => {
                const val = event.target.value;
                if (val === "time_tarot") {
                  onOnlyTimeTarotChange(true);
                  onUpdateFilter("recordType", "");
                } else {
                  onOnlyTimeTarotChange(false);
                  onUpdateFilter("recordType", val as TarotRecordType | "");
                }
              }}
            >
              <option value="">全部類型</option>
              <option value="questioned">題組觀測</option>
              <option value="open_observation">無題觀測</option>
              <option value="time_tarot">◷ 時間塔羅（T 模型）</option>
            </select>
          </label>
          <label>
            <span>資料來源</span>
            <select
              value={filters.importSource ?? ""}
              onChange={(event) => onUpdateFilter("importSource", event.target.value as TarotRecordImportSourceFilter)}
            >
              <option value="">全部來源</option>
              <option value="draw_result">系統抽牌</option>
              <option value="manual_text">手動匯入</option>
              <option value="unknown">未標記來源</option>
            </select>
          </label>
          <label>
            <span>開始日期</span>
            <input type="date" value={filters.dateFrom} onChange={(event) => onUpdateFilter("dateFrom", event.target.value)} />
          </label>
          <label>
            <span>結束日期</span>
            <input type="date" value={filters.dateTo} onChange={(event) => onUpdateFilter("dateTo", event.target.value)} />
          </label>
          <label>
            <span>題組</span>
            <select value={filters.groupId} onChange={(event) => onUpdateFilter("groupId", event.target.value)}>
              <option value="">全部題組</option>
              {groupOptions.map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>牌卡</span>
            <select value={filters.cardName} onChange={(event) => onUpdateFilter("cardName", event.target.value)}>
              <option value="">全部牌卡</option>
              {tarotCardNames.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            <span>正逆位</span>
            <select
              value={filters.orientation}
              onChange={(event) => onUpdateFilter("orientation", event.target.value as TarotOrientation | "")}
            >
              <option value="">全部方向</option>
              <option value="upright">正位</option>
              <option value="reversed">逆位</option>
            </select>
          </label>
          <label>
            <span>牌類</span>
            <select
              value={filters.arcanaType}
              onChange={(event) => onUpdateFilter("arcanaType", event.target.value as TarotArcanaType | "")}
            >
              <option value="">全部牌類</option>
              <option value="major">大阿爾克那</option>
              <option value="minor">小阿爾克那</option>
            </select>
          </label>
          <label>
            <span>牌組</span>
            <select value={filters.suit} onChange={(event) => onUpdateFilter("suit", event.target.value as TarotSuit | "")}>
              <option value="">全部牌組</option>
              <option value="cups">聖杯</option>
              <option value="swords">寶劍</option>
              <option value="wands">權杖</option>
              <option value="pentacles">星幣</option>
            </select>
          </label>
          <label>
            <span>角色標籤</span>
            <select value={selectedRoleTag} onChange={(event) => onSelectedRoleTagChange(event.target.value)}>
              <option value="">全部角色</option>
              {availableRoleTags.map((item) => (
                <option key={item.tag} value={item.tag}>
                  {item.subtitle ? `${item.tag} ${item.subtitle}` : item.tag} ({item.count})
                </option>
              ))}
            </select>
          </label>

          <div className="records-advanced-drawer-foot">
            <button className="ghost-button compact-button" type="button" onClick={onCloseFiltersOpen}>
              收合進階篩選
            </button>
            <button className="secondary-button compact-button" type="button" onClick={onClearFilters}>
              清除全部篩選
            </button>
          </div>
        </div>
      ) : null}

      {activeFilters.length || selectedRoleTag || primaryDirectionFilter || onlyTimeTarot ? (
        <div className="records-active-filters" aria-label="目前篩選條件">
          <strong>目前篩選</strong>
          {onlyTimeTarot ? (
            <button type="button" onClick={() => onOnlyTimeTarotChange(false)} aria-label="移除時間塔羅篩選">
              類型：時間塔羅（T 模型）<span aria-hidden="true">×</span>
            </button>
          ) : null}
          {primaryDirectionFilter ? (
            <button type="button" onClick={() => onPrimaryDirectionFilterChange("")} aria-label="移除主要面向篩選">
              主要面向：
              {primaryDirectionFilter === "unassigned"
                ? "未分類"
                : `${primaryDirectionFilter} ${(RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[primaryDirectionFilter] ?? "").replace(/^\d{2}\s+/, "")}`}
              <span aria-hidden="true">×</span>
            </button>
          ) : null}
          {selectedRoleTag ? (
            <button type="button" onClick={() => onSelectedRoleTagChange("")} aria-label={`移除角色標籤 ${selectedRoleTag} 篩選`}>
              角色：{selectedRoleTag}
              <span aria-hidden="true">×</span>
            </button>
          ) : null}
          {activeFilters.map((item) => (
            <button
              type="button"
              key={item.key}
              onClick={() => onUpdateFilter(item.key, "" as never)}
              aria-label={`移除${item.label}篩選`}
            >
              {item.label}
              <span aria-hidden="true">×</span>
            </button>
          ))}
          <button type="button" className="records-active-clear-all" onClick={onClearFilters}>
            清除全部
          </button>
        </div>
      ) : null}
    </div>
  );
}
