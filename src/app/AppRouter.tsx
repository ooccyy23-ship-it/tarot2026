import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { DashboardPage } from "../pages/DashboardPage";
import { AppLayout } from "./AppLayout";
import { NetworkStatusNotice } from "../components/NetworkStatusNotice";
import { SwUpdatePrompt } from "../components/SwUpdatePrompt";

const DrawToolPage = lazy(() => import("../App"));
const TarotAnalysisPage = lazy(() => import("../pages/TarotAnalysisPage").then((module) => ({ default: module.TarotAnalysisPage })));
const CrossEraComparisonPage = lazy(() => import("../pages/CrossEraComparisonPage").then((module) => ({ default: module.CrossEraComparisonPage })));
const AnswerCoverageAnalyticsPage = lazy(() => import("../pages/AnswerCoverageAnalyticsPage").then((module) => ({ default: module.AnswerCoverageAnalyticsPage })));
const TarotCooccurrencePage = lazy(() => import("../pages/TarotCooccurrencePage").then((module) => ({ default: module.TarotCooccurrencePage })));
const DailyTarotStatisticsPage = lazy(() => import("../pages/DailyTarotStatisticsPage").then((module) => ({ default: module.DailyTarotStatisticsPage })));
const TarotRecordImportPage = lazy(() => import("../pages/TarotRecordImportPage").then((module) => ({ default: module.TarotRecordImportPage })));
const TarotRecordsPage = lazy(() => import("../pages/TarotRecordsPage").then((module) => ({ default: module.TarotRecordsPage })));
const TarotRecordDetailPage = lazy(() => import("../pages/TarotRecordDetailPage").then((module) => ({ default: module.TarotRecordDetailPage })));
const TarotTrendAnalysisPage = lazy(() => import("../pages/TarotTrendAnalysisPage").then((module) => ({ default: module.TarotTrendAnalysisPage })));
const TimeAnalysisPage = lazy(() => import("../pages/TimeAnalysisPage").then((module) => ({ default: module.TimeAnalysisPage })));
const TreeOfLifePage = lazy(() => import("../pages/TreeOfLifePage").then((module) => ({ default: module.TreeOfLifePage })));

const routes = ["/", "/draw", "/open-observation", "/import", "/records", "/records/detail", "/analytics", "/analytics/cross-era", "/analytics/ac", "/analytics/daily", "/cooccurrence", "/trends", "/time-analysis", "/tree-of-life"] as const;
export type AppRoute = (typeof routes)[number];

function getRoute(): string {
  const path = (window.location.hash.replace(/^#/, "") || "/").split("?")[0];
  if (routes.includes(path as AppRoute)) return path;
  return "/";
}

function RouteLoadingFallback() {
  return (
    <main className="content-page">
      <section className="panel records-placeholder" aria-live="polite">
        <strong>正在載入頁面…</strong>
      </section>
    </main>
  );
}

export function AppRouter() {
  const [route, setRoute] = useState(getRoute);
  const routeRef = useRef(route);

  useEffect(() => {
    const handleHashChange = () => {
      const nextRoute = getRoute();
      if (nextRoute === routeRef.current) return;
      const navigationEvent = new CustomEvent("tarot:before-route-change", {
        cancelable: true,
        detail: { from: routeRef.current, to: nextRoute },
      });
      if (!window.dispatchEvent(navigationEvent)) {
        window.history.replaceState(null, "", `#${routeRef.current}`);
        return;
      }
      routeRef.current = nextRoute;
      setRoute(nextRoute);
      if (nextRoute !== "/records" && !window.location.hash.includes("?focus=")) {
        window.scrollTo({ top: 0, behavior: "auto" });
      }
    };
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  let page;
  switch (route) {
    case "/analytics/daily":
      page = <DailyTarotStatisticsPage />;
      break;
    case "/analytics/cross-era":
      page = <CrossEraComparisonPage />;
      break;
    case "/analytics/ac":
      page = <AnswerCoverageAnalyticsPage />;
      break;
    case "/import":
      page = <TarotRecordImportPage />;
      break;
    case "/analytics":
      page = <TarotAnalysisPage />;
      break;
    case "/cooccurrence":
      page = <TarotCooccurrencePage />;
      break;
    case "/trends":
      page = <TarotTrendAnalysisPage />;
      break;
    case "/time-analysis":
      page = <TimeAnalysisPage />;
      break;
    case "/tree-of-life":
      page = <TreeOfLifePage />;
      break;
    case "/records":
      page = <TarotRecordsPage />;
      break;
    case "/records/detail":
      page = <TarotRecordDetailPage />;
      break;
    case "/draw":
      page = <DrawToolPage />;
      break;
    case "/open-observation":
      page = <DrawToolPage />;
      break;
    default:
      page = <DashboardPage />;
  }

  return (
    <AppLayout currentRoute={route}>
      <SwUpdatePrompt />
      <NetworkStatusNotice />
      <Suspense fallback={<RouteLoadingFallback />}>{page}</Suspense>
    </AppLayout>
  );
}
