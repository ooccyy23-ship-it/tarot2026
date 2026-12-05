import { useMemo, useState } from "react";
import {
  calculateActiveDaysTarotTrend,
  calculateTarotRecordTrend,
  type TarotTrendSeries,
} from "../logic/tarotRecordTrend";
import type { ParsedTarotRecord } from "../types/tarotRecord";

type TrendViewMode = "heatmap" | "line";
type TrendRangeOption = "fit" | 14 | 30 | 60 | 90;

const seriesColors = ["#a78bfa", "#34d399", "#f87171", "#f59e0b", "#60a5fa"];
const fixedRangeOptions: Array<14 | 30 | 60 | 90> = [14, 30, 60, 90];
const WIDTH_PER_DAY = 26;
const MIN_WIDTH = 680;
const HEIGHT = 300;
const LEFT = 44;
const RIGHT = 24;
const TOP = 22;
const BOTTOM = 44;

function displayDate(value: string): string {
  return value ? value.slice(5).replace("-", "/") : "";
}

function polylinePoints(series: TarotTrendSeries, width: number, maxCount: number): string {
  const chartWidth = width - LEFT - RIGHT;
  const chartHeight = HEIGHT - TOP - BOTTOM;
  return series.points.map((point, index) => {
    const x = series.points.length === 1 ? LEFT + chartWidth / 2 : LEFT + (chartWidth * index) / (series.points.length - 1);
    const y = TOP + chartHeight - (point.count / Math.max(maxCount, 1)) * chartHeight;
    return `${x},${y}`;
  }).join(" ");
}

function xTickIndexes(length: number): number[] {
  if (length <= 10) return Array.from({ length }, (_, index) => index);
  const indexes = Array.from({ length: 7 }, (_, index) => Math.round((index * (length - 1)) / 6));
  return [...new Set(indexes)];
}

export function TarotTimeTrendSection({ records }: { records: ParsedTarotRecord[] }) {
  const [viewMode, setViewMode] = useState<TrendViewMode>("heatmap");
  const [range, setRange] = useState<TrendRangeOption>("fit");
  const [spotlightCard, setSpotlightCard] = useState<string | null>(null);

  const trend = useMemo(() => (
    range === "fit"
      ? calculateActiveDaysTarotTrend(records, 5, 14)
      : calculateTarotRecordTrend(records, range, 5)
  ), [range, records]);

  const activeSpotlight = useMemo(() => (
    spotlightCard && trend.series.some((series) => series.cardName === spotlightCard)
      ? spotlightCard
      : null
  ), [spotlightCard, trend.series]);

  const width = Math.max(MIN_WIDTH, trend.days * WIDTH_PER_DAY);
  const chartWidth = width - LEFT - RIGHT;
  const chartHeight = HEIGHT - TOP - BOTTOM;
  const firstSeries = trend.series[0];
  const dates = firstSeries?.points.map((point) => point.date) ?? [];
  const tickIndexes = xTickIndexes(dates.length);
  const ySteps = Math.min(Math.max(trend.maxDailyCount, 1), 4);
  const yTicks = Array.from({ length: ySteps + 1 }, (_, index) => Math.round((index * Math.max(trend.maxDailyCount, 1)) / ySteps));

  const toggleSpotlight = (cardName: string) => {
    setSpotlightCard((current) => (current === cardName ? null : cardName));
  };

  return (
    <section className="panel records-time-trend-panel" aria-labelledby="records-time-trend-title">
      <div className="section-heading records-time-trend-heading">
        <div>
          <p className="eyebrow">Time Trend</p>
          <h2 id="records-time-trend-title">牌卡時間趨勢（Top 5 每日分布）</h2>
          <p>預設自動貼合有資料的觀測日避免大段空白；支援「每日熱力矩陣」與「互動聚焦折線」雙視角，點選圖例即可單獨高亮單張牌。</p>
        </div>

        <div className="trend-controls-row">
          <div className="obs-cmp-tabs" role="tablist" aria-label="切換時間趨勢檢視模式">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "heatmap"}
              className={`obs-cmp-tab-btn${viewMode === "heatmap" ? " is-active" : ""}`}
              onClick={() => setViewMode("heatmap")}
            >
              每日熱力矩陣
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "line"}
              className={`obs-cmp-tab-btn${viewMode === "line" ? " is-active" : ""}`}
              onClick={() => setViewMode("line")}
            >
              互動聚焦折線
            </button>
          </div>

          <label className="records-time-trend-range">
            <span className="sr-only">觀察期間</span>
            <select
              aria-label="觀察期間"
              value={String(range)}
              onChange={(event) => {
                const raw = event.target.value;
                setRange(raw === "fit" ? "fit" : (Number(raw) as 14 | 30 | 60 | 90));
              }}
            >
              <option value="fit">自動貼合有資料日</option>
              {fixedRangeOptions.map((value) => (
                <option value={value} key={value}>近 {value} 天</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {trend.series.length === 0 ? (
        <div className="records-placeholder">
          <strong>尚無可繪製的時間趨勢</strong>
          <p>儲存含有有效觀測日期的抽牌紀錄後，將在這裡顯示近期牌卡變化。</p>
        </div>
      ) : (
        <>
          <div className="records-time-trend-meta">
            <span>
              <strong>{trend.dateFrom.replace(/-/g, "/")}</strong> 至 <strong>{trend.dateTo.replace(/-/g, "/")}</strong>
              {range === "fit" ? `（最近 ${trend.days} 個有紀錄日）` : `（近 ${trend.days} 天連續日曆）`}
            </span>
            <span>{trend.totalGroups} 組紀錄 · {trend.totalRecords} 張牌</span>
          </div>

          <div className="trend-legend-bar" aria-label="點擊單張牌以聚焦檢視">
            {trend.series.map((series, index) => {
              const isSelected = activeSpotlight === series.cardName;
              const isDimmed = activeSpotlight !== null && !isSelected;
              return (
                <button
                  key={series.cardName}
                  type="button"
                  className={`trend-legend-pill${isSelected ? " is-selected" : ""}${isDimmed ? " is-dimmed" : ""}`}
                  aria-pressed={isSelected}
                  onClick={() => toggleSpotlight(series.cardName)}
                >
                  <i style={{ background: seriesColors[index] }} aria-hidden="true" />
                  <span>{series.cardName}</span>
                  <small>{series.totalCount} 次</small>
                </button>
              );
            })}
            {activeSpotlight ? (
              <button
                type="button"
                className="trend-legend-reset"
                onClick={() => setSpotlightCard(null)}
              >
                顯示全部
              </button>
            ) : null}
          </div>

          {viewMode === "heatmap" ? (
            <div className="trend-heatmap-scroll">
              <table className="trend-heatmap-table" aria-label="Top 5 牌卡每日出現次數矩陣">
                <thead>
                  <tr>
                    <th className="trend-heatmap-sticky-col">Top 5 牌卡</th>
                    {dates.map((date) => (
                      <th key={date} className="trend-heatmap-date-col">{displayDate(date)}</th>
                    ))}
                    <th className="trend-heatmap-total-col">合計</th>
                  </tr>
                </thead>
                <tbody>
                  {trend.series.map((series, seriesIndex) => {
                    const color = seriesColors[seriesIndex];
                    const isDimmed = activeSpotlight !== null && activeSpotlight !== series.cardName;
                    return (
                      <tr key={series.cardName} className={isDimmed ? "is-dimmed" : ""}>
                        <th className="trend-heatmap-sticky-col">
                          <button
                            type="button"
                            className="trend-heatmap-card-btn"
                            onClick={() => toggleSpotlight(series.cardName)}
                          >
                            <i style={{ background: color }} aria-hidden="true" />
                            <span>{series.cardName}</span>
                          </button>
                        </th>
                        {series.points.map((point) => {
                          if (point.count === 0) {
                            return (
                              <td key={point.date} className="trend-heatmap-cell-wrap">
                                <span
                                  className="trend-heatmap-cell is-zero"
                                  title={`${series.cardName} · ${point.date.replace(/-/g, "/")} · 0 次`}
                                >
                                  ·
                                </span>
                              </td>
                            );
                          }
                          const intensity = Math.round(22 + (point.count / Math.max(trend.maxDailyCount, 1)) * 54);
                          return (
                            <td key={point.date} className="trend-heatmap-cell-wrap">
                              <span
                                className="trend-heatmap-cell is-active"
                                style={{
                                  backgroundColor: `color-mix(in srgb, ${color} ${intensity}%, transparent)`,
                                  borderColor: `color-mix(in srgb, ${color} 68%, transparent)`,
                                }}
                                title={`${series.cardName} · ${point.date.replace(/-/g, "/")} · ${point.count} 次`}
                              >
                                {point.count}
                              </span>
                            </td>
                          );
                        })}
                        <td className="trend-heatmap-total-col">
                          <strong>{series.totalCount}</strong>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="records-time-trend-scroll">
              <svg
                className="records-time-trend-chart"
                viewBox={`0 0 ${width} ${HEIGHT}`}
                style={{ minWidth: width }}
                role="img"
                aria-labelledby="records-time-trend-svg-title records-time-trend-svg-description"
              >
                <title id="records-time-trend-svg-title">Top 5 牌卡時間趨勢折線圖</title>
                <desc id="records-time-trend-svg-description">橫軸為日期，縱軸為各牌卡每日出現次數。</desc>
                {yTicks.map((tick) => {
                  const y = TOP + chartHeight - (tick / Math.max(trend.maxDailyCount, 1)) * chartHeight;
                  return (
                    <g key={tick}>
                      <line className="records-time-trend-grid-line" x1={LEFT} y1={y} x2={width - RIGHT} y2={y} />
                      <text className="records-time-trend-axis-label" x={LEFT - 10} y={y + 4} textAnchor="end">{tick}</text>
                    </g>
                  );
                })}
                {tickIndexes.map((index) => {
                  const point = firstSeries.points[index];
                  const x = firstSeries.points.length === 1 ? LEFT + chartWidth / 2 : LEFT + (chartWidth * index) / (firstSeries.points.length - 1);
                  return (
                    <text className="records-time-trend-axis-label" x={x} y={HEIGHT - 16} textAnchor="middle" key={point.date}>
                      {displayDate(point.date)}
                    </text>
                  );
                })}
                {trend.series.map((series, seriesIndex) => {
                  const isSelected = activeSpotlight === series.cardName;
                  const isDimmed = activeSpotlight !== null && !isSelected;
                  return (
                    <g key={series.cardName} style={{ opacity: isDimmed ? 0.14 : 1, transition: "opacity 0.16s ease" }}>
                      <polyline
                        className="records-time-trend-line"
                        points={polylinePoints(series, width, trend.maxDailyCount)}
                        style={{ stroke: seriesColors[seriesIndex], strokeWidth: isSelected ? 3.2 : 2.2 }}
                      />
                      {series.points.map((point, pointIndex) => {
                        if (point.count === 0) return null;
                        const x = series.points.length === 1 ? LEFT + chartWidth / 2 : LEFT + (chartWidth * pointIndex) / (series.points.length - 1);
                        const y = TOP + chartHeight - (point.count / Math.max(trend.maxDailyCount, 1)) * chartHeight;
                        return (
                          <circle
                            className="records-time-trend-point"
                            cx={x}
                            cy={y}
                            r={isSelected ? 5.2 : 4}
                            fill={seriesColors[seriesIndex]}
                            key={point.date}
                          >
                            <title>{series.cardName} · {point.date.replace(/-/g, "/")} · {point.count} 次</title>
                          </circle>
                        );
                      })}
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          <p className="records-time-trend-footnote">
            {viewMode === "heatmap"
              ? "操作提示：色塊越深代表當日出現次數越多，點擊上方牌卡膠囊可單獨聚焦該列；Top 5 依目前選取區間的總出現次數決定。"
              : "操作提示：點擊上方牌卡膠囊可淡化其餘四條線、單獨高亮該張牌；Top 5 依目前選取區間的總出現次數決定。"}
          </p>
        </>
      )}
    </section>
  );
}
