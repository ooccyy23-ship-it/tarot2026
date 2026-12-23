import { useEffect, useState } from "react";
import "./TarotCooccurrencePage.css";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { AnalyticsSubNav } from "../components/ui/AnalyticsSubNav";
import { TarotAnalysisFilterToolbar } from "../features/records/components/TarotAnalysisFilterToolbar";
import { TarotCentralitySection } from "../features/records/components/TarotCentralitySection";
import { TarotClusteringSection } from "../features/records/components/TarotClusteringSection";
import { TarotCooccurrenceMatrixSection } from "../features/records/components/TarotCooccurrenceMatrixSection";
import { TarotCooccurrenceNetworkSection } from "../features/records/components/TarotCooccurrenceNetworkSection";
import { TarotCooccurrencePartnersSection } from "../features/records/components/TarotCooccurrencePartnersSection";
import { useTarotAnalysisRecords } from "../features/records/hooks/useTarotAnalysisRecords";

export function TarotCooccurrencePage() {
  const analysis = useTarotAnalysisRecords();
  const [minimumCount, setMinimumCount] = useState(1);
  const [selectedCardId, setSelectedCardId] = useState(() => window.sessionStorage.getItem("tarot2026:cooccurrence-selected-card:v1") ?? "");

  useEffect(() => {
    if (selectedCardId) window.sessionStorage.setItem("tarot2026:cooccurrence-selected-card:v1", selectedCardId);
    else window.sessionStorage.removeItem("tarot2026:cooccurrence-selected-card:v1");
  }, [selectedCardId]);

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
    <main className="content-page records-page records-analysis-page records-cooccurrence-page">
      <PageHeader
        eyebrow="Co-occurrence Analysis"
        title="牌卡共現分析"
        description="分析牌卡在同一五牌題組中的共同出現關係；連線越粗，代表共同出現越頻繁。"
      />
      <AnalyticsSubNav active="cooccurrence" />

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
          <strong>正在載入共現資料…</strong>
        </section>
      ) : analysis.error ? null : analysis.records.length === 0 ? (
        <section className="panel">
          <EmptyState
            title={isPlanBFreshEmpty
              ? `本期塔羅觀測資料尚無共現樣本（${analysis.archive.settings.activeEraStartDate.replace(/-/g, "/")} 起）`
              : "尚無可分析的資料"}
            description={isPlanBFreshEmpty
              ? "完成本期抽牌後將自動建立新的共現網路；可透過上方「檢視紀元」下拉選單勾選歷史封存時期或合併分析。"
              : "先匯入完整的五題抽牌紀錄，即可建立共現分析。"}
            action={isPlanBFreshEmpty ? (
              <div className="archive-empty-actions">
                <a className="primary-button button-link" href="#/draw">前往抽牌工具</a>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => analysis.archive.selectSingleEra("legacy_firestore")}
                >
                  回顧封存舊公式共現
                </button>
              </div>
            ) : <a className="primary-button button-link" href="#/import">前往紀錄匯入</a>}
          />
        </section>
      ) : (
        <>
          <TarotCooccurrenceNetworkSection records={analysis.filteredRecords} minimumCount={minimumCount} onMinimumCountChange={setMinimumCount} />
          <TarotCooccurrencePartnersSection
            records={analysis.filteredRecords}
            selectedCardId={selectedCardId}
            minimumCount={minimumCount}
            dateFrom={analysis.effectiveDateFrom}
            dateTo={analysis.effectiveDateTo}
            onSelectedCardChange={setSelectedCardId}
          />
          <TarotCooccurrenceMatrixSection records={analysis.filteredRecords} />
          <TarotClusteringSection records={analysis.filteredRecords} />
          <TarotCentralitySection records={analysis.filteredRecords} />
          <section className="cooccurrence-extension-space" aria-label="後續共現分析擴充區" />
        </>
      )}
    </main>
  );
}
