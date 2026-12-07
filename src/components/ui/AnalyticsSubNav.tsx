import { useEffect, useState } from "react";
import {
  DUE_TIME_ANALYSIS_EVENT,
  readStoredDueTimeAnalysisCount,
} from "../../features/timeAnalysis/storage/timeAnalysisBadgeStore";

export type AnalyticsSubTabId =
  | "overview"
  | "cross-era"
  | "cooccurrence"
  | "trends"
  | "time-analysis"
  | "ac";

const SUB_TABS: ReadonlyArray<{
  id: AnalyticsSubTabId;
  href: string;
  icon: string;
  label: string;
}> = [
  { id: "overview", href: "#/analytics", icon: "◈", label: "統計總覽" },
  { id: "cross-era", href: "#/analytics/cross-era", icon: "⊞", label: "跨紀元對照" },
  { id: "cooccurrence", href: "#/cooccurrence", icon: "◎", label: "共現分析" },
  { id: "trends", href: "#/trends", icon: "∿", label: "趨勢分析" },
  { id: "time-analysis", href: "#/time-analysis", icon: "◷", label: "時間分析" },
  { id: "ac", href: "#/analytics/ac", icon: "✓", label: "AC 涵蓋" },
];

export function AnalyticsSubNav({ active }: { active: AnalyticsSubTabId }) {
  const [dueTimeWindows, setDueTimeWindows] = useState<number>(() => readStoredDueTimeAnalysisCount());

  useEffect(() => {
    const handleDueEvent = (event: Event) => {
      const custom = event as CustomEvent<number>;
      if (typeof custom.detail === "number") {
        setDueTimeWindows(custom.detail);
      } else {
        setDueTimeWindows(readStoredDueTimeAnalysisCount());
      }
    };
    const handleStorage = () => setDueTimeWindows(readStoredDueTimeAnalysisCount());
    window.addEventListener(DUE_TIME_ANALYSIS_EVENT, handleDueEvent);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(DUE_TIME_ANALYSIS_EVENT, handleDueEvent);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  return (
    <nav className="analytics-sub-nav" role="tablist" aria-label="切換統計分析子分頁">
      {SUB_TABS.map((tab) => {
        const isActive = tab.id === active;
        const showDueBadge = tab.id === "time-analysis" && dueTimeWindows > 0;
        return (
          <a
            key={tab.id}
            className={`analytics-sub-tab${isActive ? " is-active" : ""}`}
            href={tab.href}
            role="tab"
            aria-selected={isActive}
            title={showDueBadge ? `有 ${dueTimeWindows} 個時間窗口已到期等待檢核` : undefined}
          >
            <span className="analytics-sub-tab-icon" aria-hidden="true">{tab.icon}</span>
            <span>{tab.label}</span>
            {showDueBadge ? (
              <span className="nav-due-badge" aria-label={`${dueTimeWindows} 個待檢核窗口`}>
                {dueTimeWindows > 9 ? "9+" : dueTimeWindows}
              </span>
            ) : null}
          </a>
        );
      })}
    </nav>
  );
}
