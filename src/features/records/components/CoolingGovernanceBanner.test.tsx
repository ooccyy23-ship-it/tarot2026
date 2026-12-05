import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CoolingGovernanceReport } from "../logic/coolingGovernance";
import { CoolingGovernanceBanner } from "./CoolingGovernanceBanner";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sampleReport: CoolingGovernanceReport = {
  hasSignals: true,
  observationDate: "2026-12-04",
  sameDayExistingGroupCount: 4,
  projectedDailyCount: 5,
  closestIntervalMinutes: 11,
  signals: [
    {
      code: "daily_high_density",
      label: "單日累計 5 組",
      message: "該日已記錄 4 組，儲存本筆後當日將達 5 組（單日達 5 組以上易形成高密度事件簇）。",
      relatedGroupIds: ["G1", "G2", "G3"],
    },
    {
      code: "short_interval",
      label: "間隔 11 分鐘",
      message: "距離同日既有紀錄「測試主題」（22:28）僅間隔 11 分鐘（小於 15 分鐘冷卻門檻）。",
      relatedGroupIds: ["GRP-20261204-2228"],
    },
  ],
};

describe("CoolingGovernanceBanner", () => {
  it("renders nothing when report is null or has no signals", () => {
    expect(renderToStaticMarkup(<CoolingGovernanceBanner report={null} />)).toBe("");
    expect(
      renderToStaticMarkup(
        <CoolingGovernanceBanner
          report={{
            hasSignals: false,
            observationDate: "2026-12-04",
            sameDayExistingGroupCount: 1,
            projectedDailyCount: 2,
            closestIntervalMinutes: 60,
            signals: [],
          }}
        />,
      ),
    ).toBe("");
  });

  it("displays signals and toggles collapse cleanly without blocking actions", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      act(() => {
        root.render(<CoolingGovernanceBanner report={sampleReport} />);
      });

      expect(container.textContent).toContain("冷卻治理提醒");
      expect(container.textContent).toContain("單日累計 5 組");
      expect(container.textContent).toContain("間隔 11 分鐘");
      expect(container.textContent).toContain("不會封鎖儲存");

      const link = container.querySelector("a.cooling-governance-link");
      expect(link?.getAttribute("href")).toBe("#/records/detail?groupId=GRP-20261204-2228");

      const toggle = container.querySelector("button.cooling-governance-toggle") as HTMLButtonElement | null;
      expect(toggle).not.toBeNull();
      expect(toggle?.textContent).toBe("收合");
      expect(toggle?.getAttribute("aria-expanded")).toBe("true");

      act(() => {
        toggle?.click();
      });

      expect(container.textContent).not.toContain("不會封鎖儲存");
      expect(toggle?.textContent).toBe("展開（2）");
      expect(toggle?.getAttribute("aria-expanded")).toBe("false");

      act(() => {
        toggle?.click();
      });

      expect(container.textContent).toContain("不會封鎖儲存");
      expect(toggle?.textContent).toBe("收合");
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });
});
