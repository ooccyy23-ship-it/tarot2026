import {
  calculateWindowProgress,
  isTimeAnalysisClosed,
} from "./timeAnalysisCalculations";
import type { TimeAnalysisRecord } from "../types/timeAnalysis";

export type TimeAnalysisEraFilter = "all" | "current" | "phase2" | "phase1";
export type TimeAnalysisStatusFilter = "all" | "due" | "active" | "closed" | "conditional";
export type TimeAnalysisRecordVisualStatus = "due" | "active" | "closed" | "conditional";

export function formatTimeShortDate(dateKey: string | undefined): string {
  return dateKey ? dateKey.replace(/-/g, "/") : "";
}

export function classifyTimeEra(observationDate: string): Exclude<TimeAnalysisEraFilter, "all"> {
  if (observationDate >= "2026-12-01") return "current";
  if (observationDate >= "2026-07-01") return "phase2";
  return "phase1";
}

export function eraLabelZh(era: Exclude<TimeAnalysisEraFilter, "all">): string {
  if (era === "current") return "本期";
  if (era === "phase2") return "第二期";
  return "第一期";
}

export function classifyRecordStatus(record: TimeAnalysisRecord): TimeAnalysisRecordVisualStatus {
  if (isTimeAnalysisClosed(record)) return "closed";
  if (record.windows.every((w) => !w.startDate || !w.endDate)) return "conditional";
  if (record.windows.some((w) => calculateWindowProgress(w).status === "due")) return "due";
  return "active";
}

export function statusSortRank(status: TimeAnalysisRecordVisualStatus): number {
  if (status === "due") return 0;
  if (status === "active") return 1;
  if (status === "conditional") return 2;
  return 3;
}
