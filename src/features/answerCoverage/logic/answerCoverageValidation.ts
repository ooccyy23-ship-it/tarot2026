import {
  AC_RULE_VERSION,
  ANSWER_COVERAGE_CODES,
  ANSWER_COVERAGE_EVALUATORS,
  ANSWER_COVERAGE_REVIEW_STATUSES,
  ANSWER_LIMITATION_REASON_CODES,
  RNTC_FUNCTIONAL_ROLES,
  RNTC_RESEARCH_DIRECTION_CODES,
  type AnswerCoverageAssessment,
  type AnswerCoverageAssessmentStage,
  type AnswerCoverageCode,
  type AnswerCoverageDraftInput,
  type AnswerCoverageEvaluator,
  type AnswerCoverageReviewStatus,
  type AnswerLimitationReasonCode,
  type ClassificationCodingSource,
  type ObservationDirectionContext,
  type OriginalObservationQualification,
  type RawFieldPresence,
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

/** P1 規則 7：次要研究方向去重且排除主方向，但「保留原始輸入順序」（不呼叫 .sort()）。 */
export function normalizeSecondaryDirections(
  primary: RntcResearchDirectionCode | null | undefined,
  secondary: ReadonlyArray<string> | undefined,
): RntcResearchDirectionCode[] {
  if (!secondary) return [];
  const seen = new Set<RntcResearchDirectionCode>();
  const result: RntcResearchDirectionCode[] = [];
  for (const code of secondary) {
    const cleaned = code.trim().toUpperCase();
    if (DIRECTION_SET.has(cleaned) && cleaned !== primary && !seen.has(cleaned as RntcResearchDirectionCode)) {
      seen.add(cleaned as RntcResearchDirectionCode);
      result.push(cleaned as RntcResearchDirectionCode);
    }
  }
  return result;
}

/** P1 / Addendum TASK-01：先分流（restore_historical vs create_or_revise）再檢核，不以 AC-X 單獨豁免 */
export function validateAndResolveDirectionFieldsV12(params: {
  mode: "create_or_revise" | "restore_historical";
  rawPrimary: RawFieldPresence<string>;
  rawSecondary: RawFieldPresence<ReadonlyArray<string>>;
  rawCodingSource: RawFieldPresence<string>;
  observationContext?: ObservationDirectionContext;
}): {
  valid: boolean;
  errors: string[];
  preservedRaw?: {
    primary: RawFieldPresence<string>;
    secondary: RawFieldPresence<ReadonlyArray<string>>;
    codingSource: RawFieldPresence<string>;
  };
  resolvedForCreate?: {
    primary: RntcResearchDirectionCode | null;
    secondary: RntcResearchDirectionCode[];
    codingSource: ClassificationCodingSource | null;
  };
} {
  if (params.mode === "restore_historical") {
    return {
      valid: true,
      errors: [],
      preservedRaw: {
        primary: params.rawPrimary,
        secondary: params.rawSecondary.state === "PRESENT"
          ? { state: "PRESENT", value: [...params.rawSecondary.value] }
          : params.rawSecondary,
        codingSource: params.rawCodingSource,
      },
    };
  }

  const errors: string[] = [];
  const ctx = params.observationContext;
  if (!ctx) {
    errors.push("新建或修訂 AC 時缺少對應原始觀測語境（observationContext），無法判定研究方向適用性，已阻擋回存。");
    return { valid: false, errors };
  }

  if (ctx.recordType === "open_observation") {
    const hasPrimary = params.rawPrimary.state === "PRESENT" && Boolean(params.rawPrimary.value.trim());
    const hasSecondary = params.rawSecondary.state === "PRESENT" && params.rawSecondary.value.length > 0;
    const hasSource = params.rawCodingSource.state === "PRESENT" && Boolean(params.rawCodingSource.value.trim());
    if (hasPrimary || hasSecondary || hasSource) {
      errors.push("無題觀測（open_observation）必須維持未分類，禁止寫入研究方向或分類來源。");
      return { valid: false, errors };
    }
    return {
      valid: true,
      errors: [],
      resolvedForCreate: { primary: null, secondary: [], codingSource: null },
    };
  }

  if (ctx.recordType === "questioned" && ctx.isSpareSlot) {
    const primary = params.rawPrimary.state === "PRESENT" && params.rawPrimary.value.trim()
      ? (params.rawPrimary.value.trim().toUpperCase() as RntcResearchDirectionCode)
      : null;
    const secondary = params.rawSecondary.state === "PRESENT"
      ? params.rawSecondary.value.map((c) => c.trim().toUpperCase() as RntcResearchDirectionCode)
      : [];
    const source = params.rawCodingSource.state === "PRESENT" && params.rawCodingSource.value.trim()
      ? (params.rawCodingSource.value.trim().toUpperCase() as ClassificationCodingSource)
      : null;
    return { valid: true, errors: [], resolvedForCreate: { primary, secondary, codingSource: source } };
  }

  const primaryRaw = params.rawPrimary.state === "PRESENT" ? params.rawPrimary.value.trim().toUpperCase() : "";
  if (!primaryRaw || !DIRECTION_SET.has(primaryRaw)) {
    errors.push("正式有題觀測缺少有效主要研究方向（D01–D12），已阻擋正式回存。");
  }

  const sourceRaw = params.rawCodingSource.state === "PRESENT" ? params.rawCodingSource.value.trim().toUpperCase() : "";
  if (sourceRaw !== "PRE_REGISTERED" && sourceRaw !== "POST_HOC") {
    errors.push("正式有題觀測缺少研究方向分類來源（PRE_REGISTERED 或 POST_HOC），系統禁止自動預設，已阻擋正式回存。");
  }

  const secondaryRaw = params.rawSecondary.state === "PRESENT" ? [...params.rawSecondary.value] : [];
  const normalizedSecondary: RntcResearchDirectionCode[] = [];
  const seenSecondary = new Set<string>();
  for (const code of secondaryRaw) {
    const cleaned = code.trim().toUpperCase();
    if (!DIRECTION_SET.has(cleaned)) {
      errors.push(`次要研究方向包含無效代碼：${code}。`);
    } else if (cleaned === primaryRaw) {
      errors.push(`次要研究方向不得重複包含主方向 ${primaryRaw}。`);
    } else if (seenSecondary.has(cleaned)) {
      errors.push(`次要研究方向包含重複代碼：${cleaned}。`);
    } else {
      seenSecondary.add(cleaned);
      normalizedSecondary.push(cleaned as RntcResearchDirectionCode);
    }
  }

  if (errors.length > 0) return { valid: false, errors };
  return {
    valid: true,
    errors: [],
    resolvedForCreate: {
      primary: primaryRaw as RntcResearchDirectionCode,
      secondary: normalizedSecondary,
      codingSource: sourceRaw as ClassificationCodingSource,
    },
  };
}

/** P0 / P4-R06：雙向檢查 evaluator 與 evaluatorModelLabel 是否錯置 */
export function checkEvaluatorModelConsistency(
  evaluator: AnswerCoverageEvaluator | string | undefined,
  modelLabel: string | null | undefined,
): { consistent: boolean; suspectedEvaluator: AnswerCoverageEvaluator | null; message: string | null } {
  const label = (modelLabel ?? "").trim();
  if (!label || !evaluator) return { consistent: true, suspectedEvaluator: null, message: null };
  const lower = label.toLowerCase();
  const looksLikeGpt = /\b(gpt|chatgpt|o1|o3|o4|openai)\b/.test(lower);
  const looksLikeGemini = /\b(gemini|google|deepmind)\b/.test(lower);

  if (evaluator === "gemini" && looksLikeGpt && !looksLikeGemini) {
    return {
      consistent: false,
      suspectedEvaluator: "chatgpt",
      message: `evaluator 為 gemini，但 evaluatorModelLabel 為「${label}」（疑似 ChatGPT/GPT 模型標籤錯置）。`,
    };
  }
  if (evaluator === "chatgpt" && looksLikeGemini && !looksLikeGpt) {
    return {
      consistent: false,
      suspectedEvaluator: "gemini",
      message: `evaluator 為 chatgpt，但 evaluatorModelLabel 為「${label}」（疑似 Gemini 模型標籤錯置）。`,
    };
  }
  return { consistent: true, suspectedEvaluator: null, message: null };
}

/** P0 / P4-R06：跨 AI 文字重疊人工確認警示（僅比對 chatgpt 與 gemini，排除 human；非污染證明） */
export function detectCrossAiTextOverlap(
  evaluator: AnswerCoverageEvaluator,
  draft: Pick<
    AnswerCoverageDraftInput,
    "answeredContent" | "unansweredContent" | "rationale" | "verificationContent" | "handlingRecommendation"
  >,
  otherEvaluatorAssessments: ReadonlyArray<AnswerCoverageAssessment>,
): { overlappedAssessment: AnswerCoverageAssessment; matchedFields: string[] } | null {
  if (evaluator !== "chatgpt" && evaluator !== "gemini") return null;
  const targetOther: AnswerCoverageEvaluator = evaluator === "chatgpt" ? "gemini" : "chatgpt";
  const fields = [
    "answeredContent",
    "unansweredContent",
    "rationale",
    "verificationContent",
    "handlingRecommendation",
  ] as const;
  for (const other of otherEvaluatorAssessments) {
    if (other.evaluator !== targetOther) continue;
    const matchedFields: string[] = [];
    for (const field of fields) {
      const a = (draft[field] ?? "").trim();
      const b = (other[field] ?? "").trim();
      if (a.length >= 12 && a === b) matchedFields.push(field);
    }
    if (matchedFields.length >= 3) {
      return { overlappedAssessment: other, matchedFields };
    }
  }
  return null;
}

/** P4-R07 / Addendum TASK-06：全部持久化欄位（原 33 欄 + crossAiReviewConfirmation）零排除核對，嚴格區分 KEY_ABSENT 與 EXPLICIT_NULL */
export const ALL_PERSISTED_AC_KEYS: ReadonlyArray<keyof AnswerCoverageAssessment> = [
  "assessmentId", "schemaVersion", "observationId", "recordId", "groupId", "questionOrder", "archiveSetId",
  "ruleVersion", "drawFormulaSnapshot",
  "functionalRole", "postHocFunctionalRole", "primaryResearchDirection", "secondaryResearchDirections", "researchDirectionCodingSource",
  "coverageCode", "limitationReasonCodes", "answeredContent", "unansweredContent", "rationale", "verificationContent", "handlingRecommendation",
  "reviewStatus", "originalRegistrationQualification", "assessmentStage", "evaluator", "evaluatorModelLabel",
  "revisionNumber", "isInitialAssessment", "supersedesAssessmentId", "revisionNote", "crossAiReviewConfirmation",
  "contentFingerprint", "assessedAt", "createdAt",
];

function serializePresenceAwareValue(present: boolean, value: unknown): string {
  if (!present) return "__KEY_ABSENT__";
  if (value === null) return "__EXPLICIT_NULL__";
  return JSON.stringify(value);
}

export function diffFullPersistedFields(
  existing: AnswerCoverageAssessment,
  incomingRaw: Record<string, unknown>,
): {
  status: "exact_resend_skipped" | "id_incomplete_resend_review" | "id_conflict_blocked";
  missingKeys: string[];
  differingKeys: string[];
} {
  const missingKeys: string[] = [];
  const differingKeys: string[] = [];
  for (const key of ALL_PERSISTED_AC_KEYS) {
    const existingHasKey = Object.prototype.hasOwnProperty.call(existing, key) && existing[key] !== undefined;
    const incomingHasKey = Object.prototype.hasOwnProperty.call(incomingRaw, key) && incomingRaw[key] !== undefined;
    if (!incomingHasKey) {
      // 嚴格區分 KEY_ABSENT 與 EXPLICIT_NULL：既有文件有該欄（含顯式 null）但匯入缺少該鍵，歸為缺欄待核
      if (existingHasKey) missingKeys.push(key);
      continue;
    }
    const existingSig = serializePresenceAwareValue(existingHasKey, existing[key]);
    const incomingSig = serializePresenceAwareValue(incomingHasKey, incomingRaw[key]);
    if (existingSig !== incomingSig) {
      differingKeys.push(key);
    }
  }
  if (differingKeys.length > 0) return { status: "id_conflict_blocked", missingKeys, differingKeys };
  if (missingKeys.length > 0) return { status: "id_incomplete_resend_review", missingKeys, differingKeys };
  return { status: "exact_resend_skipped", missingKeys: [], differingKeys: [] };
}

/** P4-R07 / Addendum TASK-06：無 ID 外部匯入之健康單末端前置條件與 29 鍵分類器（嚴格區分 KEY_ABSENT 與 EXPLICIT_NULL） */
export function classifyNoIdExternalImportV12(params: {
  chain: ReadonlyArray<AnswerCoverageAssessment>;
  tipCount: number;
  chainHasBrokenAncestor: boolean;
  incomingRaw: Record<string, unknown>;
  incomingContentFingerprint: string;
}): {
  kind: "exact_resend_skipped" | "pending_manual_review" | "proceed_new_or_revision";
  matchedIds: string[];
  reason: string;
} {
  const { chain, tipCount, chainHasBrokenAncestor, incomingRaw, incomingContentFingerprint } = params;
  if (chain.length > 0 && (tipCount !== 1 || chainHasBrokenAncestor)) {
    return {
      kind: "pending_manual_review",
      matchedIds: chain.map((c) => c.assessmentId),
      reason: "目標題位版本鏈存在平行分支、斷鏈或無有效末端異常，無 ID 外部匯入一律保留待人工核對。",
    };
  }
  const sameFpItems = chain.filter((item) => item.contentFingerprint === incomingContentFingerprint);
  if (sameFpItems.length === 0) {
    return { kind: "proceed_new_or_revision", matchedIds: [], reason: "無相同指紋紀錄，交由版本承接驗證處理。" };
  }
  const missingCritical = (["revisionNumber", "isInitialAssessment", "assessedAt", "reviewStatus"] as const).filter(
    (k) => !Object.prototype.hasOwnProperty.call(incomingRaw, k) || incomingRaw[k] === undefined,
  );
  if (missingCritical.length > 0) {
    return {
      kind: "pending_manual_review",
      matchedIds: sameFpItems.map((x) => x.assessmentId),
      reason: `無 ID 匯入檔缺少必要版本資訊（${missingCritical.join(", ")}），保留待人工核對。`,
    };
  }
  const REQUIRED_KEYS: ReadonlyArray<keyof AnswerCoverageAssessment> = [
    "recordId", "archiveSetId", "groupId", "observationId", "questionOrder",
    "evaluator", "evaluatorModelLabel", "functionalRole", "postHocFunctionalRole",
    "primaryResearchDirection", "secondaryResearchDirections", "researchDirectionCodingSource",
    "coverageCode", "limitationReasonCodes", "answeredContent", "unansweredContent",
    "rationale", "verificationContent", "handlingRecommendation",
    "originalRegistrationQualification", "assessmentStage", "ruleVersion",
    "reviewStatus", "revisionNumber", "isInitialAssessment",
    "supersedesAssessmentId", "revisionNote", "assessedAt", "drawFormulaSnapshot",
  ];
  const exact = sameFpItems.find((existing) =>
    REQUIRED_KEYS.every((k) => {
      const existingHas = Object.prototype.hasOwnProperty.call(existing, k) && existing[k] !== undefined;
      const incomingHas = Object.prototype.hasOwnProperty.call(incomingRaw, k) && incomingRaw[k] !== undefined;
      return serializePresenceAwareValue(existingHas, existing[k]) === serializePresenceAwareValue(incomingHas, incomingRaw[k]);
    }),
  );
  if (exact) {
    return {
      kind: "exact_resend_skipped",
      matchedIds: [exact.assessmentId],
      reason: "健康單末端下 29 項語意、槽位與版本鍵（含存在性與原序）100% 一致，確認為安全重送略過。",
    };
  }
  return {
    kind: "pending_manual_review",
    matchedIds: sameFpItems.map((x) => x.assessmentId),
    reason: "指紋相同但部分欄位、存在性或版本資訊不完全一致，保留待人工核對（不合併、不刪改）。",
  };
}

export function validateAnswerCoverageDraft(draft: AnswerCoverageDraftInput): AnswerCoverageValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const isHistoricalRestore = draft.writeMode === "restore_historical";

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

  // P0 / P4-R06：雙向評估者與模型標籤檢查（新建阻擋；歷史還原警示保留）
  const modelCheck = checkEvaluatorModelConsistency(draft.evaluator, draft.evaluatorModelLabel);
  if (!modelCheck.consistent && modelCheck.message) {
    if (isHistoricalRestore) {
      warnings.push(`[P0歷史異常保留] ${modelCheck.message}`);
    } else {
      errors.push(`[P0阻擋] ${modelCheck.message}`);
    }
  }

  // P1 / Addendum TASK-01：若具備 rawDirectionPresence 與 observationContext，執行精確分流檢核
  if (draft.rawDirectionPresence) {
    const dirCheck = validateAndResolveDirectionFieldsV12({
      mode: isHistoricalRestore ? "restore_historical" : "create_or_revise",
      rawPrimary: draft.rawDirectionPresence.primary,
      rawSecondary: draft.rawDirectionPresence.secondary,
      rawCodingSource: draft.rawDirectionPresence.codingSource,
      observationContext: draft.observationContext,
    });
    if (!dirCheck.valid) errors.push(...dirCheck.errors);
  } else if (
    !isHistoricalRestore
    && (draft.primaryResearchDirection || (draft.secondaryResearchDirections?.length ?? 0) > 0)
    && !draft.researchDirectionCodingSource
  ) {
    errors.push("[P1阻擋] 新建或修訂有題 AC 缺少研究方向分類來源（PRE_REGISTERED 或 POST_HOC），禁止自動預設。");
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
