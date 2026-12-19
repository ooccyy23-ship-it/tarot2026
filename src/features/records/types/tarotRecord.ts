export type TarotArcanaType = "major" | "minor";
export type TarotSuit = "major" | "cups" | "swords" | "wands" | "pentacles";
export type TarotOrientation = "upright" | "reversed";
export type TarotOrientationLabel = "正位" | "逆位";
export type TarotRecordImportSource = "draw_result" | "manual_text";
export type TarotRecordImportSourceFilter = TarotRecordImportSource | "unknown" | "";
export type TarotRecordType = "questioned" | "open_observation";
export type TarotResearchDirectionCode =
  | "D01" | "D02" | "D03" | "D04" | "D05" | "D06"
  | "D07" | "D08" | "D09" | "D10" | "D11" | "D12";
export type TarotResearchDirectionCodingSource = "PRE_REGISTERED" | "POST_HOC";
export type TarotFunctionalRoleCode =
  | "STATE" | "OBSTACLE" | "CONDITION" | "ACTION" | "VERIFY" | "UNSPECIFIED";

/** P2 / P4-R08：五類抽牌資料來源（與操作模式、公式模式、演算法版本及原生 drawMethod 嚴格分離） */
export type DrawProvenanceType =
  | "system_generated"
  | "user_raw_draw_text"
  | "manual_input"
  | "historical_formula_recompute"
  | "unverified_source";

/** P2 / P4-R08：抽牌操作模式（與原生 drawMethod 分離，不以 GRP/OBS 前綴推斷） */
export type DrawOperationMode =
  | "five_card_batch"
  | "sequential_single_card"
  | "three_card_spread"
  | "manual_entry"
  | "unknown";

/** P2 / P4-R08：含前綴之演算法版本（不代替 drawMethod） */
export type DrawAlgorithmVersion =
  | "five:v1"
  | "single:v2"
  | "legacy_five"
  | "legacy_single"
  | null;

/** P2 / A-PD-01：逐牌原始抽取證據（僅保存真實已知欄位，未知一律留 null，不偽造秒數或時區） */
export type PerCardDrawEvidence = {
  position: number;
  rawDate: string | null;
  rawTime: string | null;
  timePrecision: "minute" | "second" | "unknown";
  timezone: string | null;
  seedText: string | null;
  seedHex: string | null;
  mappingTableSha256: string | null;
  sequence: number | null;
  chosenRank: number | null;
  excludedSequencesSnapshot: number[] | null;
  perCardDrawResultId: string | null;
  orientation: TarotOrientation | null;
  orientationRngMethod: "crypto_uint32_parity_v1" | "manual_input" | "unknown" | null;
  orientationRngEventId: string | null;
};

/** P2 / P4-R08：完整抽牌來源與演算法證據（既有歷史資料為 undefined/null，不覆寫舊指紋） */
export type DrawProvenanceEvidence = {
  provenanceType: DrawProvenanceType;
  operationMode: DrawOperationMode;
  formulaMode: "fair_datetime" | "legacy_time" | null;
  algorithmVersion: DrawAlgorithmVersion;
  nativeDrawMethod: string | null;
  drawBatchId: string | null;
  sessionId: string | null;
  sessionResetBoundary: "clean_single_session" | "cross_day" | "mode_switched" | "reset_or_unknown";
  mappingTableSha256: string | null;
  timezone: string | null;
  perCardEvidence: PerCardDrawEvidence[];
  /** 衍生回算獨立保存，絕不取代原始證據或覆寫舊指紋 */
  derivedReplay?: Record<string, unknown> | null;
};

/** P1 / Addendum TASK-04：研究方向追加與撤銷紀錄（append-only：users/{uid}/researchDirectionSupplements） */
export type ResearchDirectionSupplementAction = "APPLY" | "REVOKE";

export type ResearchDirectionSupplementRecord = {
  supplementId: string;
  schemaVersion: 1;
  groupId: string;
  archiveSetId: string | null;
  recordIds: string[];
  action: ResearchDirectionSupplementAction;
  targetSupplementId: string | null;
  primaryResearchDirection: TarotResearchDirectionCode | null;
  secondaryResearchDirections: TarotResearchDirectionCode[];
  codingSource: TarotResearchDirectionCodingSource | null;
  rationale: string;
  approvedBy: string;
  createdAt: string;
};

/** P1 / P3：治理操作批次日誌（append-only：users/{uid}/governanceOperationLogs） */
export type GovernanceOperationLog = {
  logId: string;
  schemaVersion: 1;
  operationType:
    | "RESEARCH_DIRECTION_APPLY"
    | "RESEARCH_DIRECTION_REVOKE"
    | "AC_ADOPTION_ADOPT"
    | "AC_ADOPTION_REVOKE"
    | "AC_SLOT_HEAD_INIT"
    | "FUNCTIONAL_ROLE_SUPPLEMENT";
  batchId: string;
  actor: string;
  affectedIds: string[];
  summary: string;
  createdAt: string;
};

export type ParsedTarotGroup = {
  groupId: string;
  groupTitle: string;
  observationDate: string;
  observationTime: string;
  observationDateTime: string;
  originalDateText: string;
  importSource?: TarotRecordImportSource;
  drawResultId?: string;
  sourceQuestionGroupId?: string;
  drawMode?: "three" | "five";
  weekdayLabel?: string;
  sequences?: number[];
  fingerprint?: string;
  recordType?: TarotRecordType;
  observationCode?: string;
  drawMethod?: string;
  /** P2 / P4-R08：結構化抽牌來源與演算法證據 */
  drawProvenance?: DrawProvenanceEvidence | null;
  note?: string;
  primaryResearchDirection?: TarotResearchDirectionCode | null;
  secondaryResearchDirections?: TarotResearchDirectionCode[];
  researchDirectionCodingSource?: TarotResearchDirectionCodingSource | null;
  records: ParsedTarotRecord[];
};

export type ParsedTarotRecord = {
  id: string;
  groupId: string;
  observationDate: string;
  observationTime: string;
  observationDateTime: string;
  groupTitle: string;
  questionOrder: number;
  questionText: string;
  position?: number;
  recordType?: TarotRecordType;
  observationCode?: string;
  weekdayLabel?: string;
  drawMethod?: string;
  /** P2 / P4-R08：結構化抽牌來源與演算法證據 */
  drawProvenance?: DrawProvenanceEvidence | null;
  note?: string;
  sequence?: number;
  importSource?: TarotRecordImportSource;
  drawResultId?: string;
  fingerprint?: string;
  cardName: string;
  normalizedCardName: string;
  arcanaType: TarotArcanaType;
  suit: TarotSuit;
  rank: string;
  orientation: TarotOrientation;
  orientationLabel: TarotOrientationLabel;
  interpretation?: string;
  archiveSetId?: string;
  functionalRole?: TarotFunctionalRoleCode;
  primaryResearchDirection?: TarotResearchDirectionCode | null;
  secondaryResearchDirections?: TarotResearchDirectionCode[];
  researchDirectionCodingSource?: TarotResearchDirectionCodingSource | null;
  /** P1 / P4-R05：組內牌卡方向不一致時標記衝突，不得以第一張牌代表整組 */
  researchDirectionConflictFlag?: boolean;
  createdAt: string;
  updatedAt?: string;
};

export type TarotRecordGroupSummary = {
  groupId: string;
  groupTitle: string;
  observationDate: string;
  observationTime: string;
  observationDateTime: string;
  recordCount: number;
  importSource?: TarotRecordImportSource;
  drawResultId?: string;
  fingerprint?: string;
  recordType: TarotRecordType;
  observationCode?: string;
  drawMethod?: string;
  /** P2 / P4-R08：結構化抽牌來源與演算法證據 */
  drawProvenance?: DrawProvenanceEvidence | null;
  note?: string;
  primaryResearchDirection?: TarotResearchDirectionCode | null;
  secondaryResearchDirections?: TarotResearchDirectionCode[];
  researchDirectionCodingSource?: TarotResearchDirectionCodingSource | null;
  /** P1 / P4-R05：組內牌卡方向不一致時標記衝突，不得以第一張牌代表整組 */
  researchDirectionConflictFlag?: boolean;
  createdAt: string;
  updatedAt?: string;
};

export type TarotRecordFilters = {
  keyword: string;
  dateFrom: string;
  dateTo: string;
  groupId: string;
  cardName: string;
  orientation: TarotOrientation | "";
  arcanaType: TarotArcanaType | "";
  suit: TarotSuit | "";
  recordType: TarotRecordType | "";
  importSource?: TarotRecordImportSourceFilter;
};

export type TarotRecordEditableFields = Pick<
  ParsedTarotRecord,
  "questionText" | "cardName" | "orientation"
>;

export type TarotRecordParseIssueCode =
  | "missing_title"
  | "missing_datetime"
  | "invalid_datetime"
  | "invalid_question_count"
  | "invalid_question_order"
  | "missing_question"
  | "missing_orientation"
  | "missing_card"
  | "unknown_card"
  | "missing_sequence"
  | "invalid_sequence_count"
  | "title_needs_confirmation"
  | "question_needs_confirmation"
  | "short_question";

export type TarotRecordParseIssue = {
  code: TarotRecordParseIssueCode;
  message: string;
  questionOrder?: number;
  severity?: "warning" | "error";
  field?: "groupTitle" | "questionText" | "cardName" | "orientation" | "sequence" | "dateTime";
};

export type TarotRecordDuplicate = Pick<
  TarotRecordGroupSummary,
  "groupId" | "groupTitle" | "observationDate" | "observationTime" | "drawResultId" | "fingerprint"
>;

export type ParsedTarotRecordDraft = Omit<
  ParsedTarotRecord,
  "normalizedCardName" | "arcanaType" | "suit" | "rank"
> & {
  normalizedCardName?: string;
  arcanaType?: TarotArcanaType;
  suit?: TarotSuit;
  rank?: string;
  issues: TarotRecordParseIssue[];
};

export type ParsedTarotGroupDraft = Omit<ParsedTarotGroup, "records"> & {
  records: ParsedTarotRecordDraft[];
};

export type TarotRecordParseResult = {
  group: ParsedTarotGroupDraft | null;
  issues: TarotRecordParseIssue[];
};

export class TarotRecordParseError extends Error {
  readonly issues: TarotRecordParseIssue[];

  constructor(issues: TarotRecordParseIssue[]) {
    super(issues.map((issue) => issue.message).join("\n"));
    this.name = "TarotRecordParseError";
    this.issues = issues;
  }
}
