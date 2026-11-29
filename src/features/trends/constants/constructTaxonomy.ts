import type { TrendConstructDefinition, TrendConstructId } from "../types/trendAnalysis";

export const TREND_CHANGE_THRESHOLD_PP = 3;

export const TREND_CONSTRUCTS: TrendConstructDefinition[] = [
  { id: "EMOTIONAL_CONNECTION", label: "情感連結", color: "#e596a8", order: 1 },
  { id: "EMOTIONAL_LOSS", label: "情感失落", color: "#c294b4", order: 2 },
  { id: "COGNITIVE_PROCESSING", label: "認知整理", color: "#84b6db", order: 3 },
  { id: "DEFENSE_LIMITATION", label: "防衛限制", color: "#df9f74", order: 4 },
  { id: "WAITING_EVALUATION", label: "等待評估", color: "#e8c87e", order: 5 },
  { id: "ACTION_MOMENTUM", label: "行動推進", color: "#ea856b", order: 6 },
  { id: "RELATIONSHIP_STRUCTURE", label: "關係結構", color: "#c2b895", order: 7 },
  { id: "TRANSFORMATION_CHANGE", label: "轉化變動", color: "#b194e4", order: 8 },
  { id: "STABILITY_HOLDING", label: "穩定承載", color: "#87cfa1", order: 9 },
  { id: "UNCERTAINTY", label: "不確定性", color: "#a8b3c7", order: 10 },
];

export const TREND_CONSTRUCT_IDS = TREND_CONSTRUCTS.map((item) => item.id);
export const TREND_CONSTRUCT_BY_ID = Object.fromEntries(TREND_CONSTRUCTS.map((item) => [item.id, item])) as Record<TrendConstructId, TrendConstructDefinition>;
