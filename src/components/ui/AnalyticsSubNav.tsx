export type AnalyticsSubTabId =
  | "overview"
  | "cross-era"
  | "cooccurrence"
  | "trends"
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
  { id: "ac", href: "#/analytics/ac", icon: "✓", label: "AC 涵蓋" },
];

export function AnalyticsSubNav({ active }: { active: AnalyticsSubTabId }) {
  return (
    <nav className="analytics-sub-nav" role="tablist" aria-label="切換統計分析子分頁">
      {SUB_TABS.map((tab) => {
        const isActive = tab.id === active;
        return (
          <a
            key={tab.id}
            className={`analytics-sub-tab${isActive ? " is-active" : ""}`}
            href={tab.href}
            role="tab"
            aria-selected={isActive}
          >
            <span className="analytics-sub-tab-icon" aria-hidden="true">{tab.icon}</span>
            <span>{tab.label}</span>
          </a>
        );
      })}
    </nav>
  );
}
