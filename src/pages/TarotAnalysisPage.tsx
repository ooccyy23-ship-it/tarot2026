import { useEffect, useMemo } from "react";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { TarotTimeTrendSection } from "../features/records/components/TarotTimeTrendSection";
import { TarotRecordStatisticsSection } from "../features/records/components/TarotRecordStatisticsSection";
import { TarotAnalysisFilterToolbar } from "../features/records/components/TarotAnalysisFilterToolbar";
import { TarotObservationTypeComparison } from "../features/records/components/TarotObservationTypeComparison";
import { RntcCalibrationSection } from "../features/records/components/RntcCalibrationSection";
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
    && analysis.archive.isOnlyActiveEra
    && analysis.records.length === 0;

  const eraDropdown = analysis.archive.hasMultipleEras
    ? {
        options: analysis.archive.eraOptions,
        selectedEras: analysis.archive.selectedEras,
        summary: analysis.archive.selectionSummary,
        onToggleEra: analysis.archive.toggleEra,
        onSelectSingleEra: analysis.archive.selectSingleEra,
        onSelectAllEras: analysis.archive.selectAllEras,
        loadingArchiveData: analysis.archive.loadingArchiveData,
        archiveError: analysis.archive.archiveError,
      }
    : undefined;

  return (
    <main className="content-page records-page records-analysis-page" onClickCapture={(event) => {
      const target = event.target as Element;
      if (target.closest<HTMLAnchorElement>('a[href^="#/records"]')) rememberAnalyticsPosition();
    }}>
      <PageHeader
        eyebrow="Tarot Analytics"
        title="統計分析"
        description="統計所選紀元的抽牌資料，觀察牌卡頻率與時間變化；可於下方篩選列自由勾選單期或多紀元合併分析。"
        actions={(
          <div className="draw-mode-segmented" role="tablist" aria-label="切換統計分析分頁">
            <a className="draw-mode-seg-btn is-active" href="#/analytics" role="tab" aria-selected={true}>
              <span aria-hidden="true">◈</span>
              <span>統計總覽</span>
            </a>
            <a className="draw-mode-seg-btn" href="#/analytics/cross-era" role="tab" aria-selected={false}>
              <span aria-hidden="true">⊞</span>
              <span>跨紀元對照</span>
            </a>
            <a className="draw-mode-seg-btn" href="#/analytics/ac" role="tab" aria-selected={false}>
              <span aria-hidden="true">◎</span>
              <span>AC 回答涵蓋</span>
            </a>
          </div>
        )}
      />

      {analysis.error ? <p className="status-message error" role="alert">{analysis.error}</p> : null}

      {!analysis.initialLoading && !analysis.error ? (
        <TarotAnalysisFilterToolbar
          dateFrom={analysis.effectiveDateFrom}
          dateTo={analysis.effectiveDateTo}
          minimumDate={analysis.sourceScope.dateFrom}
          maximumDate={analysis.sourceScope.dateTo}
          cardCount={analysis.filteredScope.cardCount}
          groupCount={analysis.filteredScope.groupCount}
          recordType={analysis.recordType}
          importSource={analysis.importSource}
          eraDropdown={eraDropdown}
          onDateFromChange={analysis.updateDateFrom}
          onDateToChange={analysis.updateDateTo}
          onRecordTypeChange={analysis.updateRecordType}
          onImportSourceChange={analysis.updateImportSource}
          onReset={analysis.resetFilters}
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
              ? `本期塔羅觀測資料已歸零就緒（${analysis.archive.settings.activeEraStartDate.replace(/-/g, "/")} 起）`
              : "尚無可分析的資料"}
            description={isPlanBFreshEmpty
              ? "完成本期第一筆五牌抽牌後即可開始累積統計；您也可以透過上方「檢視紀元」下拉選單勾選歷史封存時期或合併分析。"
              : "先匯入完整的五題抽牌紀錄，即可建立統計分析。"}
            action={isPlanBFreshEmpty ? (
              <div className="archive-empty-actions">
                <a className="primary-button button-link" href="#/draw">前往抽牌工具</a>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => analysis.archive.selectSingleEra("legacy_firestore")}
                >
                  回顧封存舊公式統計
                </button>
              </div>
            ) : <a className="primary-button button-link" href="#/import">前往紀錄匯入</a>}
          />
        </section>
      ) : (
        <>
          <TarotRecordStatisticsSection records={analysis.filteredRecords} />
          <RntcCalibrationSection records={analysis.filteredRecords} />
          <TarotObservationTypeComparison records={analysis.comparisonRecords} />
          <TarotTimeTrendSection records={analysis.filteredRecords} />
        </>
      )}
    </main>
  );
}
