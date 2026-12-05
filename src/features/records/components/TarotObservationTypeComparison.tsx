import { useMemo, useState } from "react";
import { buildRecordsHash } from "../logic/tarotRecordNavigation";
import { calculateTarotRecordStatistics } from "../logic/tarotRecordStatistics";
import type { ParsedTarotRecord, TarotSuit } from "../types/tarotRecord";

type FocusTab = "diff" | "shared" | "questioned_only";

type MinorSuitKey = Exclude<TarotSuit, "major">;

const MINOR_SUIT_META: Array<{ key: MinorSuitKey; label: string }> = [
  { key: "wands", label: "權杖" },
  { key: "cups", label: "聖杯" },
  { key: "swords", label: "寶劍" },
  { key: "pentacles", label: "星幣" },
];

const SMALL_OPEN_SAMPLE_THRESHOLD = 30;
const FOCUS_CARD_LIMIT = 6;

function formatRate(part: number, total: number, digits = 2): string {
  return total === 0 ? `0.${"0".repeat(digits)}%` : `${((part / total) * 100).toFixed(digits)}%`;
}

function computeMinorSuitShares(records: ParsedTarotRecord[]): Record<MinorSuitKey, number> {
  const counts: Record<MinorSuitKey, number> = { wands: 0, cups: 0, swords: 0, pentacles: 0 };
  let minorTotal = 0;
  for (const record of records) {
    if (record.arcanaType === "minor" && record.suit !== "major") {
      counts[record.suit] += 1;
      minorTotal += 1;
    }
  }
  return {
    wands: minorTotal === 0 ? 0 : (counts.wands / minorTotal) * 100,
    cups: minorTotal === 0 ? 0 : (counts.cups / minorTotal) * 100,
    swords: minorTotal === 0 ? 0 : (counts.swords / minorTotal) * 100,
    pentacles: minorTotal === 0 ? 0 : (counts.pentacles / minorTotal) * 100,
  };
}

export function TarotObservationTypeComparison({ records }: { records: ParsedTarotRecord[] }) {
  const [focusTab, setFocusTab] = useState<FocusTab>("diff");
  const [showFullTable, setShowFullTable] = useState(false);

  const comparison = useMemo(() => {
    const questioned = records.filter((record) => (record.recordType ?? "questioned") === "questioned");
    const open = records.filter((record) => record.recordType === "open_observation");
    const questionedGroups = new Set(questioned.map((record) => record.groupId)).size;
    const openGroups = new Set(open.map((record) => record.groupId)).size;
    const questionedStats = calculateTarotRecordStatistics(questioned);
    const openStats = calculateTarotRecordStatistics(open);
    const questionedSuits = computeMinorSuitShares(questioned);
    const openSuits = computeMinorSuitShares(open);

    const rows = questionedStats.frequencies
      .map((row, index) => {
        const openRow = openStats.frequencies[index];
        const qRate = questioned.length === 0 ? 0 : (row.totalCount / questioned.length) * 100;
        const oRate = open.length === 0 ? 0 : (openRow.totalCount / open.length) * 100;
        const diffPp = qRate - oRate;
        return {
          cardName: row.cardName,
          questioned: row,
          open: openRow,
          qRate,
          oRate,
          diffPp,
          absDiffPp: Math.abs(diffPp),
        };
      })
      .filter((item) => item.questioned.totalCount > 0 || item.open.totalCount > 0);

    const maxRate = Math.max(1, ...rows.flatMap((item) => [item.qRate, item.oRate]));

    return {
      questioned,
      open,
      questionedGroups,
      openGroups,
      questionedStats,
      openStats,
      questionedSuits,
      openSuits,
      rows,
      maxRate,
    };
  }, [records]);

  const focusedRows = useMemo(() => {
    const base = [...comparison.rows];
    if (focusTab === "shared") {
      return base
        .filter((item) => item.questioned.totalCount > 0 && item.open.totalCount > 0)
        .sort((a, b) => (b.qRate + b.oRate) - (a.qRate + a.oRate) || b.questioned.totalCount - a.questioned.totalCount)
        .slice(0, FOCUS_CARD_LIMIT);
    }
    if (focusTab === "questioned_only") {
      return base
        .filter((item) => item.diffPp > 0)
        .sort((a, b) => b.diffPp - a.diffPp || b.questioned.totalCount - a.questioned.totalCount)
        .slice(0, FOCUS_CARD_LIMIT);
    }
    return base
      .sort((a, b) => b.absDiffPp - a.absDiffPp || (b.questioned.totalCount + b.open.totalCount) - (a.questioned.totalCount + a.open.totalCount))
      .slice(0, FOCUS_CARD_LIMIT);
  }, [comparison.rows, focusTab]);

  const hasBothSides = comparison.questioned.length > 0 && comparison.open.length > 0;
  const isOpenSampleSmall = comparison.open.length > 0 && comparison.open.length < SMALL_OPEN_SAMPLE_THRESHOLD;
  const uprightDiffPp = comparison.questionedStats.uprightPercentage - comparison.openStats.uprightPercentage;
  const majorDiffPp = comparison.questionedStats.majorPercentage - comparison.openStats.majorPercentage;
  const oneCardOpenShare = comparison.open.length > 0 ? (1 / comparison.open.length) * 100 : 0;

  return (
    <section className="panel observation-type-comparison" aria-labelledby="observation-type-comparison-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Source Comparison</p>
          <h2 id="observation-type-comparison-title">觀測類型比較（帶問題 vs 無題對照）</h2>
          <p>將「無題觀測（自由五抽）」作為對照組，檢查帶問題抽牌時是否改變正逆位傾向、花色結構或單牌出現率。</p>
        </div>
      </div>

      {comparison.rows.length === 0 ? (
        <p className="records-placeholder">尚無可比較的正式紀錄。</p>
      ) : (
        <div className="obs-cmp-stack">
          {comparison.open.length === 0 ? (
            <div className="obs-cmp-notice is-muted" role="status">
              目前所選範圍尚無「無題觀測」紀錄，無法建立無題對照組；可切至多紀元合併或累計無題觀測後檢視。
            </div>
          ) : isOpenSampleSmall ? (
            <div className="obs-cmp-notice is-warning" role="status">
              目前無題觀測樣本偏少（僅 {comparison.openGroups} 組／{comparison.open.length} 張），單牌出現 1 次即占 {oneCardOpenShare.toFixed(1)}%，波動較大；建議優先比較下方「整體結構對照」，或切換多紀元合併檢視。
            </div>
          ) : (
            <div className="obs-cmp-notice is-ok" role="status">
              樣本充足（題組 {comparison.questioned.length} 張 vs 無題 {comparison.open.length} 張）：兩者正位率相差 {Math.abs(uprightDiffPp).toFixed(1)}pp、大阿爾克那占比相差 {Math.abs(majorDiffPp).toFixed(1)}pp。
            </div>
          )}

          {/* Layer 1: Structural Side-by-Side Comparison */}
          <div className="obs-cmp-block">
            <div className="obs-cmp-block-head">
              <h3>一、整體結構對照</h3>
              <small>理論基準：正位 50.0% · 大阿爾克那 28.2% · 小牌四花色各 25.0%</small>
            </div>
            <div className="obs-cmp-struct-grid">
              {[
                {
                  key: "questioned" as const,
                  title: "題組觀測（帶問題）",
                  groups: comparison.questionedGroups,
                  total: comparison.questioned.length,
                  stats: comparison.questionedStats,
                  suits: comparison.questionedSuits,
                  toneClass: "is-questioned",
                },
                {
                  key: "open" as const,
                  title: "無題觀測（自由對照組）",
                  groups: comparison.openGroups,
                  total: comparison.open.length,
                  stats: comparison.openStats,
                  suits: comparison.openSuits,
                  toneClass: "is-open",
                },
              ].map((side, index) => (
                <article key={side.key} className={`obs-cmp-struct-card ${side.toneClass}`}>
                  <header className="obs-cmp-struct-head">
                    <strong>
                      <i className="obs-cmp-dot" aria-hidden="true" />
                      {side.title}
                    </strong>
                    <span>{side.groups} 組 · {side.total} 張</span>
                  </header>

                  <div className="obs-cmp-metric-group">
                    <div className="obs-cmp-metric-row">
                      <span>正位 ／ 逆位</span>
                      <strong>
                        {side.total === 0 ? "—" : `${side.stats.uprightPercentage.toFixed(1)}% ／ ${side.stats.reversedPercentage.toFixed(1)}%`}
                        {index === 1 && hasBothSides ? (
                          <em className="obs-cmp-delta">（差 {uprightDiffPp >= 0 ? "+" : ""}{uprightDiffPp.toFixed(1)}pp）</em>
                        ) : null}
                      </strong>
                    </div>
                    <div className="obs-cmp-bar-track">
                      <i className="obs-cmp-bar-fill" style={{ width: `${side.total === 0 ? 0 : side.stats.uprightPercentage}%` }} />
                    </div>
                  </div>

                  <div className="obs-cmp-metric-group">
                    <div className="obs-cmp-metric-row">
                      <span>大阿爾克那占比</span>
                      <strong>
                        {side.total === 0 ? "—" : `${side.stats.majorPercentage.toFixed(1)}%`}
                        {index === 1 && hasBothSides ? (
                          <em className="obs-cmp-delta">（差 {majorDiffPp >= 0 ? "+" : ""}{majorDiffPp.toFixed(1)}pp）</em>
                        ) : null}
                      </strong>
                    </div>
                    <div className="obs-cmp-bar-track">
                      <i className="obs-cmp-bar-fill is-soft" style={{ width: `${side.total === 0 ? 0 : Math.min(100, side.stats.majorPercentage * 2)}%` }} />
                    </div>
                  </div>

                  <div className="obs-cmp-suit-strip">
                    {MINOR_SUIT_META.map((suit) => (
                      <span key={suit.key}>
                        {suit.label} <b>{side.total === 0 ? "—" : `${side.suits[suit.key].toFixed(1)}%`}</b>
                      </span>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </div>

          {/* Layer 2: Focused Top 6 Differences */}
          <div className="obs-cmp-block">
            <div className="obs-cmp-block-head obs-cmp-focus-head">
              <div>
                <h3>二、單牌差異焦點（精簡 Top {FOCUS_CARD_LIMIT}）</h3>
                <small>以兩邊各自總張數為分母對照出現率（%），快速分辨兩邊皆高或單邊偏高。</small>
              </div>
              <div className="obs-cmp-tabs" role="tablist" aria-label="切換單牌差異視角">
                {[
                  { id: "diff" as const, label: "差異最大" },
                  { id: "shared" as const, label: "兩邊皆出現" },
                  { id: "questioned_only" as const, label: "題組獨高" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={focusTab === tab.id}
                    className={`obs-cmp-tab-btn${focusTab === tab.id ? " is-active" : ""}`}
                    onClick={() => setFocusTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="obs-cmp-legend" aria-label="對照圖例">
              <span><i className="obs-cmp-swatch is-questioned" aria-hidden="true" />題組觀測出現率</span>
              <span><i className="obs-cmp-swatch is-open" aria-hidden="true" />無題觀測出現率</span>
            </div>

            {focusedRows.length === 0 ? (
              <p className="obs-cmp-empty-sub">目前篩選條件下沒有符合此視角的牌卡。</p>
            ) : (
              <div className="obs-cmp-focus-grid">
                {focusedRows.map((item) => (
                  <article key={item.cardName} className="obs-cmp-focus-card">
                    <div className="obs-cmp-focus-card-head">
                      <a href={buildRecordsHash({ cardName: item.cardName })} className="obs-cmp-card-link">
                        {item.cardName}
                      </a>
                      <span className={`obs-cmp-diff-pill ${item.diffPp >= 0 ? "is-questioned" : "is-open"}`}>
                        {item.diffPp >= 0 ? `題組 +${item.diffPp.toFixed(1)}pp` : `無題 +${Math.abs(item.diffPp).toFixed(1)}pp`}
                      </span>
                    </div>
                    <div className="obs-cmp-dual-bars">
                      <div className="obs-cmp-dual-row">
                        <span className="obs-cmp-dual-label">題組</span>
                        <div className="obs-cmp-bar-track">
                          <i className="obs-cmp-bar-fill is-questioned" style={{ width: `${(item.qRate / comparison.maxRate) * 100}%` }} />
                        </div>
                        <span className="obs-cmp-dual-val">{item.questioned.totalCount} 次 ({item.qRate.toFixed(1)}%)</span>
                      </div>
                      <div className="obs-cmp-dual-row">
                        <span className="obs-cmp-dual-label">無題</span>
                        <div className="obs-cmp-bar-track">
                          <i className="obs-cmp-bar-fill is-open" style={{ width: `${(item.oRate / comparison.maxRate) * 100}%` }} />
                        </div>
                        <span className="obs-cmp-dual-val">{item.open.totalCount} 次 ({item.oRate.toFixed(1)}%)</span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          {/* Layer 3: Collapsible Full Detail Table */}
          <div className="obs-cmp-detail-footer">
            <div className="obs-cmp-detail-bar">
              <span>需要查詢單張牌的完整正逆位明細時，再展開全部資料表。</span>
              <button
                type="button"
                className="obs-cmp-detail-toggle"
                aria-expanded={showFullTable}
                onClick={() => setShowFullTable((value) => !value)}
              >
                {showFullTable ? "收合完整明細表 ▴" : `展開完整明細表（${comparison.rows.length} 張）▾`}
              </button>
            </div>

            {showFullTable ? (
              <div className="records-frequency-table-wrap obs-cmp-table-wrap">
                <table className="records-frequency-table observation-type-comparison-table">
                  <thead>
                    <tr>
                      <th>牌卡</th>
                      <th>題組觀測</th>
                      <th>出現率</th>
                      <th>正／逆位率</th>
                      <th>無題觀測</th>
                      <th>出現率</th>
                      <th>正／逆位率</th>
                      <th>出現率差</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.rows.map(({ cardName, questioned, open, diffPp }) => (
                      <tr key={cardName}>
                        <td><strong>{cardName}</strong></td>
                        <td>{questioned.totalCount} / {comparison.questioned.length}</td>
                        <td>{formatRate(questioned.totalCount, comparison.questioned.length)}</td>
                        <td>{formatRate(questioned.uprightCount, questioned.totalCount)} / {formatRate(questioned.reversedCount, questioned.totalCount)}</td>
                        <td>{open.totalCount} / {comparison.open.length}</td>
                        <td>{formatRate(open.totalCount, comparison.open.length)}</td>
                        <td>{formatRate(open.uprightCount, open.totalCount)} / {formatRate(open.reversedCount, open.totalCount)}</td>
                        <td>{diffPp >= 0 ? "+" : ""}{diffPp.toFixed(2)}pp</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
