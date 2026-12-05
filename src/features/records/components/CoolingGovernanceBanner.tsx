import { useState } from "react";
import type { CoolingGovernanceReport } from "../logic/coolingGovernance";

type Props = {
  report: CoolingGovernanceReport | null;
};

export function CoolingGovernanceBanner({ report }: Props) {
  const [collapsed, setCollapsed] = useState(false);

  if (!report || !report.hasSignals) {
    return null;
  }

  return (
    <aside
      className={`cooling-governance-banner${collapsed ? " is-collapsed" : ""}`}
      role="status"
      aria-live="polite"
      aria-label="高密度重複抽牌冷卻治理提醒"
    >
      <div className="cooling-governance-head">
        <div className="cooling-governance-title-group">
          <span className="cooling-governance-badge">冷卻治理提醒</span>
          <div className="cooling-governance-pills">
            {report.signals.map((signal) => (
              <span key={signal.code} className="cooling-governance-pill">
                {signal.label}
              </span>
            ))}
          </div>
        </div>
        <button
          type="button"
          className="cooling-governance-toggle"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((current) => !current)}
        >
          {collapsed ? `展開（${report.signals.length}）` : "收合"}
        </button>
      </div>

      {!collapsed ? (
        <div className="cooling-governance-body">
          <ul className="cooling-governance-list">
            {report.signals.map((signal) => {
              const firstRelatedId = signal.relatedGroupIds[0];
              return (
                <li key={signal.code}>
                  <span>{signal.message}</span>
                  {firstRelatedId && signal.code !== "daily_high_density" ? (
                    <a
                      className="cooling-governance-link"
                      href={`#/records/detail?groupId=${encodeURIComponent(firstRelatedId)}`}
                    >
                      查看該筆紀錄
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <p className="cooling-governance-footnote">
            此為溫和提醒，不會封鎖儲存；若確認屬於必要新觀測，仍可直接按下「確認儲存」。
          </p>
        </div>
      ) : null}
    </aside>
  );
}
