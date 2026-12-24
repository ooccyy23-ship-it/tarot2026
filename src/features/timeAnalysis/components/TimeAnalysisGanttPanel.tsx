import { useMemo, useState } from "react";
import { getTaipeiDateKey } from "../../records/logic/tarotRecordDailyStatistics";
import { calculateWindowProgress } from "../logic/timeAnalysisCalculations";
import {
  classifyRecordStatus,
  classifyTimeEra,
  eraLabelZh,
  formatTimeShortDate,
} from "../logic/timeAnalysisViewHelpers";
import type { TimeAnalysisRecord } from "../types/timeAnalysis";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseUtcDayMs(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

interface HoveredGanttInfo {
  title: string;
  order: number;
  dateSpan: string;
  card: string;
  statusLabel: string;
  outcomeCode: string;
}

export interface TimeAnalysisGanttPanelProps {
  records: TimeAnalysisRecord[];
  onOpenRecord: (groupId: string) => void;
}

export function TimeAnalysisGanttPanel({ records, onOpenRecord }: TimeAnalysisGanttPanelProps) {
  const [hoveredGanttInfo, setHoveredGanttInfo] = useState<HoveredGanttInfo | null>(null);

  const ganttTimeline = useMemo(() => {
    const todayKey = getTaipeiDateKey(new Date());
    const datedRecords = records.filter((r) => r.windows.some((w) => w.startDate && w.endDate));
    if (datedRecords.length === 0) return null;

    let minMs = parseUtcDayMs(todayKey);
    let maxMs = parseUtcDayMs(todayKey);
    for (const rec of datedRecords) {
      for (const w of rec.windows) {
        if (w.startDate) minMs = Math.min(minMs, parseUtcDayMs(w.startDate));
        if (w.endDate) maxMs = Math.max(maxMs, parseUtcDayMs(w.endDate));
      }
    }
    minMs -= 3 * MS_PER_DAY;
    maxMs += 3 * MS_PER_DAY;
    const totalMs = Math.max(7 * MS_PER_DAY, maxMs - minMs);

    const toPct = (dateKey: string) =>
      Math.max(0, Math.min(100, ((parseUtcDayMs(dateKey) - minMs) / totalMs) * 100));

    const ticks: Array<{ label: string; pct: number }> = [];
    for (let i = 0; i <= 4; i += 1) {
      const ms = minMs + (totalMs * i) / 4;
      const d = new Date(ms);
      const label = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}`;
      ticks.push({ label, pct: (i / 4) * 100 });
    }

    const monthLines: Array<{ label: string; pct: number }> = [];
    const startDateObj = new Date(minMs);
    let curYear = startDateObj.getUTCFullYear();
    let curMonth = startDateObj.getUTCMonth() + 1;
    if (curMonth > 11) {
      curYear += 1;
      curMonth = 0;
    }
    let guard = 0;
    while (guard < 36) {
      guard += 1;
      const boundaryMs = Date.UTC(curYear, curMonth, 1);
      if (boundaryMs >= maxMs) break;
      const pct = ((boundaryMs - minMs) / totalMs) * 100;
      if (pct > 3 && pct < 97) {
        const label = curMonth === 0 ? `${curYear}/1月` : `${curMonth + 1}月`;
        monthLines.push({ label, pct });
      }
      curMonth += 1;
      if (curMonth > 11) {
        curYear += 1;
        curMonth = 0;
      }
    }

    return {
      datedRecords,
      todayKey,
      todayPct: toPct(todayKey),
      ticks,
      monthLines,
      toPct,
    };
  }, [records]);

  return (
    <section className="panel time-gantt-panel" aria-label="跨題組甘特時間軸檢視">
      {!ganttTimeline ? (
        <p className="muted-copy">目前篩選結果皆為無日曆窗口之條件型觀測，請切換回「▤ 條列檢視」檢視。</p>
      ) : (
        <>
          <div className="time-gantt-legend-row">
            <span className="time-gantt-hint">
              {hoveredGanttInfo ? (
                <span className="time-gantt-hover-preview">
                  <strong>W{hoveredGanttInfo.order}</strong>
                  <span>{hoveredGanttInfo.dateSpan}</span>
                  <b>{hoveredGanttInfo.card}</b>
                  <span>{hoveredGanttInfo.outcomeCode ? `結果 ${hoveredGanttInfo.outcomeCode}` : hoveredGanttInfo.statusLabel}</span>
                  <em>· {hoveredGanttInfo.title}</em>
                </span>
              ) : (
                "將滑鼠移至時間條可預覽牌面，點擊任一列即可切換並展開該題組填寫結果"
              )}
            </span>
            <div className="time-gantt-legend">
              <span><i className="is-due" />待檢核</span>
              <span><i className="is-active" />進行中</span>
              <span><i className="is-closed" />已結案</span>
              <span><i className="is-upcoming" />未開始</span>
              <span><i className="is-today" />今日（{formatTimeShortDate(ganttTimeline.todayKey)}）</span>
            </div>
          </div>

          <p className="time-gantt-mobile-swipe-hint">← 左右滑動時間軸，點擊任一列即可展開填寫 →</p>
          <div className="time-gantt-scroll">
            <div className="time-gantt-header">
              <div className="time-gantt-col-title">題組（按待檢核 → 進行中 → 已結案）</div>
              <div className="time-gantt-axis">
                {ganttTimeline.ticks.map((tick, idx) => (
                  <span
                    key={idx}
                    style={{ left: `${tick.pct}%` }}
                    className={idx === 0 ? "is-first" : idx === ganttTimeline.ticks.length - 1 ? "is-last" : ""}
                  >
                    {tick.label}
                  </span>
                ))}
                {ganttTimeline.monthLines.map((m, idx) => (
                  <span
                    key={`m-${idx}`}
                    style={{ left: `${m.pct}%` }}
                    className="time-gantt-month-tag"
                  >
                    {m.label}
                  </span>
                ))}
              </div>
            </div>

            {ganttTimeline.datedRecords.map((record) => {
              const era = classifyTimeEra(record.observationDate);
              const st = classifyRecordStatus(record);
              return (
                <div
                  key={`gantt-${record.groupId}`}
                  className="time-gantt-row"
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenRecord(record.groupId)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onOpenRecord(record.groupId);
                    }
                  }}
                >
                  <div className="time-gantt-row-label">
                    <div className="time-strip-badges">
                      <span className={`time-era-pill is-${era}`}>{eraLabelZh(era)}</span>
                      <span className={`time-status-pill is-${st}`}>
                        {st === "due" ? "⚠ 待檢核" : st === "active" ? "● 進行中" : "✓ 已結案"}
                      </span>
                    </div>
                    <strong title={record.title}>{record.title}</strong>
                  </div>
                  <div className="time-gantt-track">
                    {ganttTimeline.monthLines.map((m, idx) => (
                      <span
                        key={`ml-${idx}`}
                        className="time-gantt-month-line"
                        style={{ left: `${m.pct}%` }}
                        aria-hidden="true"
                      />
                    ))}
                    <span
                      className="time-gantt-today-line"
                      style={{ left: `${ganttTimeline.todayPct}%` }}
                      title={`今日 ${formatTimeShortDate(ganttTimeline.todayKey)}`}
                    />
                    {record.windows.map((win) => {
                      if (!win.startDate || !win.endDate) return null;
                      const prog = calculateWindowProgress(win);
                      const leftPct = ganttTimeline.toPct(win.startDate);
                      const rightPct = ganttTimeline.toPct(win.endDate);
                      const widthPct = Math.max(2.2, rightPct - leftPct);
                      const statusLabel = prog.status === "due"
                        ? "已期滿待填"
                        : prog.status === "active"
                          ? `進行中（剩 ${prog.remainingDays} 天）`
                          : prog.status === "closed"
                            ? "已結案"
                            : "尚未開始";
                      return (
                        <span
                          key={`${record.groupId}-gb-${win.order}`}
                          className={`time-gantt-bar is-${prog.status}`}
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          title={`窗口 ${win.order}（${formatTimeShortDate(win.startDate)}–${formatTimeShortDate(win.endDate)}）· ${win.normalizedCardName}${win.orientationLabel}${win.outcomeCode ? ` · 結果 ${win.outcomeCode}` : ""}`}
                          onMouseEnter={() => setHoveredGanttInfo({
                            title: record.title,
                            order: win.order,
                            dateSpan: `${formatTimeShortDate(win.startDate)}–${formatTimeShortDate(win.endDate)}`,
                            card: `${win.normalizedCardName}${win.orientationLabel}`,
                            statusLabel,
                            outcomeCode: win.outcomeCode || "",
                          })}
                          onMouseLeave={() => setHoveredGanttInfo(null)}
                        >
                          {widthPct > 8 ? `W${win.order}${win.outcomeCode ? ` ${win.outcomeCode}` : ""}` : ""}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
