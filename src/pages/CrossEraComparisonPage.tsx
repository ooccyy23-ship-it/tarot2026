import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { CrossEraComparisonSection } from "../features/archive/components/CrossEraComparisonSection";
import { useTarotAnalysisRecords } from "../features/records/hooks/useTarotAnalysisRecords";

export function CrossEraComparisonPage() {
  const analysis = useTarotAnalysisRecords();
  const hasMultipleEras = analysis.archive.settings.cutoffEnabled
    || analysis.archive.settings.archivedSets.length > 0;

  return (
    <main className="content-page records-page records-analysis-page">
      <PageHeader
        eyebrow="Cross-Era Comparison"
        title="跨紀元並排對照"
        description="依序並排比較 2026/02–03 舊公式時期、2026/07–11 舊公式時期、2026/02–03 新公式時期、2026/07–11 新公式時期與本期塔羅觀測資料的均勻度檢定、花色結構、跨期核心高頻牌、Top 10 高頻牌與十大構念走勢。"
        actions={(
          <div className="draw-mode-segmented" role="tablist" aria-label="切換統計分析分頁">
            <a className="draw-mode-seg-btn" href="#/analytics" role="tab" aria-selected={false}>
              <span aria-hidden="true">◈</span>
              <span>統計總覽</span>
            </a>
            <a className="draw-mode-seg-btn is-active" href="#/analytics/cross-era" role="tab" aria-selected={true}>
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

      {analysis.initialLoading ? (
        <section className="panel records-placeholder" aria-live="polite">
          <strong>正在載入各紀元資料…</strong>
        </section>
      ) : analysis.error ? null : !hasMultipleEras ? (
        <section className="panel">
          <EmptyState
            title="目前僅有單一紀元資料"
            description="建立或匯入歷史封存紀元後，即可在此並排比較各期的均勻度檢定、花色結構與構念走勢。"
            action={<a className="primary-button button-link" href="#/records">前往抽牌資料庫管理封存</a>}
          />
        </section>
      ) : (
        <CrossEraComparisonSection
          firestoreRecords={analysis.rawRecords}
          settings={analysis.archive.settings}
          standalone
        />
      )}
    </main>
  );
}
