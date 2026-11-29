import type { ReactNode } from "react";
import { AuthStatus } from "../features/auth/components/AuthStatus";
import type { AppRoute } from "./AppRouter";

const navigation: Array<{ route: AppRoute; label: string }> = [
  { route: "/draw", label: "抽牌工具" },
  { route: "/open-observation", label: "無題觀測" },
  { route: "/import", label: "紀錄匯入" },
  { route: "/records", label: "抽牌資料庫" },
  { route: "/analytics", label: "統計分析" },
  { route: "/cooccurrence", label: "共現分析" },
  { route: "/trends", label: "趨勢分析" },
  { route: "/time-analysis", label: "時間分析" },
];

export function AppLayout({ currentRoute, children }: { currentRoute: string; children: ReactNode }) {
  const activeRoute = currentRoute;
  return (
    <div className="site-shell">
      <header className="site-header">
        <a className="brand" href="#/" aria-label="Tarot Validation System 首頁">
          <span className="brand-mark" aria-hidden="true">✦</span>
          <span>
            <strong>Tarot Validation System</strong>
            <small>塔羅抽牌與研究資料系統</small>
          </span>
        </a>
        <div className="header-controls">
          <nav className="top-nav" aria-label="主要導覽">
            {navigation.map((item) => (
              <a
                key={item.route}
                className={activeRoute === item.route || (item.route === "/analytics" && activeRoute.startsWith("/analytics/")) || (item.route === "/records" && activeRoute.startsWith("/records/")) ? "is-active" : ""}
                href={`#${item.route}`}
                aria-current={activeRoute === item.route || (item.route === "/analytics" && activeRoute.startsWith("/analytics/")) || (item.route === "/records" && activeRoute.startsWith("/records/")) ? "page" : undefined}
              >
                {item.label}
              </a>
            ))}
          </nav>
          <AuthStatus />
        </div>
      </header>
      <div className="page-container">{children}</div>
    </div>
  );
}
