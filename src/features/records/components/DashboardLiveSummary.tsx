import { useEffect, useMemo, useState } from "react";
import { countLegacyRecords, filterFirestoreRecordsByEra } from "../../archive/logic/eraFilter";
import {
  fetchArchiveSettings,
  getCachedArchiveSettings,
  setSelectedArchiveEra,
  subscribeArchiveSettings,
} from "../../archive/storage/archiveService";
import type { ArchiveSettings } from "../../archive/types/archive";
import { buildDashboardSummary } from "../logic/dashboardSummary";
import { buildRecordDetailHash } from "../logic/tarotRecordNavigation";
import { formatDateForDisplay } from "../parser/observationDateTime";
import { tarotRecordStorageErrorMessage } from "../storage/tarotRecordError";
import { getTarotRecordService } from "../storage/tarotRecordService";
import type { ParsedTarotRecord } from "../types/tarotRecord";
import { getCardSuitKey, TarotCardSuitMarker } from "../../../components/ui/TarotCardSuitMarker";
import {
  calculateWindowProgress,
  isTimeAnalysisClosed,
} from "../../timeAnalysis/logic/timeAnalysisCalculations";
import type { TimeAnalysisRecord } from "../../timeAnalysis/types/timeAnalysis";

function compactRange(from: string, to: string): string {
  if (!from || !to) return "尚無日期範圍";
  return `${from.replace(/-/g, "/")} – ${to.replace(/-/g, "/")}`;
}

function shortMonthDay(dateKey: string | undefined): string {
  return dateKey ? dateKey.slice(5).replace("-", "/") : "";
}

export default function DashboardLiveSummary() {
  const [rawRecords, setRawRecords] = useState<ParsedTarotRecord[]>([]);
  const [timeAnalyses, setTimeAnalyses] = useState<TimeAnalysisRecord[]>([]);
  const [archiveSettings, setArchiveSettings] = useState<ArchiveSettings>(() => getCachedArchiveSettings());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAllTimeTarot, setShowAllTimeTarot] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      getTarotRecordService().listRecords(),
      fetchArchiveSettings(),
    ])
      .then(([items, archiveResult]) => {
        if (!active) return;
        setRawRecords(items);
        setArchiveSettings(archiveResult.settings);
        void import("../../timeAnalysis/storage/timeAnalysisService")
          .then((mod) => mod.listTimeAnalyses(items))
          .then((res) => {
            if (active) setTimeAnalyses(res.items);
          })
          .catch(() => {});
      })
      .catch((reason) => {
        if (active) setError(tarotRecordStorageErrorMessage(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const unsubRecords = getTarotRecordService().subscribeRecordsChange((fresh) => {
      if (active) setRawRecords(fresh);
    });
    const unsub = subscribeArchiveSettings(() => {
      setArchiveSettings(getCachedArchiveSettings());
    });
    return () => {
      active = false;
      unsubRecords();
      unsub();
    };
  }, []);

  const activeRecords = useMemo(
    () => filterFirestoreRecordsByEra(rawRecords, archiveSettings, "active"),
    [archiveSettings, rawRecords],
  );
  const legacyStats = useMemo(
    () => (archiveSettings.cutoffEnabled ? countLegacyRecords(rawRecords, archiveSettings.legacyCutoffDate) : null),
    [archiveSettings.cutoffEnabled, archiveSettings.legacyCutoffDate, rawRecords],
  );
  const archivedEraCount = (archiveSettings.cutoffEnabled ? 1 : 0) + archiveSettings.archivedSets.length;
  const summary = useMemo(() => buildDashboardSummary(activeRecords), [activeRecords]);
  const activeTimeTarotList = useMemo(() => {
    return timeAnalyses
      .filter((record) => {
        if (isTimeAnalysisClosed(record)) return false;
        return record.windows.some((w) => Boolean(w.startDate && w.endDate));
      })
      .sort((a, b) => {
        const aDue = a.windows.some((w) => calculateWindowProgress(w).status === "due") ? 1 : 0;
        const bDue = b.windows.some((w) => calculateWindowProgress(w).status === "due") ? 1 : 0;
        if (aDue !== bDue) return bDue - aDue;
        return b.observationDateTime.localeCompare(a.observationDateTime);
      });
  }, [timeAnalyses]);
  const dueWindowTotal = useMemo(
    () => activeTimeTarotList.reduce(
      (sum, record) => sum + record.windows.filter((w) => calculateWindowProgress(w).status === "due").length,
      0,
    ),
    [activeTimeTarotList],
  );

  if (loading) {
    return (
      <section className="panel dashboard-live-panel" aria-live="polite">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Live Snapshot</p>
            <h2>研究資料即時摘要</h2>
          </div>
          <span className="status-chip pending">載入中…</span>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="panel dashboard-live-panel" aria-label="研究資料即時摘要">
        <p className="status-message error" role="alert">{error}</p>
      </section>
    );
  }

  if (summary.totalRecords === 0) {
    return (
      <section className="panel dashboard-live-panel" aria-label="研究資料即時摘要">
        <div className="section-heading">
          <div>
            <p className="eyebrow">
              {archiveSettings.cutoffEnabled
                ? `Plan B Era · ${archiveSettings.activeEraStartDate.replace(/-/g, "/")} 起`
                : "Live Snapshot"}
            </p>
            <h2>
              {archiveSettings.cutoffEnabled
                ? "Plan B 公平紀元已歸零就緒（目前 0 組）"
                : "尚無已儲存的抽牌資料"}
            </h2>
            <p>
              {archiveSettings.cutoffEnabled
                ? `自 ${archiveSettings.activeEraStartDate.replace(/-/g, "/")} 起的新抽牌將計入本期塔羅觀測資料；先前舊公式資料（${legacyStats?.groupCount ?? 0} 組）與第 1 期舊公式檔皆已封存供隨時回顧或合併分析。`
                : "完成一次五抽並匯入，首頁就會自動顯示累計規模、近七日統計與本週構念摘要。"}
            </p>
          </div>
          <div className="archive-empty-actions">
            <a className="primary-button button-link" href="#/draw">前往 Plan B 抽牌</a>
            {archivedEraCount > 0 ? (
              <a
                className="secondary-button button-link"
                href="#/records"
                onClick={() => setSelectedArchiveEra(archiveSettings.cutoffEnabled ? "legacy_firestore" : `archiveSet:${archiveSettings.archivedSets[0].id}`)}
              >
                回顧歷史封存（{archivedEraCount} 期）
              </a>
            ) : (
              <a className="secondary-button button-link" href="#/import">前往紀錄匯入</a>
            )}
          </div>
        </div>
      </section>
    );
  }

  const latest = summary.latestObservation;
  const latestRecordTypeLabel = latest
    ? (latest.recordType === "open_observation" ? "無題觀測" : "題組觀測")
    : "";
  const latestImportSourceLabel = latest
    ? (latest.importSource === "draw_result"
      ? "系統抽牌"
      : latest.importSource === "manual_text"
        ? "手動匯入"
        : "未標記來源")
    : "";
  const maxDailyCount = summary.recentSevenDay.highestCount;

  return (
    <section className="panel dashboard-live-panel is-hero-observatory" aria-labelledby="dashboard-live-title">
      <div className="dashboard-hero-head">
        <div>
          <p className="eyebrow dashboard-hero-eyebrow">
            ✦ {archiveSettings.cutoffEnabled
              ? `Plan B Era · ${archiveSettings.activeEraStartDate.replace(/-/g, "/")} 起`
              : "Live Snapshot"}
          </p>
          <h2 id="dashboard-live-title" className="dashboard-hero-title">研究資料即時摘要</h2>
        </div>
        <div className="dashboard-hero-head-right">
          <span className="dashboard-hero-range">
            <span className="dashboard-live-dot" aria-hidden="true" />
            {compactRange(summary.dateFrom, summary.dateTo)}
          </span>
          <a className="dashboard-hero-cta" href="#/draw">✦ 前往抽牌</a>
        </div>
      </div>

      <div className="dashboard-kpi-grid is-hero-three">
        <a className="dashboard-kpi-card is-featured" href="#/records">
          <div>
            <div className="dashboard-kpi-top">
              <span>累計觀測規模</span>
              <span className="dashboard-kpi-sub">共 {summary.totalRecords} 張單牌</span>
            </div>
            <strong className="dashboard-kpi-val is-gold">
              {summary.totalGroups}<small>組</small>
            </strong>
          </div>
          <div>
            <div className="dashboard-balance-bar" aria-hidden="true">
              <span className="dashboard-balance-up" style={{ width: `${summary.uprightPercentage}%` }} />
              <span className="dashboard-balance-rev" style={{ width: `${summary.reversedPercentage}%` }} />
            </div>
            <div className="dashboard-balance-legend">
              <span>正位 <em className="is-u">{summary.uprightPercentage.toFixed(1)}%</em></span>
              <span>逆位 <em className="is-r">{summary.reversedPercentage.toFixed(1)}%</em></span>
            </div>
          </div>
        </a>

        <a className="dashboard-kpi-card" href="#/analytics/daily">
          <div>
            <div className="dashboard-kpi-top">
              <span>近 7 日抽牌</span>
              <span className="dashboard-kpi-sub">日均 {summary.recentSevenDay.dailyAverage.toFixed(1)} 張</span>
            </div>
            <strong className="dashboard-kpi-val">
              {summary.recentSevenDay.totalCount}<small>張</small>
            </strong>
          </div>
          <div>
            <div className="dashboard-sparkline" aria-hidden="true">
              {summary.recentSevenDay.days.map((day) => {
                const isPeak = maxDailyCount > 0 && day.date === summary.recentSevenDay.highestDate;
                const heightPct = maxDailyCount > 0 && day.count > 0
                  ? Math.max(16, Math.round((day.count / maxDailyCount) * 100))
                  : 10;
                return (
                  <span
                    key={day.date}
                    className={`dashboard-spark-bar${isPeak ? " is-peak" : ""}${day.count === 0 ? " is-empty" : ""}`}
                    style={{ height: `${heightPct}%` }}
                    title={`${day.label}：${day.count} 張`}
                  />
                );
              })}
            </div>
            <div className="dashboard-kpi-foot">
              {summary.recentSevenDay.highestDate
                ? `高峰 ${summary.recentSevenDay.highestDate.slice(5).replace("-", "/")}（${summary.recentSevenDay.highestCount} 張）`
                : "近 7 日尚無抽牌紀錄"}
            </div>
          </div>
        </a>

        <a className="dashboard-kpi-card" href="#/trends">
          <div>
            <div className="dashboard-kpi-top">
              <span>本週主導構念</span>
              <span className="dashboard-kpi-sub">
                {summary.topConstruct ? `${summary.topConstruct.share.toFixed(1)}%` : "—"}
              </span>
            </div>
            <strong className="dashboard-kpi-val is-serif">
              {summary.topConstruct ? summary.topConstruct.label : "—"}
            </strong>
          </div>
          <div>
            <div className="dashboard-construct-bar" aria-hidden="true">
              <span
                className="dashboard-construct-fill"
                style={{
                  width: summary.topConstruct
                    ? `${Math.min(100, Math.max(10, Math.round(summary.topConstruct.share * 2.4)))}%`
                    : "0%",
                }}
              />
            </div>
            <div className="dashboard-kpi-foot">
              {summary.topConstruct
                ? `週期 ${summary.topConstruct.periodLabel} · 點擊查看趨勢`
                : "尚無本週構念資料"}
            </div>
          </div>
        </a>
      </div>

      {activeTimeTarotList.length > 0 ? (
        <section className="dashboard-time-module" aria-label="進行中時間塔羅觀測">
          <div className="dashboard-time-head">
            <h3>
              <span className="dashboard-time-live-dot" aria-hidden="true" />
              進行中時間塔羅觀測（{activeTimeTarotList.length} 組）
              {dueWindowTotal > 0 ? (
                <span className="dashboard-time-due-pill">⚠ {dueWindowTotal} 個窗口已到期待檢核</span>
              ) : null}
            </h3>
            <a className="dashboard-latest-link" href="#/time-analysis">
              前往時間分析 →
            </a>
          </div>
          <div className="dashboard-time-grid">
            {(showAllTimeTarot ? activeTimeTarotList : activeTimeTarotList.slice(0, 3)).map((record) => {
              const progressList = record.windows.map((w) => ({
                win: w,
                prog: calculateWindowProgress(w),
              }));
              const dueSlot = progressList.find((x) => x.prog.status === "due");
              const activeSlot = progressList.find((x) => x.prog.status === "active");
              const closedCount = progressList.filter((x) => x.prog.status === "closed").length;
              const focusSlot = dueSlot ?? activeSlot ?? progressList[0];
              const pct = dueSlot
                ? 100
                : activeSlot
                  ? activeSlot.prog.progressPercent
                  : Math.round((closedCount / Math.max(1, progressList.length)) * 100);

              return (
                <a
                  key={record.groupId}
                  href={`#/time-analysis?focus=${encodeURIComponent(record.groupId)}`}
                  className={`dashboard-time-card${dueSlot ? " is-due" : ""}`}
                >
                  <div className="dashboard-time-card-top">
                    <h4>{record.title}</h4>
                    <span className={`dashboard-time-status ${dueSlot ? "is-due" : "is-active"}`}>
                      {dueSlot
                        ? `⚠ 窗口 ${dueSlot.win.order} 已到期`
                        : activeSlot
                          ? `進行中 · 窗口 ${activeSlot.win.order}`
                          : "即將開始"}
                    </span>
                  </div>

                  <div className={`dashboard-time-slots cols-${Math.min(5, Math.max(1, progressList.length))}`}>
                    {progressList.map(({ win, prog }) => (
                      <div
                        key={`${record.groupId}-s-${win.order}`}
                        className={`dashboard-time-slot is-${prog.status}`}
                      >
                        <span className="dts-date">
                          {win.startDate && win.endDate
                            ? `${shortMonthDay(win.startDate)}–${shortMonthDay(win.endDate)}`
                            : `條件 ${win.order}`}
                        </span>
                        <span className="dts-card">{win.normalizedCardName}{win.orientationLabel}</span>
                        <span className="dts-tag">
                          {prog.status === "closed"
                            ? `✓ ${win.outcomeCode}`
                            : prog.status === "active"
                              ? "● 目前所在"
                              : prog.status === "due"
                                ? "待填結果"
                                : "未開始"}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="dashboard-time-prog-track" aria-hidden="true">
                    <span className={dueSlot ? "is-due" : ""} style={{ width: `${Math.max(6, pct)}%` }} />
                  </div>

                  <div className="dashboard-time-card-foot">
                    <span>
                      {dueSlot
                        ? `窗口 ${dueSlot.win.order} 已期滿，點擊前往登記結果`
                        : focusSlot && focusSlot.prog.status === "active"
                          ? `目前窗口第 ${focusSlot.prog.elapsedDays} 天／${focusSlot.prog.totalDays} 天（剩 ${focusSlot.prog.remainingDays} 天）`
                          : `最近窗口 ${shortMonthDay(focusSlot?.win.startDate)} 開始`}
                    </span>
                    <strong>已檢核 {closedCount}/{progressList.length}</strong>
                  </div>
                </a>
              );
            })}
          </div>
          {activeTimeTarotList.length > 3 ? (
            <div className="dashboard-time-expand-row">
              <button
                type="button"
                className="dashboard-time-expand-btn"
                aria-expanded={showAllTimeTarot}
                onClick={() => setShowAllTimeTarot((prev) => !prev)}
              >
                {showAllTimeTarot
                  ? "收合至前 3 組 ▴"
                  : `展開其餘 ${activeTimeTarotList.length - 3} 組進行中時間塔羅 ▾`}
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {latest ? (
        <div className="dashboard-latest-stage">
          <div className="dashboard-latest-stage-head">
            <div className="dashboard-latest-title-group">
              <div className="dashboard-latest-kicker">
                <span className="dashboard-latest-badge">最新觀測</span>
                <span>
                  {formatDateForDisplay(latest.observationDate)} {latest.observationTime} · {latestRecordTypeLabel} · {latestImportSourceLabel}
                </span>
              </div>
              <strong className="dashboard-latest-title">{latest.title}</strong>
            </div>
            <a
              className="dashboard-latest-link"
              href={buildRecordDetailHash(latest.groupId, "#/records")}
            >
              查看完整 {latest.cards.length} 張 →
            </a>
          </div>
          <div className="dashboard-mini-tarot-grid" aria-label={`最近一次 ${latest.cards.length} 張牌結果`}>
            {latest.cards.map((card) => {
              const suit = getCardSuitKey(card.cardName);
              return (
                <div className={`dashboard-mini-tarot-card is-suit-${suit}`} key={`${latest.groupId}-${card.position}`}>
                  <div className="dashboard-mini-tarot-left">
                    <span className="dashboard-mini-pos">{String(card.position).padStart(2, "0")}</span>
                    <span className="dashboard-mini-name">
                      <TarotCardSuitMarker cardName={card.cardName} suit={suit} />
                      <span>{card.cardName}</span>
                    </span>
                  </div>
                  <span className={`dashboard-mini-ori is-${card.orientation}`}>
                    {card.orientationLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {archivedEraCount > 0 ? (
        <div className="dashboard-archive-footer is-slim">
          <span>
            另有 <strong>{archivedEraCount}</strong> 個歷史封存紀元（獨立保存，可於分析頁勾選合併檢視）
          </span>
          <a
            className="dashboard-archive-link"
            href="#/records"
            onClick={() => setSelectedArchiveEra(archiveSettings.cutoffEnabled ? "legacy_firestore" : `archiveSet:${archiveSettings.archivedSets[0].id}`)}
          >
            前往歷史回顧 →
          </a>
        </div>
      ) : null}
    </section>
  );
}
