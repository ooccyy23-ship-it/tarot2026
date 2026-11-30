import { useEffect, useMemo } from "react";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { ArchiveEraBar } from "../features/archive/components/ArchiveEraBar";
import { CrossEraComparisonSection } from "../features/archive/components/CrossEraComparisonSection";
import { TarotTimeTrendSection } from "../features/records/components/TarotTimeTrendSection";
import { TarotRecordStatisticsSection } from "../features/records/components/TarotRecordStatisticsSection";
import { TarotAnalysisFilterToolbar } from "../features/records/components/TarotAnalysisFilterToolbar";
import { TarotObservationTypeComparison } from "../features/records/components/TarotObservationTypeComparison";
import { consumeAnalyticsPosition, rememberAnalyticsPosition } from "../features/records/logic/tarotRecordNavigation";
import { useTarotAnalysisRecords } from "../features/records/hooks/useTarotAnalysisRecords";

export function TarotAnalysisPage() {
  const analysis = useTarotAnalysisRecords();
  const restoreScrollY = useMemo(() => consumeAnalyticsPosition(), []);

  useEffect(() => {
    if (analysis.loading || restoreScrollY === null) return;
    window.requestAnimationFrame(() => window.scrollTo({ top: restoreScrollY, behavior: "auto" }));
  }, [analysis.loading, restoreScrollY]);

  const isPlanBFreshEmpty = analysis.archive.settings.cutoffEnabled
    && analysis.archive.selectedEra === "active"
    && analysis.records.length === 0;

  return (
    <main className="content-page records-page records-analysis-page" onClickCapture={(event) => {
      const target = event.target as Element;
      if (target.closest<HTMLAnchorElement>('a[href^="#/records"]')) rememberAnalyticsPosition();
    }}>
      <PageHeader
        eyebrow="Tarot Analytics"
        title="統計分析"
        description="統計所選紀元的抽牌資料，觀察牌卡頻率與時間變化；可自由切換回顧歷史封存時期。"
        actions={<a className="secondary-button button-link" href="#/records">返回抽牌資料庫</a>}
      />

      {analysis.error ? <p className="status-message error" role="alert">{analysis.error}</p> : null}

      <ArchiveEraBar
        options={analysis.archive.eraOptions}
        selectedEra={analysis.archive.selectedEra}
        onSelectEra={analysis.archive.setSelectedEra}
        loadingArchiveData={analysis.archive.loadingArchiveData}
        archiveError={analysis.archive.archiveError}
      />

      {!analysis.loading && !analysis.error ? (
        <CrossEraComparisonSection
          firestoreRecords={analysis.rawRecords}
          settings={analysis.archive.settings}
        />
      ) : null}

      {analysis.loading ? (
        <section className="panel records-placeholder" aria-live="polite">
          <strong>正在載入分析資料…</strong>
        </section>
      ) : analysis.error ? null : analysis.records.length === 0 ? (
        <section className="panel">
          <EmptyState
            title={isPlanBFreshEmpty
              ? `Plan B 公平紀元已歸零就緒（${analysis.archive.settings.activeEraStartDate.replace(/-/g, "/")} 起）`
              : "尚無可分析的資料"}
            description={isPlanBFreshEmpty
              ? "完成本期第一筆 Plan B 五牌抽牌後即可開始累積統計；您也可以透過上方紀元切換器立即檢視歷史封存時期。"
              : "先匯入完整的五題抽牌紀錄，即可建立統計分析。"}
            action={isPlanBFreshEmpty ? (
              <div className="archive-empty-actions">
                <a className="primary-button button-link" href="#/draw">前往 Plan B 抽牌</a>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => analysis.archive.setSelectedEra("legacy_firestore")}
                >
                  回顧封存舊公式統計
                </button>
              </div>
            ) : <a className="primary-button button-link" href="#/import">前往紀錄匯入</a>}
          />
        </section>
      ) : (
        <>
          <TarotAnalysisFilterToolbar
            dateFrom={analysis.effectiveDateFrom}
            dateTo={analysis.effectiveDateTo}
            minimumDate={analysis.sourceScope.dateFrom}
            maximumDate={analysis.sourceScope.dateTo}
            cardCount={analysis.filteredScope.cardCount}
            groupCount={analysis.filteredScope.groupCount}
            recordType={analysis.recordType}
            importSource={analysis.importSource}
            eraLabel={analysis.archive.hasMultipleEras ? analysis.archive.currentEraOption?.shortLabel : undefined}
            isHistoricalEra={analysis.archive.currentEraOption?.isHistorical}
            onDateFromChange={analysis.updateDateFrom}
            onDateToChange={analysis.updateDateTo}
            onRecordTypeChange={analysis.updateRecordType}
            onImportSourceChange={analysis.updateImportSource}
            onReset={analysis.resetFilters}
          />
          <TarotRecordStatisticsSection records={analysis.filteredRecords} />
          <TarotObservationTypeComparison records={analysis.comparisonRecords} />
          <TarotTimeTrendSection records={analysis.filteredRecords} />
        </>
      )}
    </main>
  );
}
