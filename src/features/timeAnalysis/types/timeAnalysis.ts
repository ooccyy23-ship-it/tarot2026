import type {
  TarotOrientation,
  TarotOrientationLabel,
} from "../../records/types/tarotRecord";

export const TIME_ANALYSIS_RULE_VERSION = "T-v1.0" as const;

export type TimeAnalysisSpreadType =
  | "three_window"
  | "five_window"
  | "five_time_condition"
  | "five_condition"
  | "traditional";

export type TimeSymbolTag =
  | "action_communication"
  | "emotion"
  | "life_arrangement"
  | "commitment"
  | "obstacle_ending";

export type TimeOutcomeCode = "C" | "M" | "R" | "N" | "U" | "";

export type TimeAnalysisSource = "system" | "gemini_api" | "gemini_paste" | "manual";

export type TimeWindowProgressStatus =
  | "upcoming"
  | "active"
  | "due"
  | "closed"
  | "conditional";

export type TimeAnalysisWindowItem = {
  order: number;
  startDate?: string;
  endDate?: string;
  questionText: string;
  cardName: string;
  normalizedCardName: string;
  orientation: TarotOrientation;
  orientationLabel: TarotOrientationLabel;
  symbolTags: TimeSymbolTag[];
  symbolicTheme: string;
  balanceReminder: string;
  nonInference: string;
  outcomeCode: TimeOutcomeCode;
  outcomeDate?: string;
  outcomeNote?: string;
};

export type TimeAnalysisReserveCard = {
  order: number;
  cardName: string;
  normalizedCardName: string;
  orientation: TarotOrientation;
  orientationLabel: TarotOrientationLabel;
};

export type TimeAnalysisRecord = {
  groupId: string;
  ruleVersion: typeof TIME_ANALYSIS_RULE_VERSION;
  spreadType: TimeAnalysisSpreadType;
  title: string;
  observationDate: string;
  observationTime: string;
  observationDateTime: string;
  windows: TimeAnalysisWindowItem[];
  reserveCards: TimeAnalysisReserveCard[];
  overallSummary: string;
  analysisSource: TimeAnalysisSource;
  rawInput?: string;
  linkedToTarotRecords: boolean;
  /** 結案說明（事後覆盤／現實觀察總結） */
  closureNote?: string;
  /** 結案快速標記（可複選） */
  closureTags?: string[];
  /** 結案時間（ISO 字串） */
  closedAt?: string;
  /** 結案鎖定防誤觸（預設為 true，可手動解鎖編修） */
  closureLocked?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type TimeAnalysisParseIssue = {
  severity: "error" | "warning";
  message: string;
};

export type TimeAnalysisParseResult = {
  record: TimeAnalysisRecord | null;
  issues: TimeAnalysisParseIssue[];
  windowContinuity: "continuous" | "gapped" | "overlapped" | "none";
  hasDuplicateCards: boolean;
};

export const TIME_SYMBOL_TAG_LABELS: Record<TimeSymbolTag, string> = {
  action_communication: "行動／溝通",
  emotion: "情感",
  life_arrangement: "生活安排",
  commitment: "承諾",
  obstacle_ending: "阻礙／結束",
};

export const TIME_SPREAD_TYPE_LABELS: Record<TimeAnalysisSpreadType, string> = {
  three_window: "固定窗口・三牌陣",
  five_window: "固定窗口・五牌陣",
  five_time_condition: "五牌陣（時間＋條件）",
  five_condition: "條件式五牌陣・無日曆窗口",
  traditional: "傳統時間對應（獨立方案）",
};

export const TIME_OUTCOME_LABELS: Record<Exclude<TimeOutcomeCode, "">, string> = {
  C: "C｜直接聯絡",
  M: "M｜實際見面",
  R: "R｜關係確立／復合",
  N: "N｜無事件",
  U: "U｜無法確認",
};

export const TIME_CLOSURE_TAG_OPTIONS: ReadonlyArray<string> = [
  "符合象徵結構觀察",
  "與直覺預期不同",
  "外部事件干擾",
  "無須補牌・結案歸檔",
];
