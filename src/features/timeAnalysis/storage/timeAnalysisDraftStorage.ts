import type { TarotOrientationLabel } from "../../records/types/tarotRecord";

export const TIME_ANALYSIS_PREFILL_KEY = "tarot2026:time-analysis-prefill:v1";

export type TimeAnalysisPrefillCard = {
  position: number;
  cardName: string;
  orientationLabel: TarotOrientationLabel;
};

export type TimeAnalysisDrawPrefill = {
  source: "draw_result";
  observationDate: string; // YYYY-MM-DD
  drawTime: string; // HH:MM
  weekdayLabel?: string;
  formulaMode?: "fair_datetime" | "legacy_time";
  cards: TimeAnalysisPrefillCard[];
  createdAt: string;
};

function getSessionStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function saveTimeAnalysisPrefill(
  prefill: Omit<TimeAnalysisDrawPrefill, "createdAt">,
  storage = getSessionStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(
      TIME_ANALYSIS_PREFILL_KEY,
      JSON.stringify({
        ...prefill,
        createdAt: new Date().toISOString(),
      } satisfies TimeAnalysisDrawPrefill),
    );
  } catch {
    // Ignore storage unavailability.
  }
}

export function loadTimeAnalysisPrefill(
  storage = getSessionStorage(),
): TimeAnalysisDrawPrefill | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(TIME_ANALYSIS_PREFILL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TimeAnalysisDrawPrefill>;
    if (
      parsed.source !== "draw_result"
      || typeof parsed.observationDate !== "string"
      || typeof parsed.drawTime !== "string"
      || !Array.isArray(parsed.cards)
      || (parsed.cards.length !== 3 && parsed.cards.length !== 5)
    ) {
      return null;
    }
    return parsed as TimeAnalysisDrawPrefill;
  } catch {
    return null;
  }
}

export function clearTimeAnalysisPrefill(storage = getSessionStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(TIME_ANALYSIS_PREFILL_KEY);
  } catch {
    // Ignore storage unavailability.
  }
}
