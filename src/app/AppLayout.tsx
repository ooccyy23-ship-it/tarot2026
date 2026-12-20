import { useEffect, useState, type ReactNode } from "react";
import { AuthStatus } from "../features/auth/components/AuthStatus";
import { HfBrandMark } from "../components/ui/HfBrandMark";
import {
  DUE_TIME_ANALYSIS_EVENT,
  readStoredDueTimeAnalysisCount,
} from "../features/timeAnalysis/storage/timeAnalysisBadgeStore";
import type { AppRoute } from "./AppRouter";

const navigation: Array<{ route: AppRoute; label: string }> = [
  { route: "/draw", label: "抽牌工具" },
  { route: "/import", label: "紀錄匯入" },
  { route: "/records", label: "抽牌資料庫" },
  { route: "/time-analysis", label: "時間分析" },
  { route: "/tree-of-life", label: "生命之樹" },
  { route: "/analytics", label: "統計分析" },
];

const mobileBottomTabs: Array<{ route: AppRoute; label: string; icon: string }> = [
  { route: "/draw", label: "抽牌", icon: "✦" },
  { route: "/records", label: "資料庫", icon: "▤" },
  { route: "/time-analysis", label: "時間", icon: "◷" },
  { route: "/tree-of-life", label: "生命之樹", icon: "✿" },
  { route: "/analytics", label: "統計", icon: "◈" },
];

const ANALYTICS_GROUP_ROUTES = new Set<string>([
  "/analytics",
  "/cooccurrence",
  "/trends",
]);

const routeTitles: Record<string, string> = {
  "/": "首頁總覽",
  "/draw": "抽牌工具",
  "/open-observation": "抽牌工具",
  "/import": "紀錄匯入",
  "/records": "抽牌資料庫",
  "/records/detail": "紀錄詳情",
  "/analytics": "統計分析",
  "/analytics/cross-era": "跨紀元並排對照",
  "/analytics/ac": "AC 回答涵蓋分析",
  "/analytics/daily": "每日統計",
  "/cooccurrence": "共現分析",
  "/trends": "趨勢分析",
  "/time-analysis": "時間分析",
  "/tree-of-life": "卡巴拉生命之樹",
};

export function AppLayout({ currentRoute, children }: { currentRoute: string; children: ReactNode }) {
  const activeRoute = currentRoute;
  const [dueTimeWindows, setDueTimeWindows] = useState<number>(() => readStoredDueTimeAnalysisCount());

  useEffect(() => {
    const pageTitle = routeTitles[activeRoute] ?? "塔羅研究系統";
    document.title = `${pageTitle}｜Tarot 2026`;
  }, [activeRoute]);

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
    <div className="site-shell">
      <header className="site-header">
        <a className="brand" href="#/" aria-label="Tarot Validation System 首頁">
          <span className="brand-mark" aria-hidden="true"><HfBrandMark size={28} /></span>
          <span className="brand-wordmark">
            <strong className="brand-en-title">Tarot Validation System</strong>
            <small className="brand-zh-justify" aria-label="塔羅抽牌與研究資料系統">
              {[..."塔羅抽牌與研究資料系統"].map((char, index) => (
                <span key={index} aria-hidden="true">{char}</span>
              ))}
            </small>
          </span>
        </a>
        <div className="header-controls">
          <nav className="top-nav" aria-label="主要導覽">
            {navigation.map((item) => {
              const isActive = activeRoute === item.route
                || (item.route === "/draw" && activeRoute === "/open-observation")
                || (item.route === "/analytics" && (activeRoute.startsWith("/analytics/") || ANALYTICS_GROUP_ROUTES.has(activeRoute)))
                || (item.route === "/records" && activeRoute.startsWith("/records/"));
              const showDueBadge = item.route === "/time-analysis" && dueTimeWindows > 0;
              return (
                <a
                  key={item.route}
                  className={isActive ? "is-active" : ""}
                  href={`#${item.route}`}
                  aria-current={isActive ? "page" : undefined}
                  title={showDueBadge ? `有 ${dueTimeWindows} 個時間窗口已到期等待檢核` : undefined}
                >
                  <span>{item.label}</span>
                  {showDueBadge ? (
                    <span className="nav-due-badge" aria-label={`${dueTimeWindows} 個待檢核窗口`}>
                      {dueTimeWindows > 9 ? "9+" : dueTimeWindows}
                    </span>
                  ) : null}
                </a>
              );
            })}
          </nav>
          <a
            className={`mobile-import-pill${activeRoute === "/import" ? " is-active" : ""}`}
            href="#/import"
            aria-current={activeRoute === "/import" ? "page" : undefined}
          >
            ＋ 匯入
          </a>
          <AuthStatus />
        </div>
      </header>
      <div className="page-container">{children}</div>
      <nav className="mobile-bottom-tabbar" aria-label="行動版底部主導覽">
        {mobileBottomTabs.map((item) => {
          const isActive = activeRoute === item.route
            || (item.route === "/draw" && activeRoute === "/open-observation")
            || (item.route === "/analytics" && (activeRoute.startsWith("/analytics/") || ANALYTICS_GROUP_ROUTES.has(activeRoute)))
            || (item.route === "/records" && activeRoute.startsWith("/records/"));
          const showDueBadge = item.route === "/time-analysis" && dueTimeWindows > 0;
          return (
            <a
              key={`mob-${item.route}`}
              className={`mobile-tab-item${isActive ? " is-active" : ""}`}
              href={`#${item.route}`}
              aria-current={isActive ? "page" : undefined}
            >
              <span className="mobile-tab-icon" aria-hidden="true">{item.icon}</span>
              <span className="mobile-tab-label">{item.label}</span>
              {showDueBadge ? (
                <span className="mobile-tab-badge" aria-label={`${dueTimeWindows} 個待檢核窗口`}>
                  {dueTimeWindows > 9 ? "9+" : dueTimeWindows}
                </span>
              ) : null}
            </a>
          );
        })}
      </nav>
    </div>
  );
}
