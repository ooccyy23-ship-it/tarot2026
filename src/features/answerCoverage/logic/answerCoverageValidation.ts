import {
  AC_RULE_VERSION,
  ANSWER_COVERAGE_CODES,
  ANSWER_COVERAGE_EVALUATORS,
  ANSWER_COVERAGE_REVIEW_STATUSES,
  ANSWER_LIMITATION_REASON_CODES,
  RNTC_FUNCTIONAL_ROLES,
  RNTC_RESEARCH_DIRECTION_CODES,
  type AnswerCoverageAssessmentStage,
  type AnswerCoverageCode,
  type AnswerCoverageDraftInput,
  type AnswerCoverageEvaluator,
  type AnswerCoverageReviewStatus,
  type AnswerLimitationReasonCode,
  type OriginalObservationQualification,
  type RntcFunctionalRoleCode,
  type RntcResearchDirectionCode,
} from "../types/answerCoverage";

const COVERAGE_SET = new Set<string>(ANSWER_COVERAGE_CODES);
const REASON_SET = new Set<string>(ANSWER_LIMITATION_REASON_CODES);
const DIRECTION_SET = new Set<string>(RNTC_RESEARCH_DIRECTION_CODES);
const ROLE_SET = new Set<string>(RNTC_FUNCTIONAL_ROLES);
const EVALUATOR_SET = new Set<string>(ANSWER_COVERAGE_EVALUATORS);
const STATUS_SET = new Set<string>(ANSWER_COVERAGE_REVIEW_STATUSES);

export const CODES_REQUIRING_AR: ReadonlySet<AnswerCoverageCode> = new Set([
  "AC-P",
  "AC-N",
  "AC-U",
]);

export const CODES_DISALLOWING_AR: ReadonlySet<AnswerCoverageCode> = new Set([
  "AC-F",
  "AC-X",
]);

export type AnswerCoverageValidationResult = {
  valid: boolean;
  errors: string[];
  warnings: string[];
};

const STRICT_LEGAL_ROLES = new Set<Exclude<RntcFunctionalRoleCode, "UNSPECIFIED">>([
  "STATE",
  "OBSTACLE",
  "CONDITION",
  "ACTION",
  "VERIFY",
]);

const STRICT_BRACKET_ROLE_PATTERN = /[（(]\s*([A-Za-z]+)\s*[）)]/g;

export type StrictFunctionalRoleResolution = {
  role: RntcFunctionalRoleCode;
  source: "record_field" | "question_tag" | "none" | "conflict";
  conflictMessage?: string;
  recordRole: Exclude<RntcFunctionalRoleCode, "UNSPECIFIED"> | null;
  questionTagRole: Exclude<RntcFunctionalRoleCode, "UNSPECIFIED"> | null;
};

/**
 * 嚴格唯讀解析功能位：
 * 1. 優先讀取原始紀錄中合法之事前記錄功能位（STATE / OBSTACLE / CONDITION / ACTION / VERIFY）
 * 2. 若由題目文字解析，僅承認全形或半形括號內之明確英文功能位標記
 * 3. 禁止依中文關鍵字、題名、題序或牌位自動推論
 * 4. 原始欄位與題目標記衝突時明確回報衝突，不得靜默選擇
 * 5. 無明確標記時輸出 UNSPECIFIED（不等於備用牌或 AC-X）
 */
export function resolveStrictReadOnlyFunctionalRole(input: {
  questionText: string;
  isOpenObservation?: boolean;
  storedFunctionalRole?: string | null;
}): StrictFunctionalRoleResolution {
  if (input.isOpenObservation) {
    return { role: "UNSPECIFIED", source: "none", recordRole: null, questionTagRole: null };
  }

  const rawStored = typeof input.storedFunctionalRole === "string"
    ? input.storedFunctionalRole.trim().toUpperCase()
    : "";
  const recordRole = STRICT_LEGAL_ROLES.has(rawStored as Exclude<RntcFunctionalRoleCode, "UNSPECIFIED">)
    ? (rawStored as Exclude<RntcFunctionalRoleCode, "UNSPECIFIED">)
    : null;

  const text = (input.questionText ?? "").trim();
  const matchedTagRoles = new Set<Exclude<RntcFunctionalRoleCode, "UNSPECIFIED">>();
  if (text) {
    STRICT_BRACKET_ROLE_PATTERN.lastIndex = 0;
    let match: RegExpExecArray | null = STRICT_BRACKET_ROLE_PATTERN.exec(text);
    while (match !== null) {
      const candidate = match[1].toUpperCase();
      if (STRICT_LEGAL_ROLES.has(candidate as Exclude<RntcFunctionalRoleCode, "UNSPECIFIED">)) {
        matchedTagRoles.add(candidate as Exclude<RntcFunctionalRoleCode, "UNSPECIFIED">);
      }
      match = STRICT_BRACKET_ROLE_PATTERN.exec(text);
    }
  }

  if (matchedTagRoles.size > 1) {
    return {
      role: "UNSPECIFIED",
      source: "conflict",
      recordRole,
      questionTagRole: null,
      conflictMessage: `題目文字包含多個互相衝突的括號功能位標記（${[...matchedTagRoles].join("、")}），不得靜默選擇。`,
    };
  }

  const questionTagRole = matchedTagRoles.size === 1 ? [...matchedTagRoles][0] : null;

  if (recordRole && questionTagRole && recordRole !== questionTagRole) {
    return {
      role: "UNSPECIFIED",
      source: "conflict",
      recordRole,
      questionTagRole,
      conflictMessage: `原始紀錄功能位（${recordRole}）與題目明確括號標記（${questionTagRole}）衝突，不得靜默選擇，請核對原始紀錄。`,
    };
  }

  if (recordRole) {
    return { role: recordRole, source: "record_field", recordRole, questionTagRole };
  }
  if (questionTagRole) {
    return { role: questionTagRole, source: "question_tag", recordRole: null, questionTagRole };
  }
  return { role: "UNSPECIFIED", source: "none", recordRole: null, questionTagRole: null };
}

/** 唯讀解析原始題目功能位，不修改原始題目文字（嚴格模式：僅承認原始欄位或括號英文標記） */
export function resolveReadOnlyFunctionalRole(
  questionText: string,
  isOpenObservation = false,
  storedFunctionalRole?: string | null,
): RntcFunctionalRoleCode {
  return resolveStrictReadOnlyFunctionalRole({
    questionText,
    isOpenObservation,
    storedFunctionalRole,
  }).role;
}

export function normalizeReasonCodes(codes: ReadonlyArray<string>): AnswerLimitationReasonCode[] {
  const unique = new Set<AnswerLimitationReasonCode>();
  for (const code of codes) {
    const cleaned = code.trim().toUpperCase();
    if (REASON_SET.has(cleaned)) {
      unique.add(cleaned as AnswerLimitationReasonCode);
    }
  }
  return [...unique].sort();
}

export function normalizeSecondaryDirections(
  primary: RntcResearchDirectionCode | null | undefined,
  secondary: ReadonlyArray<string> | undefined,
): RntcResearchDirectionCode[] {
  if (!secondary) return [];
  const unique = new Set<RntcResearchDirectionCode>();
  for (const code of secondary) {
    const cleaned = code.trim().toUpperCase();
    if (DIRECTION_SET.has(cleaned) && cleaned !== primary) {
      unique.add(cleaned as RntcResearchDirectionCode);
    }
  }
  return [...unique].sort();
}

export function validateAnswerCoverageDraft(draft: AnswerCoverageDraftInput): AnswerCoverageValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!draft.observationId?.trim()) errors.push("缺少原始觀測編號（observationId）。");
  if (!draft.recordId?.trim()) errors.push("缺少原始單牌紀錄 ID（recordId）。");
  if (!draft.groupId?.trim()) errors.push("缺少題組編號（groupId）。");
  if (!Number.isInteger(draft.questionOrder) || draft.questionOrder < 1 || draft.questionOrder > 5) {
    errors.push("牌位（questionOrder）必須為 1 至 5 的整數。");
  }

  if (!COVERAGE_SET.has(draft.coverageCode)) {
    errors.push(`無效的回答涵蓋程度代碼：${String(draft.coverageCode)}（僅接受 AC-F / AC-P / AC-N / AC-U / AC-X）。`);
  }

  if (!EVALUATOR_SET.has(draft.evaluator)) {
    errors.push(`無效的評估者身分：${String(draft.evaluator)}。`);
  }

  if (!ROLE_SET.has(draft.functionalRole)) {
    errors.push(`無效的固定功能位代碼：${String(draft.functionalRole)}。`);
  }

  if (draft.postHocFunctionalRole && (!ROLE_SET.has(draft.postHocFunctionalRole) || String(draft.postHocFunctionalRole) === "UNSPECIFIED")) {
    errors.push(`無效的歷史補充功能位代碼：${String(draft.postHocFunctionalRole)}。`);
  }

  if (draft.reviewStatus && !STATUS_SET.has(draft.reviewStatus)) {
    errors.push(`無效的評估狀態：${String(draft.reviewStatus)}。`);
  }

  const invalidReasons = (draft.limitationReasonCodes ?? []).filter((code) => !REASON_SET.has(code));
  if (invalidReasons.length > 0) {
    errors.push(`包含無效的限制原因代碼：${invalidReasons.join("、")}。`);
  }

  const validReasons = normalizeReasonCodes(draft.limitationReasonCodes ?? []);
  if (CODES_REQUIRING_AR.has(draft.coverageCode) && validReasons.length === 0) {
    errors.push(`${draft.coverageCode} 至少須勾選 1 項限制原因代碼（AR01–AR10）。`);
  }
  if (CODES_DISALLOWING_AR.has(draft.coverageCode) && validReasons.length > 0) {
    errors.push(`${draft.coverageCode} 原則上不填寫限制原因代碼（AR01–AR10），請清空限制原因並於判定理由交代必要限制。`);
  }

  if (!draft.rationale?.trim()) {
    errors.push("判定理由（rationale）為必填欄位，不可為空。");
  }

  if (draft.primaryResearchDirection && !DIRECTION_SET.has(draft.primaryResearchDirection)) {
    errors.push(`無效的主要研究面向代碼：${String(draft.primaryResearchDirection)}。`);
  }

  const invalidSecondary = (draft.secondaryResearchDirections ?? []).filter((code) => !DIRECTION_SET.has(code));
  if (invalidSecondary.length > 0) {
    errors.push(`無效的次要研究面向代碼：${invalidSecondary.join("、")}。`);
  }

  // 時序治理：歷史封存集補評必須標記 POST_HOC，不得標為 STANDARD_NEW_OBSERVATION
  if (draft.archiveSetId && draft.assessmentStage === "STANDARD_NEW_OBSERVATION") {
    errors.push("歷史封存資料補充 AC 評估必須標記為 POST_HOC，不得標記為一般新觀測評估。");
  }

  if ((draft.primaryResearchDirection || (draft.secondaryResearchDirections?.length ?? 0) > 0) && draft.archiveSetId && draft.researchDirectionCodingSource === "PRE_REGISTERED") {
    errors.push("歷史封存資料補充之研究面向必須標記為事後編碼（POST_HOC）。");
  }

  if (draft.coverageCode === "AC-F" && !draft.answeredContent?.trim()) {
    warnings.push("AC-F 建議填寫「已回答內容」摘要，以利後續覆核。");
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/** 建立決定性內容指紋，確保重複匯入相同評估紀錄具備冪等性 */
export function buildAnswerCoverageContentFingerprint(input: {
  recordId: string;
  archiveSetId: string | null;
  evaluator: AnswerCoverageEvaluator;
  functionalRole: RntcFunctionalRoleCode;
  postHocFunctionalRole: Exclude<RntcFunctionalRoleCode, "UNSPECIFIED"> | null;
  primaryResearchDirection: RntcResearchDirectionCode | null;
  secondaryResearchDirections: RntcResearchDirectionCode[];
  researchDirectionCodingSource: "PRE_REGISTERED" | "POST_HOC" | null;
  coverageCode: AnswerCoverageCode;
  answeredContent: string;
  unansweredContent: string;
  limitationReasonCodes: AnswerLimitationReasonCode[];
  rationale: string;
  verificationContent: string;
  handlingRecommendation: string;
  reviewStatus: AnswerCoverageReviewStatus;
  originalRegistrationQualification: OriginalObservationQualification;
  assessmentStage: AnswerCoverageAssessmentStage;
  ruleVersion: string;
}): string {
  const canonical = JSON.stringify({
    r: input.recordId.trim(),
    a: input.archiveSetId ?? null,
    e: input.evaluator,
    fr: input.functionalRole,
    phfr: input.postHocFunctionalRole ?? null,
    prd: input.primaryResearchDirection ?? null,
    srd: [...input.secondaryResearchDirections].sort(),
    rdcs: input.researchDirectionCodingSource ?? null,
    cc: input.coverageCode,
    ac: input.answeredContent.trim(),
    uc: input.unansweredContent.trim(),
    ar: [...input.limitationReasonCodes].sort(),
    rat: input.rationale.trim(),
    ver: input.verificationContent.trim(),
    rec: input.handlingRecommendation.trim(),
    st: input.reviewStatus === "INITIAL" || input.reviewStatus === "REVISED" ? "ACTIVE" : input.reviewStatus,
    oq: input.originalRegistrationQualification,
    as: input.assessmentStage,
    rv: input.ruleVersion.trim() || AC_RULE_VERSION,
  });

  // Deterministic 64-bit dual FNV-1a hex digest (browser & Node safe, synchronous)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < canonical.length; i += 1) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `acf_${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}
