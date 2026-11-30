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
import { ImportSourceBadge } from "./ImportSourceBadge";
import { RecordTypeBadge } from "./RecordTypeBadge";

function compactRange(from: string, to: string): string {
  if (!from || !to) return "尚無日期範圍";
  return `${from.replace(/-/g, "/")} – ${to.replace(/-/g, "/")}`;
}

export default function DashboardLiveSummary() {
  const [rawRecords, setRawRecords] = useState<ParsedTarotRecord[]>([]);
  const [archiveSettings, setArchiveSettings] = useState<ArchiveSettings>(() => getCachedArchiveSettings());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

  return (
    <section className="panel dashboard-live-panel" aria-labelledby="dashboard-live-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">
            {archiveSettings.cutoffEnabled
              ? `Plan B Era · ${archiveSettings.activeEraStartDate.replace(/-/g, "/")} 起`
              : "Live Snapshot"}
          </p>
          <h2 id="dashboard-live-title">研究資料即時摘要</h2>
        </div>
        <span className="dashboard-live-range">{compactRange(summary.dateFrom, summary.dateTo)}</span>
      </div>

      <div className="dashboard-kpi-grid">
        <a className="dashboard-kpi-card" href="#/records">
          <span>累計觀測規模</span>
          <strong>{summary.totalGroups} 組</strong>
          <small>共 {summary.totalRecords} 張單牌 · 正 {summary.uprightPercentage.toFixed(1)}% / 逆 {summary.reversedPercentage.toFixed(1)}%</small>
        </a>

        <a className="dashboard-kpi-card" href="#/analytics/daily">
          <span>近 7 日抽牌</span>
          <strong>{summary.recentSevenDay.totalCount} 張</strong>
          <small>
            日均 {summary.recentSevenDay.dailyAverage.toFixed(1)} 張
            {summary.recentSevenDay.highestDate ? ` · 高峰 ${summary.recentSevenDay.highestDate.slice(5).replace("-", "/")}（${summary.recentSevenDay.highestCount} 張）` : ""}
          </small>
        </a>

        <a className="dashboard-kpi-card" href="#/trends">
          <span>本週主導構念</span>
          <strong>{summary.topConstruct ? summary.topConstruct.label : "—"}</strong>
          <small>
            {summary.topConstruct
              ? `${summary.topConstruct.share.toFixed(1)}% · 週期 ${summary.topConstruct.periodLabel}`
              : "尚無本週構念資料"}
          </small>
        </a>

        <a
          className="dashboard-kpi-card"
          href={latest ? buildRecordDetailHash(latest.groupId, "#/records") : "#/records"}
        >
          <span>最近一次抽牌</span>
          <strong>{latest ? formatDateForDisplay(latest.observationDate) : "—"}</strong>
          <small>{latest ? `${latest.observationTime} · ${latest.title}` : "尚無紀錄"}</small>
        </a>
      </div>

      {latest ? (
        <div className="dashboard-latest-strip">
          <div className="dashboard-latest-header">
            <div className="dashboard-latest-meta">
              <RecordTypeBadge recordType={latest.recordType} />
              <ImportSourceBadge importSource={latest.importSource} />
              <strong>{latest.title}</strong>
              <span>{formatDateForDisplay(latest.observationDate)} {latest.observationTime}</span>
            </div>
            <a
              className="ghost-button compact-button button-link"
              href={buildRecordDetailHash(latest.groupId, "#/records")}
            >
              查看完整五張
            </a>
          </div>
          <div className="dashboard-latest-cards" aria-label="最近一次五張牌結果">
            {latest.cards.map((card) => {
              const suit = getCardSuitKey(card.cardName);
              return (
                <span className={`dashboard-latest-pill is-${card.orientation} is-suit-${suit}`} key={`${latest.groupId}-${card.position}`}>
                  <small>{String(card.position).padStart(2, "0")}</small>
                  <TarotCardSuitMarker cardName={card.cardName} suit={suit} />
                  {card.cardName}
                  <em>{card.orientationLabel}</em>
                </span>
              );
            })}
          </div>
        </div>
      ) : null}

      {archivedEraCount > 0 ? (
        <div className="dashboard-archive-footer">
          <span>
            另有 <strong>{archivedEraCount}</strong> 個歷史封存紀元（獨立保存，可於分析頁勾選合併檢視）
          </span>
          <a
            className="ghost-button compact-button button-link"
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
