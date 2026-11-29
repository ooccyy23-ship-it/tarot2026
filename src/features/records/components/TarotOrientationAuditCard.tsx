import { useMemo } from "react";
import { loadRngAuditSummary } from "../../draw/storage/rngAuditStorage";
import { calculateOrientationFairness, type OrientationFairnessStatus } from "../logic/orientationFairness";
import type { ParsedTarotRecord } from "../types/tarotRecord";

const STATUS_LABELS: Record<OrientationFairnessStatus, string> = {
  insufficient: "樣本數較少（< 20）",
  normal: "落在 50/50 合理隨機範圍",
  watch: "輕度偏移（值得持續觀察）",
  notable: "顯著偏移（建議核對來源與流程）",
};

function formatPValue(value: number): string {
  if (value < 0.0001) return "< 0.0001";
  return value.toFixed(4);
}

export function TarotOrientationAuditCard({ records }: { records: ParsedTarotRecord[] }) {
  const fairness = useMemo(() => calculateOrientationFairness(records), [records]);
  const rngAudit = useMemo(() => loadRngAuditSummary(), [records.length]);

  return (
    <article className="records-chart-card records-chart-wide records-orientation-audit-card" aria-labelledby="orientation-audit-title">
      <header className="records-structure-header">
        <div>
          <h3 id="orientation-audit-title">正逆位公平性與抽樣稽核</h3>
          <p className="records-structure-note">以公平硬幣 50% / 50% 雙尾二項檢定檢查已存檔紀錄，並對照本機原始 RNG 抽樣紀錄。</p>
        </div>
        <span className={`orientation-audit-badge is-${fairness.status}`}>{STATUS_LABELS[fairness.status]}</span>
      </header>

      <div className="orientation-audit-metrics">
        <div>
          <span>雙尾檢定 p 值</span>
          <strong>{formatPValue(fairness.twoSidedPValue)}</strong>
          <small>z = {fairness.zScore > 0 ? `+${fairness.zScore.toFixed(2)}` : fairness.zScore.toFixed(2)}</small>
        </div>
        <div>
          <span>正位 95% 信賴區間</span>
          <strong>{fairness.ci95Low.toFixed(1)}% – {fairness.ci95High.toFixed(1)}%</strong>
          <small>理論基準 50.0%</small>
        </div>
        <div>
          <span>本機原始 RNG 抽樣</span>
          <strong>{rngAudit.total} 次</strong>
          <small>
            {rngAudit.total > 0
              ? `正 ${rngAudit.upright}（${rngAudit.uprightRate.toFixed(1)}%）／逆 ${rngAudit.reversed}（${rngAudit.reversedRate.toFixed(1)}%）`
              : "啟用後每次抽牌鎖定自動累計"}
          </small>
        </div>
      </div>

      <div className="orientation-audit-grid">
        <section aria-label="各位置正逆位分布">
          <h4>各位置正逆位分布（第 1～5 張）</h4>
          <table className="orientation-audit-table">
            <thead>
              <tr>
                <th>位置</th>
                <th>正位</th>
                <th>逆位</th>
                <th>正位率</th>
                <th>本機原始 RNG</th>
              </tr>
            </thead>
            <tbody>
              {fairness.byPosition.map((row) => {
                const rngPos = rngAudit.byPosition.find((item) => item.position === row.position);
                const rngRate = rngPos && rngPos.total > 0
                  ? `${((rngPos.upright / rngPos.total) * 100).toFixed(1)}%（${rngPos.upright}/${rngPos.total}）`
                  : "—";
                return (
                  <tr key={row.position}>
                    <td>第 {row.position} 張</td>
                    <td>{row.uprightCount}</td>
                    <td>{row.reversedCount}</td>
                    <td><strong>{row.total > 0 ? `${row.uprightPercentage.toFixed(1)}%` : "—"}</strong></td>
                    <td>{rngRate}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section aria-label="依資料來源正逆位對照">
          <h4>依資料來源對照</h4>
          {fairness.byImportSource.length === 0 ? (
            <p className="records-structure-note">目前範圍內尚無資料。</p>
          ) : (
            <table className="orientation-audit-table">
              <thead>
                <tr>
                  <th>來源</th>
                  <th>總張數</th>
                  <th>正位</th>
                  <th>逆位</th>
                  <th>正位率</th>
                </tr>
              </thead>
              <tbody>
                {fairness.byImportSource.map((item) => (
                  <tr key={item.source}>
                    <td>{item.label}</td>
                    <td>{item.total}</td>
                    <td>{item.uprightCount}</td>
                    <td>{item.reversedCount}</td>
                    <td><strong>{item.uprightPercentage.toFixed(1)}%</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="records-structure-note">
            五抽已啟用盲抽延遲揭露（五張全鎖定才顯示正逆位）；本機原始 RNG 抽樣包含未存檔或重抽的結果，便於長期核對。
          </p>
        </section>
      </div>
    </article>
  );
}
