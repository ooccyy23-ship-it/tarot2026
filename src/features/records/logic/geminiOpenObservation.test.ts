import { describe, expect, it } from "vitest";
import {
  OPEN_OBSERVATION_NOTE_MAX_CHARS,
  OPEN_OBSERVATION_NOTE_MIN_CHARS,
  buildGeminiOpenObservationPrompt,
  countOpenObservationNoteChars,
  isWithinOpenObservationLength,
  normalizeGeminiOpenObservationNote,
} from "./geminiOpenObservation";

describe("geminiOpenObservation", () => {
  it("builds a prompt specifying 80-100 characters and all 5 cards", () => {
    const prompt = buildGeminiOpenObservationPrompt({
      observationDate: "2026-12-01",
      drawTime: "00:30",
      weekdayLabel: "星期二",
      cards: [
        { position: 1, cardName: "愚者", orientationLabel: "正位" },
        { position: 2, cardName: "星幣10", orientationLabel: "逆位" },
        { position: 3, cardName: "寶劍5", orientationLabel: "正位" },
        { position: 4, cardName: "聖杯6", orientationLabel: "逆位" },
        { position: 5, cardName: "權杖騎士", orientationLabel: "正位" },
      ],
    });

    expect(prompt).toContain(`${OPEN_OBSERVATION_NOTE_MIN_CHARS}～${OPEN_OBSERVATION_NOTE_MAX_CHARS}`);
    expect(prompt).toContain("位置 01：愚者正位");
    expect(prompt).toContain("位置 05：權杖騎士正位");
    expect(prompt).toContain("2026-12-01 00:30（星期二）");
  });

  it("normalizes markdown fences, prefixes, newlines, and trailing char counts", () => {
    const raw = "```text\n摘要：「本組牌面以理智評估與行動推進並行，\n呈現穩定中帶有調整張力的結構。」（共34字）\n```";
    const cleaned = normalizeGeminiOpenObservationNote(raw);
    expect(cleaned).toBe("本組牌面以理智評估與行動推進並行，呈現穩定中帶有調整張力的結構。");
  });

  it("checks the 80-100 character range accurately", () => {
    const valid85 = "本".repeat(85);
    const short79 = "本".repeat(79);
    const long101 = "本".repeat(101);

    expect(countOpenObservationNoteChars(valid85)).toBe(85);
    expect(isWithinOpenObservationLength(valid85)).toBe(true);
    expect(isWithinOpenObservationLength(short79)).toBe(false);
    expect(isWithinOpenObservationLength(long101)).toBe(false);
  });
});
