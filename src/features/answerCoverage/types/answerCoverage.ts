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
  /** P0：跨 AI 文字重疊人工確認紀錄（僅作審計警示標記，非污染證明） */
  crossAiReviewConfirmation?: CrossAiReviewConfirmation | null;
  /** 冪等匯入與重複偵測指紋 */
  contentFingerprint: string;

  assessedAt: string;
  createdAt: string;
};

/** P0：跨 AI 內容高度重疊之本次人工確認（必須綁定目標評估層與批次內容指紋） */
export type CrossAiReviewConfirmation = {
  confirmedByHuman: boolean;
  confirmedAt: string;
  targetEvaluators: AnswerCoverageEvaluator[];
  batchContentHash: string;
  matchedOtherEvaluatorAssessmentId: string;
};

/** P1 / Addendum TASK-01：原始欄位存在性封裝（先分流再正規化） */
export type RawFieldPresence<T> =
  | { state: "KEY_ABSENT" }
  | { state: "EXPLICIT_NULL" }
  | { state: "PRESENT"; value: T };

/** P1 / Addendum TASK-01：對應原始觀測之方向適用語境（不以 AC-X 單獨豁免） */
export type ObservationDirectionContext = {
  recordType: "questioned" | "open_observation";
  isSpareSlot: boolean;
  originalRegistrationQualification: OriginalObservationQualification;
};

/** P3 / Addendum TASK-02：AC 正式採用與撤銷決議（append-only：users/{uid}/acAdoptionDecisions） */
export type AcAdoptionDecisionAction = "ADOPT" | "REVOKE";

export type AcAdoptionDecision = {
  decisionId: string;
  schemaVersion: 1;
  recordId: string;
  groupId: string;
  archiveSetId: string | null;
  evaluator: AnswerCoverageEvaluator;
  decisionAction: AcAdoptionDecisionAction;
  adoptedAssessmentId: string | null;
  supersedesDecisionId: string | null;
  resolvedConflictDecisionIds?: string[];
  candidateTipIds: string[];
  rationale: string;
  decidedBy: string;
  decidedAt: string;
  createdAt: string;
};

/** P3 / Addendum TASK-05 / FIX-02：共用版本頭文件（users/{uid}/acSlotHeads/{headKey}） */
export type AcSlotHead = {
  headKey: string;
  schemaVersion: 1;
  recordId: string;
  groupId: string;
  archiveSetId: string | null;
  evaluator: AnswerCoverageEvaluator;
  activeTipIds: string[];
  versionSeq: number;
  activeAdoptionDecisionId: string | null;
  adoptedAssessmentId: string | null;
  adoptedHasSuccessorRevision?: boolean;
  /** FIX-02：雙向交易約束元資料（區分歷史初始化、日常 AC 追加與採用決議） */
  lastMutationKind?: "HISTORICAL_INIT" | "AC_APPEND" | "ADOPTION_DECISION";
  lastAppendedAssessmentId?: string | null;
  lastDecisionId?: string | null;
  initBatchId?: string | null;
  updatedAt: string;
};

/** P4-R07 / Addendum TASK-06：跨快照識別碼異常偵測結果 */
export type CrossSnapshotIdAnomaly = {
  recordId: string;
  archiveSetId: string | null;
  evaluator: AnswerCoverageEvaluator;
  contentFingerprint: string;
  existingAssessmentId: string;
  existingAssessedAt: string;
  existingCreatedAt: string;
  incomingAssessmentId: string | null;
  incomingAssessedAt: string | null;
  classification: "exact_resend_skipped" | "id_incomplete_resend_review" | "id_conflict_blocked" | "pending_manual_review";
  reason: string;
};

/** P3 / Addendum TASK-05：判別聯合型別強制分離「新建／修訂」與「歷史還原」 */
export type ValidateAcRevisionLinkInputV12 =
  | {
      mode: "create_or_revise";
      expectedTipIds: ReadonlyArray<string>;
      expectedHeadSeq: number;
    }
  | {
      mode: "restore_historical";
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
  /** P1：保留原始三態存在性與原始觀測語境 */
  rawDirectionPresence?: {
    primary: RawFieldPresence<string>;
    secondary: RawFieldPresence<ReadonlyArray<string>>;
    codingSource: RawFieldPresence<string>;
  };
  observationContext?: ObservationDirectionContext;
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
  crossAiReviewConfirmation?: CrossAiReviewConfirmation | null;
  writeMode?: "create_or_revise" | "restore_historical";
  assessedAt?: string;
};

export function makeAcSlotHeadKey(
  archiveSetId: string | null | undefined,
  recordId: string,
  evaluator: AnswerCoverageEvaluator,
): string {
  // P4-R04：與 firestore.rules 採用完全一致之無編碼鍵格式（archiveSetId 僅允許安全字元或 main）
  const scope = archiveSetId && archiveSetId.trim().length > 0 ? archiveSetId.trim() : "main";
  return `${scope}__${recordId}__${evaluator}`;
}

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
