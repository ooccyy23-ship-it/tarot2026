import { describe, expect, it } from "vitest";
import {
  buildSingleBatchCopyText,
  buildSingleCopyText,
  buildSingleDrawCard,
  calculateFairSingleSequence,
  calculateSingleSequence,
  calculateSingleSequenceByMode,
  formatTimeWithSecondsInput,
  getSingleSequenceIssue,
  parseTimeWithSecondsInput,
} from "./singleDraw";

describe("single-card time sequence", () => {
  it("adds hour and minute when the total is 78 or less", () => {
    expect(calculateSingleSequence(20, 23)).toMatchObject({
      sum: 43,
      sequence: 43,
      formattedSequence: "43",
      usedSubtraction: false,
    });
    expect(calculateSingleSequence(19, 59).sequence).toBe(78);
  });

  it("subtracts hour from minute when the total is greater than 78", () => {
    expect(calculateSingleSequence(23, 59)).toMatchObject({
      sum: 82,
      sequence: 36,
      usedSubtraction: true,
    });
  });

  it("rejects a sequence outside 1 to 78", () => {
    expect(getSingleSequenceIssue(calculateSingleSequence(0, 0))).toContain("1～78");
    expect(getSingleSequenceIssue(calculateSingleSequence(20, 23))).toBeNull();
  });

  it("uses the selected weekday mapping", () => {
    const result = calculateSingleSequence(20, 23);
    const mondayCard = buildSingleDrawCard(result, "monday");
    const tuesdayCard = buildSingleDrawCard(result, "tuesday");

    expect(mondayCard.sequenceValue).toBe(43);
    expect(tuesdayCard.sequenceValue).toBe(43);
    expect(mondayCard.mapping).not.toEqual(tuesdayCard.mapping);
  });

  it("supports deterministic second-precision Plan B single-card draw with 100% validity", () => {
    const first = calculateFairSingleSequence("2026-11-30", 23, 35, 19);
    const repeat = calculateSingleSequenceByMode("fair_datetime", 23, 35, "2026-11-30", 19);

    expect(first).toEqual(repeat);
    expect(first.formulaMode).toBe("fair_datetime");
    expect(first.second).toBe(19);
    expect(first.formattedTime).toBe("23:35:19");
    expect(first.sequence).toBeGreaterThanOrEqual(1);
    expect(first.sequence).toBeLessThanOrEqual(78);
    expect(getSingleSequenceIssue(first)).toBeNull();
  });

  it("produces distinct deterministic seeds across different seconds within the same minute", () => {
    const s1 = calculateFairSingleSequence("2026-11-30", 23, 35, 4);
    const s2 = calculateFairSingleSequence("2026-11-30", 23, 35, 19);
    const s3 = calculateFairSingleSequence("2026-11-30", 23, 35, 41);

    expect(new Set([s1.seedHex, s2.seedHex, s3.seedHex]).size).toBe(3);
    expect(s1.formattedTime).toBe("23:35:04");
    expect(s2.formattedTime).toBe("23:35:19");
    expect(s3.formattedTime).toBe("23:35:41");
  });

  it("preserves exact timestamp-only verification when no collision occurs and falls back deterministically on collision", () => {
    const base = calculateFairSingleSequence("2026-12-07", 22, 32, 8);
    // Excluding unrelated sequences must produce the EXACT same sequence as pure timestamp verification
    const nonColliding = [base.sequence === 1 ? 2 : 1, base.sequence === 78 ? 77 : 78];
    const withUnrelatedExcluded = calculateFairSingleSequence("2026-12-07", 22, 32, 8, nonColliding);
    expect(withUnrelatedExcluded.sequence).toBe(base.sequence);
    expect(withUnrelatedExcluded.seedHex).toBe(base.seedHex);

    // Excluding the primary sequence must deterministically advance without repeating
    const onCollision = calculateFairSingleSequence("2026-12-07", 22, 32, 8, [base.sequence]);
    expect(onCollision.sequence).not.toBe(base.sequence);
    expect(onCollision.seedHex).toBe(base.seedHex);
    expect(onCollision.explanation).toContain("無放回順延");
  });

  it("draws without replacement across all 78 cards when excludedSequences is provided", () => {
    const drawn: number[] = [];
    for (let i = 0; i < 78; i += 1) {
      const minute = Math.floor(i / 60);
      const second = i % 60;
      const result = calculateFairSingleSequence("2026-12-07", 22, minute, second, drawn);
      expect(drawn).not.toContain(result.sequence);
      expect(result.sequence).toBeGreaterThanOrEqual(1);
      expect(result.sequence).toBeLessThanOrEqual(78);
      drawn.push(result.sequence);
    }
    expect(new Set(drawn).size).toBe(78);
  });

  it("formats and parses HH:MM:SS verification timestamps", () => {
    expect(formatTimeWithSecondsInput("233519")).toBe("23:35:19");
    expect(formatTimeWithSecondsInput("23:35:1999")).toBe("23:35:19");
    expect(parseTimeWithSecondsInput("23:35:19")).toEqual({ hour: 23, minute: 35, second: 19 });
    expect(parseTimeWithSecondsInput("24:00:00")).toBeNull();
    expect(parseTimeWithSecondsInput("23:60:00")).toBeNull();
    expect(parseTimeWithSecondsInput("23:35:60")).toBeNull();
    expect(parseTimeWithSecondsInput("23:35")).toBeNull();
  });

  it("formats single and batch copy texts including date, seconds, and seed hash", () => {
    const seq = calculateFairSingleSequence("2026-11-30", 23, 35, 19);
    const card = buildSingleDrawCard(seq, "monday");
    const lockedCard = {
      ...card,
      orientationResult: {
        coinSide: "heads" as const,
        orientation: "upright" as const,
        startedAt: "2026-11-30T15:35:20.000Z",
        stoppedAt: "2026-11-30T15:35:21.000Z",
        durationMs: 1000,
        locked: true,
      },
    };

    const singleText = buildSingleCopyText("23:35:19", "monday", lockedCard, {
      dateKey: "2026-11-30",
      seedHex: seq.seedHex,
      formulaMode: "fair_datetime",
    });
    expect(singleText).toBe(
      `塔羅單抽結果\n抽牌日期：2026/11/30 (星期一)\n抽牌時間：23:35:19\n序號：${card.formattedSequence}｜${card.mapping.cardName}正位`,
    );
    expect(singleText).not.toContain("#");
    expect(singleText).not.toContain("公式模式");

    const batchText = buildSingleBatchCopyText([
      {
        id: "1",
        order: 1,
        dateKey: "2026-11-30",
        drawTime: "23:35:19",
        weekday: "monday",
        formulaMode: "fair_datetime",
        seedHex: seq.seedHex,
        card: lockedCard,
      },
    ]);
    expect(batchText).toBe(
      `塔羅連續單抽結果（共 1 張｜2026/11/30）\n\n1. [23:35:19] 序號${card.formattedSequence}｜${card.mapping.cardName}正位`,
    );
    expect(batchText).not.toContain("星期一");
    expect(batchText).not.toContain("#");
  });
});
