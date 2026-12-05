import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import type { ParsedTarotRecord } from "../types/tarotRecord";
import { TarotObservationTypeComparison } from "./TarotObservationTypeComparison";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeRecord(
  id: string,
  groupId: string,
  recordType: "questioned" | "open_observation",
  cardName: string,
  orientation: "upright" | "reversed" = "upright",
): ParsedTarotRecord {
  return {
    id,
    groupId,
    observationDate: "2026-12-04",
    observationTime: "10:00",
    observationDateTime: "2026-12-04 10:00",
    groupTitle: recordType === "open_observation" ? "無題觀測" : "題組測試",
    recordType,
    questionOrder: 1,
    questionText: "測試題目",
    cardName,
    normalizedCardName: cardName,
    arcanaType: cardName === "戀人" || cardName === "死神" ? "major" : "minor",
    suit: cardName === "戀人" || cardName === "死神" ? "major" : "pentacles",
    rank: "1",
    orientation,
    orientationLabel: orientation === "upright" ? "正位" : "逆位",
    createdAt: "2026-12-04T02:00:00.000Z",
  };
}

describe("TarotObservationTypeComparison", () => {
  it("renders structural comparison, small-sample notice, top focus cards, and collapses full table by default", () => {
    const records: ParsedTarotRecord[] = [
      makeRecord("q1", "GQ1", "questioned", "戀人", "upright"),
      makeRecord("q2", "GQ1", "questioned", "戀人", "reversed"),
      makeRecord("q3", "GQ2", "questioned", "星幣皇后", "upright"),
      makeRecord("q4", "GQ2", "questioned", "死神", "upright"),
      makeRecord("o1", "GO1", "open_observation", "戀人", "reversed"),
    ];

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      act(() => {
        root.render(<TarotObservationTypeComparison records={records} />);
      });

      expect(container.textContent).toContain("觀測類型比較（帶問題 vs 無題對照）");
      expect(container.textContent).toContain("目前無題觀測樣本偏少");
      expect(container.textContent).toContain("一、整體結構對照");
      expect(container.textContent).toContain("二、單牌差異焦點");
      expect(container.querySelector("table.observation-type-comparison-table")).toBeNull();

      const toggle = container.querySelector("button.obs-cmp-detail-toggle") as HTMLButtonElement | null;
      expect(toggle).not.toBeNull();
      expect(toggle?.getAttribute("aria-expanded")).toBe("false");

      act(() => {
        toggle?.click();
      });

      expect(container.querySelector("table.observation-type-comparison-table")).not.toBeNull();
      expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });
});
