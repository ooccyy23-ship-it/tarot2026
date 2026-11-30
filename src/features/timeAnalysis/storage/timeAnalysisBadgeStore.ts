export const DUE_TIME_ANALYSIS_COUNT_KEY = "tarot2026:time-analyses-due-count:v1";
export const DUE_TIME_ANALYSIS_EVENT = "tarot:time-analysis-due-count";

export function readStoredDueTimeAnalysisCount(): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(DUE_TIME_ANALYSIS_COUNT_KEY);
    if (raw === null) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

export function publishDueTimeAnalysisCount(count: number): void {
  const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DUE_TIME_ANALYSIS_COUNT_KEY, String(safe));
  } catch {
    // Ignore storage errors.
  }
  window.dispatchEvent(new CustomEvent<number>(DUE_TIME_ANALYSIS_EVENT, { detail: safe }));
}
