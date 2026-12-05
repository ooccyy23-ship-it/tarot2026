import { useEffect, useMemo, useState } from "react";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import {
  buildCrossEraComparison,
  formatCrossEraComparisonMeta,
  type EraDatasetInput,
  type UniformityStatus,
} from "../logic/crossEraComparison";
import { filterFirestoreRecordsByEra, formatDisplayEraLabel } from "../logic/eraFilter";
import {
  fetchAllImportedArchiveRecords,
  getAllCachedImportedArchiveRecords,
} from "../storage/archiveService";
import type { ArchiveSettings } from "../types/archive";

type CrossEraComparisonSectionProps = {
  firestoreRecords: ParsedTarotRecord[];
  settings: ArchiveSettings;
  standalone?: boolean;
};

const UNIFORMITY_LABELS: Record<UniformityStatus, string> = {
  insufficient: "樣本累積中（< 156 張）",
  uniform: "均勻合理（p ≥ 0.05）",
  mild_skew: "輕度偏態（p < 0.05）",
  skewed: "顯著不均（p < 0.005）",
};

function formatPValue(p: number): string {
  if (p < 0.0001) return "< 0.0001";
  return p.toFixed(4);
}

function formatDateSpan(from: string, to: string): string {
  if (!from && !to) return "尚無紀錄";
  return `${from.replace(/-/g, "/")} – ${to.replace(/-/g, "/")}`;
}

export function CrossEraComparisonSection({
  firestoreRecords,
  settings,
  standalone = false,
}: CrossEraComparisonSectionProps) {
  const [expanded, setExpanded] = useState(standalone);
  const [importedBySetId, setImportedBySetId] = useState<Record<string, ParsedTarotRecord[]>>(
    () => getAllCachedImportedArchiveRecords(),
  );
  const [loadingSets, setLoadingSets] = useState(false);
  const [loadError, setLoadError] = useState("");

  const hasMultipleEras = settings.cutoffEnabled || settings.archivedSets.length > 0;

  useEffect(() => {
    if (!expanded || settings.archivedSets.length === 0) return;
    const cached = getAllCachedImportedArchiveRecords();
    const missing = settings.archivedSets.filter((meta) => !cached[meta.id]);
    if (missing.length === 0) {
      setImportedBySetId(cached);
      return;
    }
    let active = true;
    setLoadingSets(true);
    setLoadError("");
    void fetchAllImportedArchiveRecords(missing)
      .then((loaded) => {
        if (active) setImportedBySetId({ ...cached, ...loaded });
      })
      .catch((reason) => {
        if (active) setLoadError(reason instanceof Error ? reason.message : "無法載入歷史封存集。");
      })
      .finally(() => {
        if (active) setLoadingSets(false);
      });
    return () => { active = false; };
  }, [expanded, settings.archivedSets]);

  const datasets = useMemo<EraDatasetInput[]>(() => {
    if (!hasMultipleEras) return [];
    const list: Array<EraDatasetInput & { sortRank: number; dateFrom: string }> = [];

    for (const meta of settings.archivedSets) {
      const displayLabel = formatDisplayEraLabel(meta.label);
      const comparisonMeta = formatCrossEraComparisonMeta({
        id: `archiveSet:${meta.id}`,
        rawLabel: displayLabel,
        dateFrom: meta.dateFrom,
      });
      list.push({
        id: `archiveSet:${meta.id}`,
        label: comparisonMeta.label,
        shortLabel: comparisonMeta.label,
        records: importedBySetId[meta.id] ?? [],
        sortRank: comparisonMeta.sortRank,
        dateFrom: meta.dateFrom,
      });
    }

    if (settings.cutoffEnabled) {
      const legacyDisplay = formatDisplayEraLabel(settings.legacyEraLabel);
      const legacyRecords = filterFirestoreRecordsByEra(firestoreRecords, settings, "legacy_firestore");
      const legacyMeta = formatCrossEraComparisonMeta({
        id: "legacy_firestore",
        rawLabel: legacyDisplay,
        dateFrom: legacyRecords[0]?.observationDate ?? "",
      });
      const activeDisplay = formatDisplayEraLabel(settings.activeEraLabel, "active");
      const activeMeta = formatCrossEraComparisonMeta({
        id: "active",
        rawLabel: activeDisplay,
        dateFrom: settings.activeEraStartDate,
      });
      list.push({
        id: "legacy_firestore",
        label: legacyMeta.label,
        shortLabel: legacyMeta.label,
        records: legacyRecords,
        sortRank: legacyMeta.sortRank,
        dateFrom: settings.legacyCutoffDate,
      });
      list.push({
        id: "active",
        label: activeMeta.label,
        shortLabel: activeMeta.label,
        records: filterFirestoreRecordsByEra(firestoreRecords, settings, "active"),
        sortRank: activeMeta.sortRank,
        dateFrom: settings.activeEraStartDate,
      });
    } else {
      const activeMeta = formatCrossEraComparisonMeta({
        id: "active",
        rawLabel: "本期塔羅觀測資料",
      });
      list.push({
        id: "active",
        label: activeMeta.label,
        shortLabel: activeMeta.label,
        records: firestoreRecords,
        sortRank: activeMeta.sortRank,
        dateFrom: "",
      });
    }

    list.sort((a, b) => (a.sortRank - b.sortRank) || a.dateFrom.localeCompare(b.dateFrom));
    return list.map(({ sortRank: _sortRank, dateFrom: _dateFrom, ...dataset }) => dataset);
  }, [firestoreRecords, hasMultipleEras, importedBySetId, settings]);

  const report = useMemo(() => (
    expanded ? buildCrossEraComparison(datasets) : null
  ), [datasets, expanded]);

  if (!hasMultipleEras) return null;

  return (
    <section
      className={`panel cross-era-panel${standalone ? " is-standalone" : ""}`}
      aria-labelledby={standalone ? undefined : "cross-era-title"}
      aria-label={standalone ? "跨紀元並排對照結果" : undefined}
    >
      {!standalone ? (
        <div className="section-heading cross-era-heading">
          <div>
            <p className="eyebrow">Cross-Era Comparison</p>
            <h2 id="cross-era-title">跨紀元並排對照</h2>
            <p>並排比較各期（封存第 1 期舊公式、第 2 期舊公式、本期塔羅觀測資料等）的均勻度檢定、花色結構、真正跨期核心高頻牌與十大構念走勢。</p>
          </div>
          <button
            type="button"
            className={expanded ? "ghost-button compact-button" : "secondary-button compact-button"}
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? "收合跨期對照" : "展開跨紀元並排對照"}
          </button>
        </div>
      ) : null}

      {!expanded ? null : loadError ? (
        <p className="status-message error" role="alert">{loadError}</p>
      ) : loadingSets ? (
        <div className="records-placeholder" aria-live="polite">
          <strong>正在載入各封存紀元資料以建立跨期對照…</strong>
        </div>
      ) : report ? (
        <div className="cross-era-body">
          {/* 1. 結構與公平性並排表 */}
          <div className="cross-era-block">
            <div className="cross-era-block-head">
              <h3>一、各期規模、正逆位與 78 張牌均勻度檢定</h3>
              <small>理論基準：正位 50.0%、大阿爾克那 28.2%、小牌四花色各 25.0%；78 張牌卡方檢定 p ≥ 0.05 代表接近均勻隨機。</small>
            </div>
            <div className="records-frequency-table-wrap">
              <table className="records-frequency-table cross-era-table">
                <thead>
                  <tr>
                    <th>比較指標</th>
                    {report.eras.map((era) => (
                      <th key={era.id}>
                        <span className="cross-era-col-title">{era.shortLabel}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>時間範圍</th>
                    {report.eras.map((era) => (
                      <td key={era.id}>{formatDateSpan(era.dateFrom, era.dateTo)}</td>
                    ))}
                  </tr>
                  <tr>
                    <th>觀測規模</th>
                    {report.eras.map((era) => (
                      <td key={era.id}>
                        <strong>{era.groupCount} 組</strong> · {era.recordCount} 張（涵蓋 {era.uniqueCardCount}/78 張）
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>正位 ／ 逆位率</th>
                    {report.eras.map((era) => (
                      <td key={era.id}>
                        {era.recordCount === 0 ? "—" : (
                          <>
                            <strong>{era.uprightPercentage.toFixed(1)}%</strong> ／ {era.reversedPercentage.toFixed(1)}%
                            <small className="cross-era-sub">二項 p = {formatPValue(era.orientationPValue)}</small>
                          </>
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>大阿爾克那占比</th>
                    {report.eras.map((era) => (
                      <td key={era.id}>
                        {era.recordCount === 0 ? "—" : (
                          <>
                            <strong>{era.majorPercentage.toFixed(1)}%</strong>
                            <small className="cross-era-sub">
                              基準 28.2%（{(era.majorPercentage - 28.2) >= 0 ? "+" : ""}{(era.majorPercentage - 28.2).toFixed(1)}pp）
                            </small>
                          </>
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>小牌四花色分布</th>
                    {report.eras.map((era) => (
                      <td key={era.id}>
                        {era.recordCount === 0 ? "—" : (
                          <>
                            <span>
                              權 {era.suitPercentages.wands.toFixed(1)}% · 杯 {era.suitPercentages.cups.toFixed(1)}% · 劍 {era.suitPercentages.swords.toFixed(1)}% · 幣 {era.suitPercentages.pentacles.toFixed(1)}%
                            </span>
                            <small className="cross-era-sub">最大偏離 {era.suitMaxDeviationPp.toFixed(1)}pp</small>
                          </>
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>78 張牌均勻度（χ²）</th>
                    {report.eras.map((era) => (
                      <td key={era.id}>
                        {era.recordCount === 0 ? (
                          <span className="cross-era-uniformity-pill is-insufficient">等待 Plan B 累積</span>
                        ) : (
                          <>
                            <span className={`cross-era-uniformity-pill is-${era.uniformityStatus}`}>
                              {UNIFORMITY_LABELS[era.uniformityStatus]}
                            </span>
                            <small className="cross-era-sub">
                              χ² = {era.chiSquare.toFixed(1)}
                              {era.uniformityStatus !== "insufficient" ? ` · p = ${formatPValue(era.uniformityPValue)}` : ""}
                            </small>
                          </>
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>變異係數 CV ／ 最高倍率</th>
                    {report.eras.map((era) => (
                      <td key={era.id}>
                        {era.recordCount === 0 ? "—" : (
                          <>
                            <strong>CV {era.cv.toFixed(2)}</strong>（理論 {era.theoreticalCv.toFixed(2)}）
                            <small className="cross-era-sub">最高頻牌達期望值 {era.maxCardMultiple.toFixed(2)}×</small>
                          </>
                        )}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* 2. 跨期核心高頻牌 */}
          <div className="cross-era-block">
            <div className="cross-era-block-head">
              <h3>二、跨期核心高頻牌（排除單期公式偏差）</h3>
              <small>篩選在所有已有資料的紀元（目前 {report.populatedEraCount} 期）中皆位居前 20 名或高於期望值 1.2× 的反覆出現牌卡。</small>
            </div>
            {report.populatedEraCount < 2 ? (
              <p className="cross-era-empty-note">至少需要 2 個已有抽牌資料的紀元，才會計算跨期核心重疊牌。</p>
            ) : report.coreCards.length === 0 ? (
              <p className="cross-era-empty-note">目前各紀元之間沒有同時位居前 20 名的共同高頻牌，表示牌卡分布高度隨時間或公式而異。</p>
            ) : (
              <div className="cross-era-core-grid">
                {report.coreCards.map((card) => (
                  <article key={card.cardName} className="cross-era-core-card">
                    <div className="cross-era-core-head">
                      <strong>{card.cardName}</strong>
                      <span className="status-chip verified">
                        平均 {card.averageRatio.toFixed(2)}×
                        {card.topTenHits >= 2 ? ` · ${card.topTenHits} 期 Top10` : ""}
                      </span>
                    </div>
                    <ul className="cross-era-core-list">
                      {card.perEra.map((item) => (
                        <li key={item.eraId}>
                          <span>{item.shortLabel}</span>
                          <b>#{item.rank} · {item.share.toFixed(1)}%（{item.count} 次）</b>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            )}
          </div>

          {/* 3. 各期 Top 10 橫幅捲軸並排 */}
          <div className="cross-era-block">
            <div className="cross-era-block-head">
              <h3>三、各紀元 Top 10 高頻牌並排</h3>
              <small>由左至右依序為舊公式時期、新公式時期與本期觀測，可左右滑動橫幅捲軸檢視完整對照。</small>
            </div>
            <div className="cross-era-top-grid" role="region" aria-label="各紀元 Top 10 高頻牌橫幅捲軸">
              {report.eras.map((era) => (
                <article key={era.id} className="cross-era-top-card">
                  <header>
                    <h4>{era.shortLabel}</h4>
                    <small>{era.groupCount} 組 · {era.recordCount} 張</small>
                  </header>
                  {era.topCards.length === 0 ? (
                    <p className="cross-era-empty-note">尚無此紀元抽牌資料。</p>
                  ) : (
                    <ol className="cross-era-top-list">
                      {era.topCards.map((item) => (
                        <li key={item.cardName}>
                          <span><b>{item.rank}.</b> {item.cardName}</span>
                          <em>{item.count} 次（{item.share.toFixed(1)}%）</em>
                        </li>
                      ))}
                    </ol>
                  )}
                </article>
              ))}
            </div>
          </div>

          {/* 4. 十大構念跨期對照 */}
          <div className="cross-era-block">
            <div className="cross-era-block-head">
              <h3>四、十大研究構念跨期占比對照（N-Model）</h3>
              <small>比較各紀元在十大構念上的占比（%）與最新期相較早期之百分點變化（pp）。</small>
            </div>
            <div className="records-frequency-table-wrap">
              <table className="records-frequency-table cross-era-construct-table">
                <thead>
                  <tr>
                    <th>研究構念</th>
                    {report.eras.map((era) => (
                      <th key={era.id}>{era.shortLabel}</th>
                    ))}
                    {report.populatedEraCount >= 2 ? <th>跨期變化</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {report.constructRows.map((row) => (
                    <tr key={row.id}>
                      <th>
                        <span className="cross-era-construct-label">
                          <i style={{ background: row.color }} aria-hidden="true" />
                          {row.label}
                        </span>
                      </th>
                      {report.eras.map((era) => {
                        const share = row.sharesByEra[era.id] ?? 0;
                        return (
                          <td key={era.id}>
                            {era.recordCount === 0 ? "—" : (
                              <div className="cross-era-bar-cell">
                                <span>{share.toFixed(1)}%</span>
                                <div className="cross-era-mini-bar">
                                  <i style={{ width: `${Math.min(100, share * 3.5)}%`, background: row.color }} />
                                </div>
                              </div>
                            )}
                          </td>
                        );
                      })}
                      {report.populatedEraCount >= 2 ? (
                        <td>
                          {row.deltaLatestVsEarliestPp === null ? "—" : (
                            <span className={`cross-era-delta ${row.deltaLatestVsEarliestPp > 1 ? "is-up" : row.deltaLatestVsEarliestPp < -1 ? "is-down" : ""}`}>
                              {row.deltaLatestVsEarliestPp > 0 ? "+" : ""}{row.deltaLatestVsEarliestPp.toFixed(1)}pp
                            </span>
                          )}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
