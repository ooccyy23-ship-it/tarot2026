import { useEffect, useMemo, useRef, useState } from "react";
import "./AnswerCoverageAnalyticsPage.css";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { AnalyticsSubNav } from "../components/ui/AnalyticsSubNav";
import { tarotCardNames } from "../data/tarotCardCatalog";
import { TarotAnalysisFilterToolbar } from "../features/records/components/TarotAnalysisFilterToolbar";
import { useTarotAnalysisRecords } from "../features/records/hooks/useTarotAnalysisRecords";
import { buildRecordDetailHash } from "../features/records/logic/tarotRecordNavigation";
import {
  ANSWER_COVERAGE_EVALUATORS,
  ANSWER_COVERAGE_EVALUATOR_LABELS,
  RNTC_FUNCTIONAL_ROLES,
  RNTC_RESEARCH_DIRECTIONS,
  type AnswerCoverageEvaluator,
  type RntcFunctionalRoleCode,
} from "../features/answerCoverage/types/answerCoverage";
import {
  AC_ASSESSMENTS_CHANGED_EVENT,
  listAnswerCoverageAssessments,
} from "../features/answerCoverage/storage/answerCoverageStorage";
import { GroupAnswerCoverageJsonModal } from "../features/answerCoverage/components/GroupAnswerCoverageJsonModal";
import { DirectionBackfillDrawer } from "../features/records/components/DirectionBackfillDrawer";
import { formatAcPercentage } from "../features/answerCoverage/logic/answerCoverageMetrics";
import {
  buildAcDashboardReport,
  DEFAULT_AC_DASHBOARD_FILTERS,
  type AcBreakdownRow,
  type AcDashboardFilters,
  type AcDirectionFilter,
  type AcFormulaFilter,
} from "../features/answerCoverage/logic/answerCoverageDashboard";

type DisplayMode = "initial" | "latest" | "dual";
type BreakdownDimension = "role" | "direction" | "orientation" | "formula";

function pctWidth(count: number, total: number): string {
  if (total <= 0 || count <= 0) return "0%";
  return `${Math.max(1.5, (count / total) * 100)}%`;
}

function BreakdownBarList({ rows }: { rows: ReadonlyArray<AcBreakdownRow> }) {
  if (rows.length === 0) {
    return <p className="ac-dash-empty-note">目前篩選範圍內尚無對應牌位資料。</p>;
  }
  return (
    <div className="ac-dash-bar-list">
      {rows.map((row) => {
        const { summary } = row;
        const rateText = formatAcPercentage(summary.fullCoverageRatePct);
        return (
          <div className="ac-dash-bar-row" key={row.key}>
            <div className="ac-dash-bar-meta">
              <strong>{row.label}</strong>
              <small>
                AC-F {summary.counts["AC-F"]} · AC-P {summary.counts["AC-P"]} · AC-N {summary.counts["AC-N"]}
                {" · "}N_valid={summary.nValid}（完整率 {rateText}）
                {summary.unassessedCount > 0 ? ` · 未評估 ${summary.unassessedCount}` : ""}
              </small>
            </div>
            <div className="ac-dash-mini-stack" aria-label={`${row.label} 回答涵蓋分布`}>
              {summary.nValid > 0 ? (
                <>
                  <div className="ac-seg-f" style={{ width: pctWidth(summary.counts["AC-F"], summary.nValid) }} title={`AC-F：${summary.counts["AC-F"]}`} />
                  <div className="ac-seg-p" style={{ width: pctWidth(summary.counts["AC-P"], summary.nValid) }} title={`AC-P：${summary.counts["AC-P"]}`} />
                  <div className="ac-seg-n" style={{ width: pctWidth(summary.counts["AC-N"], summary.nValid) }} title={`AC-N：${summary.counts["AC-N"]}`} />
                </>
              ) : (
                <div className="ac-seg-un" style={{ width: "100%" }} title="尚無有效 AC-F/P/N 評估" />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function AnswerCoverageAnalyticsPage() {
  const analysis = useTarotAnalysisRecords();
  const [assessments, setAssessments] = useState(() => listAnswerCoverageAssessments());
  const [displayMode, setDisplayMode] = useState<DisplayMode>("initial");
  const [dimension, setDimension] = useState<BreakdownDimension>("role");
  const [acFilters, setAcFilters] = useState<AcDashboardFilters>(DEFAULT_AC_DASHBOARD_FILTERS);
  const [acJsonOpen, setAcJsonOpen] = useState(false);
  const [backfillOpen, setBackfillOpen] = useState(false);
  const dualPanelRef = useRef<HTMLElement | null>(null);

  const allMatchableRecords = useMemo(() => {
    const bySlot = new Map<string, (typeof analysis.records)[number]>();
    for (const rec of analysis.rawRecords) {
      bySlot.set(`${rec.archiveSetId ?? "main"}::${rec.id}`, rec);
    }
    for (const rec of analysis.records) {
      bySlot.set(`${rec.archiveSetId ?? "main"}::${rec.id}`, rec);
    }
    return [...bySlot.values()];
  }, [analysis.rawRecords, analysis.records]);

  useEffect(() => {
    const refresh = () => setAssessments(listAnswerCoverageAssessments());
    window.addEventListener(AC_ASSESSMENTS_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(AC_ASSESSMENTS_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const effectiveFilters = useMemo<AcDashboardFilters>(() => ({
    ...acFilters,
    versionMode: displayMode === "latest" ? "latest" : "initial",
  }), [acFilters, displayMode]);

  const report = useMemo(() => buildAcDashboardReport({
    records: analysis.filteredRecords,
    assessments,
    filters: effectiveFilters,
    legacyCutoffDate: analysis.archive.settings.cutoffEnabled
      ? analysis.archive.settings.legacyCutoffDate
      : undefined,
  }), [
    analysis.archive.settings.cutoffEnabled,
    analysis.archive.settings.legacyCutoffDate,
    analysis.filteredRecords,
    assessments,
    effectiveFilters,
  ]);

  const hasCustomAcFilter =
    acFilters.formula !== "all"
    || acFilters.functionalRole !== "all"
    || acFilters.researchDirection !== "all"
    || acFilters.orientation !== "all"
    || Boolean(acFilters.cardName);

  const resetAcFilters = () => {
    setAcFilters((current) => ({
      ...DEFAULT_AC_DASHBOARD_FILTERS,
      evaluator: current.evaluator,
      versionMode: current.versionMode,
    }));
  };

  const handleModeSwitch = (mode: DisplayMode) => {
    setDisplayMode(mode);
    if (mode === "dual") {
      window.requestAnimationFrame(() => {
        dualPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }
  };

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

  const { summary } = report;
  const evalCoveragePct = summary.nTotal > 0 ? `${((summary.nEval / summary.nTotal) * 100).toFixed(1)}%` : "不適用";
  const maxReasonCount = report.reasonRanking[0]?.count ?? 1;

  return (
    <main className="content-page records-page records-analysis-page ac-analytics-page">
      <PageHeader
        eyebrow="AC Draft 0.1 · Research Dashboard"
        title="AC 回答涵蓋分析"
        description="依觀測紀元、功能位、十二大研究面向、牌卡、正逆位、抽牌公式與評估者檢視回答涵蓋品質管理指標。"
        actions={(
          <div className="actions-row">
            <button
              type="button"
              className="secondary-button compact-button"
              aria-expanded={acJsonOpen}
              onClick={() => {
                setAcJsonOpen((value) => !value);
                setBackfillOpen(false);
              }}
            >
              AC JSON 批次匯入／匯出
            </button>
            <button
              type="button"
              className="ghost-button compact-button"
              aria-expanded={backfillOpen}
              onClick={() => {
                setBackfillOpen((value) => !value);
                setAcJsonOpen(false);
              }}
            >
              研究面向受控補登
            </button>
          </div>
        )}
      />
      <AnalyticsSubNav active="ac" />
      <GroupAnswerCoverageJsonModal
        open={acJsonOpen}
        mode="global"
        groupRecords={allMatchableRecords}
        groupAssessments={assessments}
        onClose={() => setAcJsonOpen(false)}
        onImported={() => setAssessments(listAnswerCoverageAssessments())}
      />
      <DirectionBackfillDrawer
        open={backfillOpen}
        onClose={() => setBackfillOpen(false)}
        onCompleted={() => setAssessments(listAnswerCoverageAssessments())}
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

      {analysis.initialLoading ? (
        <section className="panel records-placeholder" aria-live="polite">
          <strong>正在載入 AC 回答涵蓋分析資料…</strong>
        </section>
      ) : analysis.error ? null : analysis.filteredRecords.length === 0 ? (
        <section className="panel">
          <EmptyState
            title="目前所選範圍尚無觀測資料"
            description="請調整上方的紀元、日期或資料類型篩選條件。"
            action={<a className="primary-button button-link" href="#/records">前往抽牌資料庫</a>}
          />
        </section>
      ) : (
        <>
          <div className="ac-dash-governance-banner" role="note">
            <strong>AC Draft 0.1 品質管理定位：</strong>
            <span>
              AC 為 C 模型衍生品質管理欄位（非第五個研究模型），用於評估合法象徵解讀是否涵蓋原提問核心，
              <strong>不得轉換或解讀為現實事件發生機率或預測準確率</strong>。
            </span>
          </div>

          <div className="ac-dash-governance-banner" role="note" aria-label="AC 版本治理與去重摘要">
            <strong>版本治理去重口徑：</strong>
            <span>
              原始觀測題位 {report.versionGovernance.originalSlotCount}
              {" · "}AC 歷史文件總數 {report.versionGovernance.acHistoryDocCount}
              {" · "}有效 AC 評估版本 {report.versionGovernance.effectiveEvaluatorSlotCount}
              {" · "}同 AI 歷史修訂 {report.versionGovernance.historicalRevisionCount}
              {report.versionGovernance.byEvaluator.length > 0
                ? ` · 獨立評估者（${report.versionGovernance.byEvaluator.map((row) => `${ANSWER_COVERAGE_EVALUATOR_LABELS[row.evaluator]} ${row.effectiveSlotCount} 題位 / ${row.historyDocCount} 檔`).join("；")}）`
                : ""}
              {report.versionGovernance.unresolvedDuplicateInitialSlots.length > 0
                ? ` · ⚠ 尚未解決之重複初始評估：${report.versionGovernance.unresolvedDuplicateInitialSlots.length} 題位（+${report.versionGovernance.unresolvedDuplicateInitialExtraDocCount} 筆 v1；影響首評判定 ${report.versionGovernance.initialEffectiveVersionBlockerCount} 題位、影響最新版判定 ${report.versionGovernance.latestEffectiveVersionBlockerCount} 題位，系統不自動合併或刪除）`
                : " · 重複初始評估：0"}
            </span>
          </div>

          <section className="panel ac-dash-controls" aria-label="AC 分析篩選與版本模式">
            <div className="ac-dash-mode-row">
              <div className="ac-dash-mode-switch" role="tablist" aria-label="統計版本模式">
                <button
                  type="button"
                  role="tab"
                  aria-selected={displayMode === "initial"}
                  className={`ac-dash-mode-btn${displayMode === "initial" ? " is-active" : ""}`}
                  onClick={() => handleModeSwitch("initial")}
                >
                  首次評估（預設）
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={displayMode === "latest"}
                  className={`ac-dash-mode-btn${displayMode === "latest" ? " is-active" : ""}`}
                  onClick={() => handleModeSwitch("latest")}
                >
                  最新有效版本
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={displayMode === "dual"}
                  className={`ac-dash-mode-btn${displayMode === "dual" ? " is-active" : ""}`}
                  onClick={() => handleModeSwitch("dual")}
                >
                  雙 AI 首評對照
                </button>
              </div>
              {hasCustomAcFilter ? (
                <button type="button" className="ghost-button compact-button" onClick={resetAcFilters}>
                  重設 AC 條件
                </button>
              ) : null}
            </div>

            <div className="ac-dash-filter-grid">
              <label>
                <span>評估者</span>
                <select
                  aria-label="AC 評估者"
                  value={acFilters.evaluator}
                  onChange={(event) => setAcFilters((c) => ({ ...c, evaluator: event.target.value as AnswerCoverageEvaluator }))}
                >
                  {ANSWER_COVERAGE_EVALUATORS.map((ev) => (
                    <option key={ev} value={ev}>{ANSWER_COVERAGE_EVALUATOR_LABELS[ev]}</option>
                  ))}
                </select>
              </label>

              <label>
                <span>抽牌公式</span>
                <select
                  aria-label="抽牌公式篩選"
                  value={acFilters.formula}
                  onChange={(event) => setAcFilters((c) => ({ ...c, formula: event.target.value as AcFormulaFilter }))}
                >
                  <option value="all">全部公式</option>
                  <option value="plan_b">Plan B 公平公式</option>
                  <option value="plan_a">Plan A 舊公式</option>
                  <option value="unknown">未標記公式</option>
                </select>
              </label>

              <label>
                <span>固定功能位</span>
                <select
                  aria-label="固定功能位篩選"
                  value={acFilters.functionalRole}
                  onChange={(event) => setAcFilters((c) => ({ ...c, functionalRole: event.target.value as "all" | RntcFunctionalRoleCode }))}
                >
                  <option value="all">全部功能位</option>
                  {RNTC_FUNCTIONAL_ROLES.map((role) => (
                    <option key={role} value={role}>{role}</option>
                  ))}
                </select>
              </label>

              <label>
                <span>研究面向</span>
                <select
                  aria-label="研究面向篩選"
                  value={acFilters.researchDirection}
                  onChange={(event) => setAcFilters((c) => ({ ...c, researchDirection: event.target.value as AcDirectionFilter }))}
                >
                  <option value="all">全部面向（D01–D12）</option>
                  {RNTC_RESEARCH_DIRECTIONS.map((dir) => (
                    <option key={dir.code} value={dir.code}>{dir.code} {dir.label}</option>
                  ))}
                  <option value="UNCLASSIFIED">未分類（null）</option>
                </select>
              </label>

              <label>
                <span>正逆位</span>
                <select
                  aria-label="正逆位篩選"
                  value={acFilters.orientation}
                  onChange={(event) => setAcFilters((c) => ({ ...c, orientation: event.target.value as "all" | "upright" | "reversed" }))}
                >
                  <option value="all">全部方向</option>
                  <option value="upright">正位</option>
                  <option value="reversed">逆位</option>
                </select>
              </label>

              <label>
                <span>單張牌卡</span>
                <select
                  aria-label="單張牌卡篩選"
                  value={acFilters.cardName}
                  onChange={(event) => setAcFilters((c) => ({ ...c, cardName: event.target.value }))}
                >
                  <option value="">全部 78 張牌</option>
                  {tarotCardNames.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          {/* Layer 1: Mandatory Denominator KPIs & 6-bucket Distribution */}
          <section className="panel" aria-label="AC 回答涵蓋總覽與分母">
            <div className="section-heading">
              <div>
                <p className="eyebrow">LAYER 1 · DENOMINATORS & COVERAGE DISTRIBUTION</p>
                <h2>
                  回答涵蓋總覽（{displayMode === "latest" ? "最新有效版本" : "首次評估"} · {ANSWER_COVERAGE_EVALUATOR_LABELS[acFilters.evaluator]}）
                </h2>
                <p>嚴格保留 N_total / N_eval / N_valid 三層分母；同一牌位修訂版不重複計數；分母為 0 顯示「不適用」。</p>
              </div>
            </div>

            <div className="ac-dash-kpi-grid">
              <div className="ac-dash-kpi-card is-gold">
                <div className="ac-dash-kpi-label">
                  <span>完整回答比例</span>
                  <code>AC-F / N_valid</code>
                </div>
                <strong className="ac-dash-kpi-value is-gold">
                  {formatAcPercentage(summary.fullCoverageRatePct)}
                </strong>
                <small>
                  {summary.nValid === 0
                    ? "目前有效分母 N_valid = 0（顯示不適用，不顯示 0%）"
                    : `${summary.counts["AC-F"]} 題完整回答 ÷ ${summary.nValid} 題有效評估`}
                </small>
              </div>

              <div className="ac-dash-kpi-card">
                <div className="ac-dash-kpi-label">
                  <span>總牌位數</span>
                  <code>N_total</code>
                </div>
                <strong className="ac-dash-kpi-value">{summary.nTotal}</strong>
                <small>篩選範圍共 {report.scopedGroupCount} 組題組</small>
              </div>

              <div className="ac-dash-kpi-card">
                <div className="ac-dash-kpi-label">
                  <span>已評估牌位</span>
                  <code>N_eval</code>
                </div>
                <strong className="ac-dash-kpi-value is-emerald">{summary.nEval}</strong>
                <small>已評估 {evalCoveragePct} · 未評估 {summary.unassessedCount} 題（不判為 AC-N）</small>
              </div>

              <div className="ac-dash-kpi-card">
                <div className="ac-dash-kpi-label">
                  <span>有效分母</span>
                  <code>N_valid</code>
                </div>
                <strong className="ac-dash-kpi-value">{summary.nValid}</strong>
                <small>AC-F + AC-P + AC-N（排除 AC-U {summary.counts["AC-U"]} / AC-X {summary.counts["AC-X"]}）</small>
              </div>
            </div>

            <div className="ac-dash-stacked-bar" aria-label="AC 六分類結構條">
              <div className="ac-seg-f" style={{ width: pctWidth(summary.counts["AC-F"], summary.nTotal) }} title={`AC-F 完整回答：${summary.counts["AC-F"]}`} />
              <div className="ac-seg-p" style={{ width: pctWidth(summary.counts["AC-P"], summary.nTotal) }} title={`AC-P 部分回答：${summary.counts["AC-P"]}`} />
              <div className="ac-seg-n" style={{ width: pctWidth(summary.counts["AC-N"], summary.nTotal) }} title={`AC-N 回答不足：${summary.counts["AC-N"]}`} />
              <div className="ac-seg-u" style={{ width: pctWidth(summary.counts["AC-U"], summary.nTotal) }} title={`AC-U 無法評估：${summary.counts["AC-U"]}`} />
              <div className="ac-seg-x" style={{ width: pctWidth(summary.counts["AC-X"], summary.nTotal) }} title={`AC-X 不適用：${summary.counts["AC-X"]}`} />
              <div className="ac-seg-un" style={{ width: pctWidth(summary.unassessedCount, summary.nTotal) }} title={`未評估：${summary.unassessedCount}`} />
            </div>

            <div className="ac-dash-six-chips">
              <div className="ac-dash-chip"><span className="ac-dot is-f" />AC-F 完整<strong>{summary.counts["AC-F"]} 題</strong></div>
              <div className="ac-dash-chip"><span className="ac-dot is-p" />AC-P 部分<strong>{summary.counts["AC-P"]} 題</strong></div>
              <div className="ac-dash-chip"><span className="ac-dot is-n" />AC-N 不足<strong>{summary.counts["AC-N"]} 題</strong></div>
              <div className="ac-dash-chip"><span className="ac-dot is-u" />AC-U 無法評估<strong>{summary.counts["AC-U"]} 題</strong></div>
              <div className="ac-dash-chip"><span className="ac-dot is-x" />AC-X 不適用<strong>{summary.counts["AC-X"]} 題</strong></div>
              <div className="ac-dash-chip"><span className="ac-dot is-un" />未評估<strong>{summary.unassessedCount} 題</strong></div>
            </div>
          </section>

          {/* Layer 2: Dimensional Breakdown + AR01-AR10 Ranking */}
          <div className="ac-dash-two-col">
            <section className="panel" aria-label="分維度回答涵蓋結構">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">LAYER 2 · DIMENSION BREAKDOWN</p>
                  <h2>分維度回答涵蓋結構</h2>
                  <p>比較各功能位、研究面向、正逆位／牌類與抽牌公式之 AC-F／P／N 分布。</p>
                </div>
                <div className="ac-dash-sub-tabs" role="tablist" aria-label="切換分析維度">
                  <button type="button" role="tab" aria-selected={dimension === "role"} className={`ac-dash-sub-tab${dimension === "role" ? " is-active" : ""}`} onClick={() => setDimension("role")}>依功能位</button>
                  <button type="button" role="tab" aria-selected={dimension === "direction"} className={`ac-dash-sub-tab${dimension === "direction" ? " is-active" : ""}`} onClick={() => setDimension("direction")}>依研究面向</button>
                  <button type="button" role="tab" aria-selected={dimension === "orientation"} className={`ac-dash-sub-tab${dimension === "orientation" ? " is-active" : ""}`} onClick={() => setDimension("orientation")}>依正逆位／牌類</button>
                  <button type="button" role="tab" aria-selected={dimension === "formula"} className={`ac-dash-sub-tab${dimension === "formula" ? " is-active" : ""}`} onClick={() => setDimension("formula")}>依抽牌公式</button>
                </div>
              </div>

              {dimension === "role" ? (
                <BreakdownBarList rows={report.byFunctionalRole} />
              ) : dimension === "direction" ? (
                <BreakdownBarList rows={report.byResearchDirection} />
              ) : dimension === "orientation" ? (
                <div className="ac-dash-stacked-groups">
                  <div>
                    <h3 className="ac-dash-mini-heading">正逆位</h3>
                    <BreakdownBarList rows={report.byOrientation} />
                  </div>
                  <div>
                    <h3 className="ac-dash-mini-heading">大／小阿爾克那</h3>
                    <BreakdownBarList rows={report.byArcana} />
                  </div>
                </div>
              ) : (
                <BreakdownBarList rows={report.byFormula} />
              )}
            </section>

            <section className="panel" aria-label="AR01 至 AR10 限制原因排行">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">LIMITATION REASONS · AR01–AR10</p>
                  <h2>限制原因排行（複選累計）</h2>
                  <p>彙總 AC-P／AC-N／AC-U 最常出現的結構性限制，作為提問設計優化依據。</p>
                </div>
              </div>

              {report.reasonRanking.length === 0 ? (
                <p className="ac-dash-empty-note">目前範圍內尚無 AR 限制原因紀錄。</p>
              ) : (
                <div className="ac-dash-bar-list">
                  {report.reasonRanking.map((item) => (
                    <div className="ac-dash-ar-row" key={item.code}>
                      <span className="ac-dash-ar-code">{item.code}</span>
                      <div>
                        <span className="ac-dash-ar-label">{item.label}</span>
                        <div className="ac-dash-ar-track">
                          <div className="ac-dash-ar-fill" style={{ width: `${Math.max(8, (item.count / maxReasonCount) * 100)}%` }} />
                        </div>
                      </div>
                      <strong className="ac-dash-ar-count">{item.count} 次</strong>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Layer 3: Dual-AI Initial Comparison */}
          <section
            ref={dualPanelRef}
            className={`panel ac-dash-dual-panel${displayMode === "dual" ? " is-highlighted" : ""}`}
            aria-label="雙 AI 首評對照與分歧清單"
          >
            <div className="section-heading">
              <div>
                <p className="eyebrow">LAYER 3 · DUAL-AI INITIAL COMPARISON</p>
                <h2>ChatGPT vs Gemini 首次評估一致度與分歧清單</h2>
                <p>僅比較雙方皆完成首次評估（v1）的共同牌位；點選任一分歧列可直接進入題組詳情頁覆核。</p>
              </div>
            </div>

            <div className="ac-dash-dual-kpis">
              <div className="ac-dash-dual-card">
                <span>共同首評牌位</span>
                <strong>{report.dualAi.sharedSlotCount} 題</strong>
              </div>
              <div className="ac-dash-dual-card">
                <span>完全一致率</span>
                <strong className="is-emerald">
                  {report.dualAi.sharedSlotCount === 0
                    ? "不適用"
                    : `${formatAcPercentage(report.dualAi.exactMatchRatePct)}（${report.dualAi.exactMatchCount} / ${report.dualAi.sharedSlotCount}）`}
                </strong>
              </div>
              <div className="ac-dash-dual-card">
                <span>待覆核分歧數</span>
                <strong className="is-amber">{report.dualAi.divergentRows.length} 題</strong>
              </div>
            </div>

            {report.dualAi.sharedSlotCount === 0 ? (
              <p className="ac-dash-empty-note">
                目前範圍內尚無 ChatGPT 與 Gemini 同時完成首次評估的共同牌位；於詳情頁匯入另一 AI 的首評後即可自動對照。
              </p>
            ) : report.dualAi.divergentRows.length === 0 ? (
              <p className="ac-dash-empty-note">目前全部 {report.dualAi.sharedSlotCount} 個共同首評牌位皆完全一致，無分歧項目。</p>
            ) : (
              <div className="records-preview-table-wrap">
                <table className="ac-dash-dual-table">
                  <thead>
                    <tr>
                      <th>觀測編號 / 題序</th>
                      <th>功能位 · 牌卡</th>
                      <th>ChatGPT 首評</th>
                      <th>Gemini 首評</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.dualAi.divergentRows.map((row) => (
                      <tr key={`${row.archiveSetId ?? "main"}::${row.recordId}`}>
                        <td>
                          <strong>{row.groupId}</strong> · Q{row.questionOrder || "?"}
                          <small className="ac-dash-table-sub">{row.groupTitle}</small>
                        </td>
                        <td>{row.functionalRole} · {row.cardName}{row.orientationLabel}</td>
                        <td><span className={`ac-code-pill is-${row.chatgptCode.toLowerCase()}`}>{row.chatgptCode}</span></td>
                        <td><span className={`ac-code-pill is-${row.geminiCode.toLowerCase()}`}>{row.geminiCode}</span></td>
                        <td>
                          <a
                            className="compact-button secondary-button button-link"
                            href={buildRecordDetailHash(row.groupId, "#/analytics/ac")}
                          >
                            查看題組
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
