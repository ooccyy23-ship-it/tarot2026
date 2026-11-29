import { useCallback, useEffect, useMemo, useState } from "react";
import {
  fetchCloudRngAuditSummary,
  flushPendingRngAuditToCloud,
  loadPendingRngAuditEntries,
} from "../../draw/storage/rngAuditCloudSync";
import { loadRngAuditSummary, type RngAuditSummary } from "../../draw/storage/rngAuditStorage";
import { calculateOrientationFairness, type OrientationFairnessStatus } from "../logic/orientationFairness";
import type { ParsedTarotRecord } from "../types/tarotRecord";

const STATUS_LABELS: Record<OrientationFairnessStatus, string> = {
  insufficient: "樣本數較少（< 20）",
  normal: "落在 50/50 合理隨機範圍",
  watch: "輕度偏移（值得持續觀察）",
  notable: "顯著偏移（建議核對來源與流程）",
};

type CloudSyncUiState = "loading" | "synced" | "empty" | "rules_required" | "unavailable";

function formatPValue(value: number): string {
  if (value < 0.0001) return "< 0.0001";
  return value.toFixed(4);
}

export function TarotOrientationAuditCard({ records }: { records: ParsedTarotRecord[] }) {
  const fairness = useMemo(() => calculateOrientationFairness(records), [records]);
  const localAudit = useMemo(() => loadRngAuditSummary(), [records.length]);
  const [cloudAudit, setCloudAudit] = useState<RngAuditSummary | null>(null);
  const [cloudState, setCloudState] = useState<CloudSyncUiState>("loading");
  const [pendingCount, setPendingCount] = useState(() => loadPendingRngAuditEntries().length);
  const [syncing, setSyncing] = useState(false);

  const refreshCloudAudit = useCallback(async () => {
    setSyncing(true);
    try {
      const flushResult = await flushPendingRngAuditToCloud();
      setPendingCount(loadPendingRngAuditEntries().length);
      if (flushResult.status === "rules_required") {
        setCloudState("rules_required");
        setCloudAudit(null);
        return;
      }
      const fetched = await fetchCloudRngAuditSummary();
      if (fetched.status === "ready") {
        setCloudAudit(fetched.summary);
        setCloudState("synced");
      } else if (fetched.status === "empty") {
        setCloudAudit(null);
        setCloudState("empty");
      } else if (fetched.status === "rules_required") {
        setCloudAudit(null);
        setCloudState("rules_required");
      } else {
        setCloudAudit(null);
        setCloudState("unavailable");
      }
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    void refreshCloudAudit();
  }, [refreshCloudAudit]);

  const activeRngAudit = cloudAudit ?? localAudit;
  const usingCloud = cloudAudit !== null;

  return (
    <article className="records-chart-card records-chart-wide records-orientation-audit-card" aria-labelledby="orientation-audit-title">
      <header className="records-structure-header">
        <div>
          <h3 id="orientation-audit-title">正逆位公平性與抽樣稽核</h3>
          <p className="records-structure-note">以公平硬幣 50% / 50% 雙尾二項檢定檢查已存檔紀錄，並對照跨裝置雲端／本機原始 RNG 抽樣紀錄。</p>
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
          <span>{usingCloud ? "雲端原始 RNG 抽樣（跨裝置）" : "本機原始 RNG 抽樣"}</span>
          <strong>{activeRngAudit.total} 次</strong>
          <small>
            {activeRngAudit.total > 0
              ? `正 ${activeRngAudit.upright}（${activeRngAudit.uprightRate.toFixed(1)}%）／逆 ${activeRngAudit.reversed}（${activeRngAudit.reversedRate.toFixed(1)}%）`
              : cloudState === "loading"
                ? "正在同步雲端稽核資料…"
                : "啟用後每次抽牌鎖定自動累計"}
          </small>
        </div>
      </div>

      {cloudState === "rules_required" || pendingCount > 0 ? (
        <div className="orientation-audit-sync-bar" role="status">
          <span>
            {cloudState === "rules_required"
              ? `雲端稽核同步尚未啟用（請於 Firebase Console 發布最新版 firestore.rules）；目前改以本機累計顯示${pendingCount > 0 ? `，待補同步 ${pendingCount} 次` : ""}。`
              : `本機尚有 ${pendingCount} 次原始抽樣待同步至雲端。`}
          </span>
          <button className="ghost-button compact-button" type="button" disabled={syncing} onClick={() => void refreshCloudAudit()}>
            {syncing ? "同步中…" : "重新同步"}
          </button>
        </div>
      ) : null}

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
                <th>{usingCloud ? "雲端原始 RNG" : "本機原始 RNG"}</th>
              </tr>
            </thead>
            <tbody>
              {fairness.byPosition.map((row) => {
                const rngPos = activeRngAudit.byPosition.find((item) => item.position === row.position);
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
            五抽已啟用盲抽延遲揭露（五張全鎖定才顯示正逆位）；原始 RNG 抽樣包含未存檔或重抽結果，支援跨裝置雲端累計與離線暫存補傳。
          </p>
        </section>
      </div>
    </article>
  );
}
