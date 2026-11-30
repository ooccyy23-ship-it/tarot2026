import { describe, expect, it } from "vitest";
import { buildTimeAnalysisDraftText } from "./buildTimeAnalysisDraft";
import { parseTimeAnalysisText } from "./parseTimeAnalysis";

const SAMPLE_PREFILL = {
  observationDate: "2026-12-01",
  drawTime: "21:30",
  cards: [
    { position: 1, cardName: "月亮", orientationLabel: "逆位" as const },
    { position: 2, cardName: "權杖3", orientationLabel: "正位" as const },
    { position: 3, cardName: "聖杯騎士", orientationLabel: "正位" as const },
    { position: 4, cardName: "權杖2", orientationLabel: "逆位" as const },
    { position: 5, cardName: "星幣6", orientationLabel: "正位" as const },
  ],
};

describe("buildTimeAnalysisDraftText", () => {
  it("builds a zero-error continuous 3-window + 2-reserve template that parses cleanly", () => {
    const text = buildTimeAnalysisDraftText(SAMPLE_PREFILL, "three_30d_plus_2_reserve");
    const parsed = parseTimeAnalysisText(text);
    expect(parsed.issues.filter((i) => i.severity === "error")).toHaveLength(0);
    expect(parsed.windowContinuity).toBe("continuous");
    expect(parsed.record?.windows).toHaveLength(3);
    expect(parsed.record?.reserveCards).toHaveLength(2);
    expect(parsed.record?.windows[0]).toMatchObject({ startDate: "2026-12-02", endDate: "2026-12-31" });
    expect(parsed.record?.windows[1]).toMatchObject({ startDate: "2027-01-01", endDate: "2027-01-30" });
    expect(parsed.record?.windows[2]).toMatchObject({ startDate: "2027-01-31", endDate: "2027-03-01" });
  });

  it("builds a zero-error 4-window (15d) + summary template and 5-window (14d) template", () => {
    const four = parseTimeAnalysisText(buildTimeAnalysisDraftText(SAMPLE_PREFILL, "four_15d_plus_summary"));
    expect(four.issues.filter((i) => i.severity === "error")).toHaveLength(0);
    expect(four.windowContinuity).toBe("continuous");
    expect(four.record?.windows).toHaveLength(5);
    expect(four.record?.windows[0]).toMatchObject({ startDate: "2026-12-02", endDate: "2026-12-16" });
    expect(four.record?.windows[4].startDate).toBeUndefined();

    const five = parseTimeAnalysisText(buildTimeAnalysisDraftText(SAMPLE_PREFILL, "five_14d"));
    expect(five.issues.filter((i) => i.severity === "error")).toHaveLength(0);
    expect(five.windowContinuity).toBe("continuous");
    expect(five.record?.windows).toHaveLength(5);
    expect(five.record?.reserveCards).toHaveLength(0);

    const cond = parseTimeAnalysisText(buildTimeAnalysisDraftText(SAMPLE_PREFILL, "five_condition"));
    expect(cond.issues.filter((i) => i.severity === "error")).toHaveLength(0);
    expect(cond.record?.spreadType).toBe("five_condition");
  });
});
