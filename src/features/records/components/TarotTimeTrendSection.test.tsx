import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import type { ParsedTarotRecord } from "../types/tarotRecord";
import { TarotTimeTrendSection } from "./TarotTimeTrendSection";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeRecord(id: string, groupId: string, date: string, cardName: string): ParsedTarotRecord {
  return {
    id,
    groupId,
    observationDate: date,
    observationTime: "10:00",
    observationDateTime: `${date} 10:00`,
    groupTitle: "測試",
    questionOrder: 1,
    questionText: "測試題",
    cardName,
    normalizedCardName: cardName,
    arcanaType: "major",
    suit: "major",
    rank: "1",
    orientation: "upright",
    orientationLabel: "正位",
    createdAt: `${date}T02:00:00.000Z`,
  };
}

describe("TarotTimeTrendSection", () => {
  it("defaults to auto-fit heatmap matrix and supports switching to spotlight line view", () => {
    const records = [
      makeRecord("r1", "G1", "2026-12-01", "戀人"),
      makeRecord("r2", "G2", "2026-12-03", "戀人"),
      makeRecord("r3", "G3", "2026-12-04", "節制"),
      makeRecord("r4", "G4", "2026-12-04", "節制"),
    ];

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      act(() => {
        root.render(<TarotTimeTrendSection records={records} />);
      });

      expect(container.querySelector("table.trend-heatmap-table")).not.toBeNull();
      expect(container.querySelector("svg.records-time-trend-chart")).toBeNull();
      expect(container.textContent).toContain("最近 3 個有紀錄日");

      // Spotlight first legend card
      const firstPill = container.querySelector("button.trend-legend-pill") as HTMLButtonElement | null;
      act(() => {
        firstPill?.click();
      });
      expect(firstPill?.getAttribute("aria-pressed")).toBe("true");
      expect(container.textContent).toContain("顯示全部");

      // Switch to line view
      const tabs = container.querySelectorAll("button.obs-cmp-tab-btn");
      const lineTab = tabs[1] as HTMLButtonElement | undefined;
      act(() => {
        lineTab?.click();
      });
      expect(container.querySelector("svg.records-time-trend-chart")).not.toBeNull();
      expect(container.querySelector("table.trend-heatmap-table")).toBeNull();
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });
});
