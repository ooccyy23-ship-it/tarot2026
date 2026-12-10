export const AC_RULE_VERSION = "AC-0.1-draft" as const;

export const ANSWER_COVERAGE_CODES = ["AC-F", "AC-P", "AC-N", "AC-U", "AC-X"] as const;
export type AnswerCoverageCode = (typeof ANSWER_COVERAGE_CODES)[number];

export const ANSWER_COVERAGE_META: Record<
  AnswerCoverageCode,
  { label: string; description: string; tone: "full" | "partial" | "insufficient" | "unknown" | "na" }
> = {
  "AC-F": { label: "完整回答", description: "合法象徵性解讀已涵蓋原提問之核心要求。", tone: "full" },
  "AC-P": { label: "部分回答", description: "涵蓋部分提問要求，但仍有未涵蓋之重要層面。", tone: "partial" },
  "AC-N": { label: "回答不足", description: "合法象徵性解讀未能有效回應原提問核心。", tone: "insufficient" },
  "AC-U": { label: "無法評估", description: "缺乏必要資訊或條件，目前無法可靠判定涵蓋程度。", tone: "unknown" },
  "AC-X": { label: "不適用", description: "如無題觀測、備用牌或非提問型牌位，不適用回答涵蓋評估。", tone: "na" },
};

export const ANSWER_LIMITATION_REASON_CODES = [
  "AR01", "AR02", "AR03", "AR04", "AR05",
  "AR06", "AR07", "AR08", "AR09", "AR10",
] as const;
export type AnswerLimitationReasonCode = (typeof ANSWER_LIMITATION_REASON_CODES)[number];

export const ANSWER_LIMITATION_REASON_LABELS: Record<AnswerLimitationReasonCode, string> = {
  AR01: "題目範圍過大",
  AR02: "牌義與題位功能失配",
  AR03: "要求具體外部事實",
  AR04: "無法辨識主體或對象",
  AR05: "無法辨識行動方向",
  AR06: "無法辨識完成程度",
  AR07: "無法區分競爭情境",
  AR08: "固定候選構念不足",
  AR09: "缺少必要資料",
  AR10: "要求超出合法主張權限",
};

/** 依《RNTC 第三期專案研究方向 V1.0》固定十二大研究面向 */
export const RNTC_RESEARCH_DIRECTION_CODES = [
  "D01", "D02", "D03", "D04", "D05", "D06",
  "D07", "D08", "D09", "D10", "D11", "D12",
] as const;
export type RntcResearchDirectionCode = (typeof RNTC_RESEARCH_DIRECTION_CODES)[number];

export const RNTC_RESEARCH_DIRECTIONS: ReadonlyArray<{
  code: RntcResearchDirectionCode;
  label: string;
  focus: string;
}> = [
  { code: "D01", label: "01 情感本質", focus: "愛、吸引、依附、情感價值" },
  { code: "D02", label: "02 深層心理結構", focus: "擔憂、期盼、防衛、轉換" },
  { code: "D03", label: "03 行動與決策機制", focus: "表達、決策、行動與現實化" },
  { code: "D04", label: "04 關係循環機制", focus: "分離、重聚及循環終止條件" },
  { code: "D05", label: "05 雙向生命角色", focus: "彼此的意義、影響及角色轉換" },
  { code: "D06", label: "06 親密關係與自主性", focus: "自由、界線、親密與自我" },
  { code: "D07", label: "07 日常生活適配性", focus: "生活節奏、價值觀、金錢觀" },
  { code: "D08", label: "08 衝突與關係修復", focus: "溝通、分歧、責任及修復" },
  { code: "D09", label: "09 長期伴侶與承諾", focus: "共同責任、互惠、持續經營" },
  { code: "D10", label: "10 生命階段與外部環境", focus: "家庭、工作、距離、人生規劃" },
  { code: "D11", label: "11 不復合與情感轉化", focus: "告別、界線、自我整合" },
  { code: "D12", label: "12 關係的不可替代性", focus: "對方本身與情感功能的區辨" },
];

export const RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE: Record<RntcResearchDirectionCode, string> =
  Object.fromEntries(RNTC_RESEARCH_DIRECTIONS.map((item) => [item.code, item.label])) as Record<
    RntcResearchDirectionCode,
    string
  >;

export const RNTC_FUNCTIONAL_ROLES = [
  "STATE",
  "OBSTACLE",
  "CONDITION",
  "ACTION",
  "VERIFY",
  "UNSPECIFIED",
] as const;
export type RntcFunctionalRoleCode = (typeof RNTC_FUNCTIONAL_ROLES)[number];

export const ANSWER_COVERAGE_EVALUATORS = ["chatgpt", "gemini", "human"] as const;
export type AnswerCoverageEvaluator = (typeof ANSWER_COVERAGE_EVALUATORS)[number];

export const ANSWER_COVERAGE_EVALUATOR_LABELS: Record<AnswerCoverageEvaluator, string> = {
  chatgpt: "ChatGPT",
  gemini: "Gemini",
  human: "人工評估",
};

export const ANSWER_COVERAGE_REVIEW_STATUSES = [
  "INITIAL",
  "REVISED",
  "CONFIRMED",
  "DISPUTED",
] as const;
export type AnswerCoverageReviewStatus = (typeof ANSWER_COVERAGE_REVIEW_STATUSES)[number];

export const ANSWER_COVERAGE_REVIEW_STATUS_LABELS: Record<AnswerCoverageReviewStatus, string> = {
  INITIAL: "首次評估",
  REVISED: "追加修訂",
  CONFIRMED: "已確認",
  DISPUTED: "待覆核分歧",
};

/** 區分原始觀測資格與 AC 評估階段：正常新觀測不因評估晚於抽牌即降級為歷史補評 */
export type OriginalObservationQualification = "PRE_REGISTERED" | "POST_HOC" | "UNKNOWN";
export type AnswerCoverageAssessmentStage = "STANDARD_NEW_OBSERVATION" | "POST_HOC";
export type ClassificationCodingSource = "PRE_REGISTERED" | "POST_HOC";

export type AnswerCoverageAssessment = {
  assessmentId: string;
  schemaVersion: 1;
  /** 原始觀測編號（對應 groupId 或 observationCode） */
  observationId: string;
  /** 對應原始單牌紀錄 ID（ParsedTarotRecord.id） */
  recordId: string;
  /** 對應題組 ID（ParsedTarotRecord.groupId） */
  groupId: string;
  /** 牌位 1..5 */
  questionOrder: number;
  /** 主庫為 null；歷史封存集保留其 archiveSetId，避免同時間種子碰撞 */
  archiveSetId: string | null;
  /** 抽牌公式快照（僅供篩選，不回寫原始紀錄） */
  drawFormulaSnapshot?: "plan_b" | "plan_a" | "unknown";

  /** 原始題目唯讀核對出之固定功能位（不可覆寫原始題目） */
  functionalRole: RntcFunctionalRoleCode;
  /** 歷史補充分類另行保存，不覆寫原始功能位 */
  postHocFunctionalRole?: Exclude<RntcFunctionalRoleCode, "UNSPECIFIED"> | null;

  /** 依《RNTC 第三期專案研究方向 V1.0》十二大研究面向（不得依牌卡結果反向決定） */
  primaryResearchDirection?: RntcResearchDirectionCode | null;
  secondaryResearchDirections: RntcResearchDirectionCode[];
  researchDirectionCodingSource?: ClassificationCodingSource | null;

  /** AC Draft 0.1 核心品質管理欄位 */
  coverageCode: AnswerCoverageCode;
  answeredContent: string;
  unansweredContent: string;
  limitationReasonCodes: AnswerLimitationReasonCode[];
  rationale: string;
  verificationContent: string;
  handlingRecommendation: string;
  reviewStatus: AnswerCoverageReviewStatus;

  /** 時序治理（分離原始觀測資格與 AC 評估階段） */
  originalRegistrationQualification: OriginalObservationQualification;
  assessmentStage: AnswerCoverageAssessmentStage;

  /** 評估者、版本與追加式修訂鏈 */
  evaluator: AnswerCoverageEvaluator;
  evaluatorModelLabel?: string;
  ruleVersion: string;
  revisionNumber: number;
  isInitialAssessment: boolean;
  supersedesAssessmentId: string | null;
  revisionNote?: string;
  /** 冪等匯入與重複偵測指紋 */
  contentFingerprint: string;

  assessedAt: string;
  createdAt: string;
};

export type AnswerCoverageDraftInput = {
  assessmentId?: string;
  observationId: string;
  recordId: string;
  groupId: string;
  questionOrder: number;
  archiveSetId?: string | null;
  drawFormulaSnapshot?: "plan_b" | "plan_a" | "unknown";
  functionalRole: RntcFunctionalRoleCode;
  postHocFunctionalRole?: Exclude<RntcFunctionalRoleCode, "UNSPECIFIED"> | null;
  primaryResearchDirection?: RntcResearchDirectionCode | null;
  secondaryResearchDirections?: RntcResearchDirectionCode[];
  researchDirectionCodingSource?: ClassificationCodingSource | null;
  coverageCode: AnswerCoverageCode;
  answeredContent: string;
  unansweredContent: string;
  limitationReasonCodes: AnswerLimitationReasonCode[];
  rationale: string;
  verificationContent?: string;
  handlingRecommendation?: string;
  reviewStatus?: AnswerCoverageReviewStatus;
  originalRegistrationQualification?: OriginalObservationQualification;
  assessmentStage?: AnswerCoverageAssessmentStage;
  evaluator: AnswerCoverageEvaluator;
  evaluatorModelLabel?: string;
  ruleVersion?: string;
  /** 選填：明確指定本修訂版所取代之前一筆評估 ID（避免重複初始題位誤掛版本鏈） */
  supersedesAssessmentId?: string | null;
  revisionNote?: string;
  assessedAt?: string;
};

export function makeAnswerCoverageSlotKey(recordId: string, archiveSetId?: string | null): string {
  return `${archiveSetId ?? "main"}::${recordId}`;
}

export function makeAnswerCoverageEvaluatorSlotKey(
  recordId: string,
  archiveSetId: string | null | undefined,
  evaluator: AnswerCoverageEvaluator,
): string {
  return `${makeAnswerCoverageSlotKey(recordId, archiveSetId)}::${evaluator}`;
}
