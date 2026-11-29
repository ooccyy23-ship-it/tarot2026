import { describe, expect, it } from "vitest";
import {
  generateFairDateTimeSequences,
  generateSequences,
  generateSequencesByMode,
  padTwoDigits,
} from "./generateSequences";
import { validateSequences } from "./validateSequences";

describe("generateSequences", () => {
  it("09:55 should generate 55, 64, 49, 06, 39", () => {
    const result = generateSequences(9, 55);

    expect(result.formattedValues).toEqual({
      s1: "55",
      s2: "64",
      s3: "49",
      s4: "06",
      s5: "39",
    });
  });

  it("leading zeros should be split correctly", () => {
    const result = generateSequences(1, 9);

    expect(result.formattedValues.s1).toBe("09");
    expect(result.formattedValues.s2).toBe("10");
    expect(result.values.s3).toBe(0);
  });

  it("sequence 3 uses absolute difference when the product sum is greater than 78", () => {
    const result = generateSequences(1, 58);

    expect(result.formattedValues).toEqual({
      s1: "58",
      s2: "59",
      s3: "05",
      s4: "63",
      s5: "41",
    });
    expect(result.explanations.s3).toEqual([
      "58 → 5×8＝40",
      "59 → 5×9＝45",
      "40＋45＝85",
      "85大於78",
      "|40－45|＝05",
    ]);
  });

  it("sequence 4 uses addition when s1 + s3 is less than or equal to 78", () => {
    const result = generateSequences(2, 11);

    expect(result.values.s1).toBe(11);
    expect(result.values.s3).toBe(4);
    expect(result.values.s4).toBe(15);
  });

  it("sequence 4 uses absolute difference when s1 + s3 is greater than 78", () => {
    const result = generateSequences(9, 55);

    expect(result.values.s4).toBe(6);
    expect(result.formattedValues.s4).toBe("06");
  });

  it("padTwoDigits keeps two-character formatting", () => {
    expect(padTwoDigits(6)).toBe("06");
    expect(padTwoDigits(50)).toBe("50");
  });
});

describe("generateFairDateTimeSequences (Plan B)", () => {
  it("is 100% deterministic for the same date and time so historical draws can be reproduced", () => {
    const first = generateFairDateTimeSequences("2026-11-30", 1, 46);
    const second = generateFairDateTimeSequences("2026-11-30", 1, 46);

    expect(first).toEqual(second);
    expect(first.formulaMode).toBe("fair_datetime");
    expect(first.dateKey).toBe("2026-11-30");
    expect(first.seedHex).toMatch(/^[0-9A-F]{8}$/);
  });

  it("produces distinct spreads for adjacent minutes and the same minute on different days", () => {
    const a = generateFairDateTimeSequences("2026-11-30", 23, 44);
    const nextMinute = generateFairDateTimeSequences("2026-11-30", 23, 45);
    const nextDay = generateFairDateTimeSequences("2026-12-01", 23, 44);

    expect(a.values).not.toEqual(nextMinute.values);
    expect(a.values).not.toEqual(nextDay.values);
  });

  it("produces 100% valid, duplicate-free 1..78 sequences across all 1,440 minutes of a day", () => {
    for (let hour = 0; hour < 24; hour += 1) {
      for (let minute = 0; minute < 60; minute += 1) {
        const result = generateFairDateTimeSequences("2026-11-30", hour, minute);
        expect(validateSequences(result)).toEqual([]);
      }
    }
  });

  it("keeps sequence frequency balanced across all 78 numbers over 3,000 date-time samples", () => {
    const counts = new Array(79).fill(0);
    for (let day = 1; day <= 30; day += 1) {
      const dateKey = `2026-11-${padTwoDigits(day)}`;
      for (let i = 0; i < 100; i += 1) {
        const totalMin = i * 14;
        const result = generateFairDateTimeSequences(dateKey, Math.floor(totalMin / 60), totalMin % 60);
        Object.values(result.values).forEach((value) => {
          counts[value] += 1;
        });
      }
    }
    const frequencies = counts.slice(1);
    const min = Math.min(...frequencies);
    const max = Math.max(...frequencies);
    // Expected mean is (3000 * 5) / 78 = 192.3; all 78 numbers should stay well within a tight uniform band.
    expect(min).toBeGreaterThan(140);
    expect(max).toBeLessThan(250);
  });

  it("dispatches correctly via generateSequencesByMode for both modes", () => {
    const fair = generateSequencesByMode("fair_datetime", 9, 55, "2026-11-30");
    const legacy = generateSequencesByMode("legacy_time", 9, 55, "2026-11-30");

    expect(fair.formulaMode).toBe("fair_datetime");
    expect(legacy.formulaMode).toBe("legacy_time");
    expect(legacy.formattedValues).toEqual({ s1: "55", s2: "64", s3: "49", s4: "06", s5: "39" });
  });
});
