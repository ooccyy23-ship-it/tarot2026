import { Suspense, lazy } from "react";
import { PageHeader } from "../components/ui/PageHeader";

const DashboardLiveSummary = lazy(() => import("../features/records/components/DashboardLiveSummary"));

export function DashboardPage() {
  return (
    <main className="content-page">
      <PageHeader eyebrow="Tarot Validation System" title="塔羅抽牌與研究資料系統" description="使用時間序號完成抽牌，整理重要紀錄並觀察長期資料變化。" actions={<a className="primary-button button-link" href="#/draw">開始抽牌</a>} />

      <Suspense
        fallback={(
          <section className="panel dashboard-live-panel" aria-live="polite">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Live Snapshot</p>
                <h2>研究資料即時摘要</h2>
              </div>
              <span className="status-chip pending">載入中…</span>
            </div>
          </section>
        )}
      >
        <DashboardLiveSummary />
      </Suspense>
    </main>
  );
}
