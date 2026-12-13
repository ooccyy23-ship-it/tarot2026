import { normalizeTarotCardName } from "../../../data/tarotCardCatalog";
import type { ParsedTarotRecord, TarotOrientation } from "../../records/types/tarotRecord";
import {
  AC_RULE_VERSION,
  makeAnswerCoverageSlotKey,
  type AnswerCoverageAssessment,
  type AnswerCoverageDraftInput,
  type AnswerCoverageEvaluator,
  type RntcFunctionalRoleCode,
} from "../types/answerCoverage";
import {
  buildAnswerCoverageContentFingerprint,
  normalizeReasonCodes,
  normalizeSecondaryDirections,
  resolveStrictReadOnlyFunctionalRole,
  validateAnswerCoverageDraft,
} from "./answerCoverageValidation";
import {
  appendAnswerCoverageAssessment,
  getEvaluatorChainForSlot,
  listAnswerCoverageAssessments,
} from "../storage/answerCoverageStorage";

export type AnswerCoverageExportPayload = {
  schemaVersion: 1;
  app: "tarot2026";
  exportType: "answer_coverage_assessments";
  ruleVersion: string;
  exportedAt: string;
  summary: {
    assessmentCount: number;
    uniqueSlotCount: number;
    evaluators: AnswerCoverageEvaluator[];
  };
  assessments: AnswerCoverageAssessment[];
};

export type AcImportPreviewItemStatus =
  | "new_initial"
  | "append_revision"
  | "duplicate_skipped"
  | "error";

export type AcImportPreviewItem = {
  index: number;
  status: AcImportPreviewItemStatus;
  draft: AnswerCoverageDraftInput | null;
  errors: string[];
  warnings: string[];
  resolvedSummary: string;
};

export type AcImportPreviewResult = {
  validJson: boolean;
  fatalError?: string;
  hasBlockingErrors: boolean;
  unverifiedCardCount: number;
  missingDirectionCount: number;
  inheritedDirectionCount: number;
  items: AcImportPreviewItem[];
  counts: {
    newInitial: number;
    appendRevision: number;
    duplicateSkipped: number;
    errors: number;
  };
};

/** 標準化單一研究面向代碼（接受 D01–D12、大小寫或附中文標籤如 "D04 關係循環機制"；無效值原樣回傳供驗證阻擋） */
function normalizeDirectionCodeToken(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) return "";
  if (/^D(0[1-9]|1[0-2])$/.test(cleaned)) return cleaned;
  const prefixed = cleaned.match(/^(D(?:0[1-9]|1[0-2]))(?:\s|[｜|:：\-—(（])/);
  if (prefixed) return prefixed[1];
  return cleaned;
}

function formatDirectionSummaryTag(
  primary: string | null | undefined,
  secondary: ReadonlyArray<string>,
  isNonApplicable: boolean,
): string {
  if (primary && secondary.length > 0) return `${primary}+${secondary.join("/")}`;
  if (primary) return primary;
  if (secondary.length > 0) return `次${secondary.join("/")}`;
  return isNonApplicable ? "AC-X" : "⚠未填12面向";
}

const ORIENTATION_LABEL_BY_CODE: Record<TarotOrientation, "正位" | "逆位"> = {
  upright: "正位",
  reversed: "逆位",
};

/** 依系統既有標準化規則解析正逆位（正式值為 upright / reversed，亦對應既有中文標記 正位 / 逆位） */
export function normalizeExpectedOrientation(raw: string): TarotOrientation | null {
  const cleaned = raw.trim();
  const lower = cleaned.toLowerCase();
  if (lower === "upright" || cleaned === "正位") return "upright";
  if (lower === "reversed" || cleaned === "逆位") return "reversed";
  return null;
}

/** 解析題序欄位（支援 questionOrder 及常見外部 AI 別名與 "Q1" / "第1題" 格式） */
function parseQuestionOrderInput(obj: Record<string, unknown>): number {
  const candidate =
    obj.questionOrder
    ?? obj.position
    ?? obj.cardOrder
    ?? obj.slot
    ?? obj.order
    ?? obj.questionIndex
    ?? obj.cardPosition
    ?? obj.questionNo
    ?? obj.cardIndex;
  if (typeof candidate === "number") return candidate;
  if (typeof candidate === "string") {
    const trimmed = candidate.trim();
    const match = trimmed.match(/^(?:[Qq#]|第)?\s*0*([1-5])\s*題?$/);
    if (match) return Number(match[1]);
    return Number(trimmed);
  }
  return Number.NaN;
}

/** 標準化評估者身分（例如將 "ChatGPT GPT-6.2" 拆為 evaluator="chatgpt" 與 modelLabel="GPT-6.2"） */
function normalizeEvaluatorInput(
  rawEvaluator: string,
  rawModelLabel: string,
): { evaluator: string; modelLabel: string } {
  const trimmed = rawEvaluator.trim();
  const lower = trimmed.toLowerCase();
  if (lower === "chatgpt" || lower === "gemini") {
    return { evaluator: lower, modelLabel: rawModelLabel };
  }
  if (/^(?:chatgpt|openai|gpt[\s\-_/0-9])/i.test(trimmed)) {
    const extracted = trimmed
      .replace(/^(?:chatgpt|openai)\s*[:\-_/()]*\s*/i, "")
      .replace(/[)]+$/, "")
      .trim();
    return {
      evaluator: "chatgpt",
      modelLabel: rawModelLabel || extracted,
    };
  }
  if (/^gemini(?:\b|[\s\-_/0-9])/i.test(trimmed)) {
    return {
      evaluator: "gemini",
      modelLabel: rawModelLabel || trimmed,
    };
  }
  return { evaluator: lower, modelLabel: rawModelLabel };
}

/** 判斷是否為無題觀測或未指定用途之備用牌（依 AC-X 治理，不納入一般有題評估） */
export function isNonQuestionedOrSpareSlot(record: ParsedTarotRecord): boolean {
  if (record.recordType === "open_observation") return true;
  const trimmed = record.questionText.trim();
  if (!trimmed) return true;
  return /^備用(?:牌|位)?(?:[:：\s｜|\-－]|$)/.test(trimmed);
}

/** 依原始觀測題組動態產生 AC Draft 0.1 JSON 模板（不預設 AI 評估結果，預帶核對欄位） */
export function buildGroupAnswerCoverageJsonTemplate(
  groupRecords: ReadonlyArray<ParsedTarotRecord>,
) {
  return {
    schemaVersion: 1 as const,
    app: "tarot2026" as const,
    exportType: "answer_coverage_assessments" as const,
    ruleVersion: AC_RULE_VERSION,
    assessments: groupRecords.map((rec) => {
      const isArchived = Boolean(rec.archiveSetId);
      const isOpen = rec.recordType === "open_observation" || !rec.questionText.trim();
      const isSpare = !isOpen && isNonQuestionedOrSpareSlot(rec);
      const isNonApplicable = isOpen || isSpare;
      const roleResolution = isNonApplicable
        ? { role: "UNSPECIFIED" as RntcFunctionalRoleCode }
        : resolveStrictReadOnlyFunctionalRole({
            questionText: rec.questionText,
            isOpenObservation: false,
            storedFunctionalRole: rec.functionalRole,
          });
      const recPrimary = rec.primaryResearchDirection ?? null;
      const recSecondary = normalizeSecondaryDirections(recPrimary, rec.secondaryResearchDirections);
      const hasRecDirection = Boolean(recPrimary) || recSecondary.length > 0;
      const recCodingSource = hasRecDirection
        ? (isArchived ? ("POST_HOC" as const) : (rec.researchDirectionCodingSource ?? null))
        : null;
      return {
        observationId: rec.observationCode ?? rec.groupId,
        recordId: rec.id,
        groupId: rec.groupId,
        questionOrder: rec.questionOrder,
        expectedCardName: rec.normalizedCardName || rec.cardName,
        expectedOrientation: rec.orientation,
        archiveSetId: rec.archiveSetId ?? null,
        functionalRole: roleResolution.role,
        postHocFunctionalRole: null,
        primaryResearchDirection: recPrimary,
        secondaryResearchDirections: recSecondary,
        researchDirectionCodingSource: recCodingSource,
        coverageCode: isNonApplicable ? "AC-X" : "",
        answeredContent: "",
        unansweredContent: "",
        limitationReasonCodes: [] as string[],
        rationale: isOpen
          ? "無題觀測不適用有題回答涵蓋評估（AC-X）。"
          : isSpare
            ? "未指定用途之備用牌不適用一般有題回答涵蓋評估（AC-X）。"
            : "",
        verificationContent: "",
        handlingRecommendation: "",
        reviewStatus: "INITIAL" as const,
        assessmentStage: isArchived ? ("POST_HOC" as const) : ("STANDARD_NEW_OBSERVATION" as const),
        evaluator: "",
        evaluatorModelLabel: "",
        ruleVersion: AC_RULE_VERSION,
      };
    }),
  };
}

export function createAnswerCoverageExportPayload(
  assessments: ReadonlyArray<AnswerCoverageAssessment>,
): AnswerCoverageExportPayload {
  const uniqueSlots = new Set(
    assessments.map((item) => makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId)),
  );
  const evaluators = [...new Set(assessments.map((item) => item.evaluator))] as AnswerCoverageEvaluator[];
  return {
    schemaVersion: 1,
    app: "tarot2026",
    exportType: "answer_coverage_assessments",
    ruleVersion: AC_RULE_VERSION,
    exportedAt: new Date().toISOString(),
    summary: {
      assessmentCount: assessments.length,
      uniqueSlotCount: uniqueSlots.size,
      evaluators,
    },
    assessments: [...assessments],
  };
}

export function answerCoverageJsonFilename(scopeTag = "all", date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const safeTag = scopeTag.replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 32) || "all";
  return `tarot-ac-assessments-${safeTag}-${yyyy}${mm}${dd}.json`;
}

export function downloadAnswerCoverageJson(
  assessments: ReadonlyArray<AnswerCoverageAssessment>,
  scopeTag = "all",
): AnswerCoverageExportPayload {
  const payload = createAnswerCoverageExportPayload(assessments);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = answerCoverageJsonFilename(scopeTag);
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return payload;
}

/**
 * 預覽並驗證 AC JSON 批次匯入：
 * - 支援 `{ assessments: [...] }` 封裝格式或直接貼上 JSON 陣列 `[...]`
 * - 若提供 contextRecords，會以 recordId 或 (groupId + questionOrder) 核對原始觀測並鎖定唯讀原始 functionalRole
 * - 偵測冪等重複紀錄（相同 assessmentId 或相同 contentFingerprint）避免產生無意義修訂版
 */
export function previewAnswerCoverageJsonImport(
  rawText: string,
  contextRecords: ReadonlyArray<ParsedTarotRecord> = [],
  existingAssessments: ReadonlyArray<AnswerCoverageAssessment> = listAnswerCoverageAssessments(),
): AcImportPreviewResult {
  const emptyCounts = { newInitial: 0, appendRevision: 0, duplicateSkipped: 0, errors: 0 };
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      validJson: false,
      fatalError: "JSON 語法解析失敗，請確認貼上內容為完整合法的 JSON。",
      hasBlockingErrors: true,
      unverifiedCardCount: 0,
      missingDirectionCount: 0,
      inheritedDirectionCount: 0,
      items: [],
      counts: emptyCounts,
    };
  }

  let rawEntries: unknown[];
  let rootMeta: Record<string, unknown> = {};
  if (Array.isArray(parsed)) {
    rawEntries = parsed;
  } else if (parsed && typeof parsed === "object" && Array.isArray((parsed as { assessments?: unknown }).assessments)) {
    rootMeta = parsed as Record<string, unknown>;
    rawEntries = (parsed as { assessments: unknown[] }).assessments;
  } else {
    return {
      validJson: false,
      fatalError: "JSON 格式需為評估陣列 `[...]` 或包含 `assessments` 陣列的物件。",
      hasBlockingErrors: true,
      unverifiedCardCount: 0,
      missingDirectionCount: 0,
      inheritedDirectionCount: 0,
      items: [],
      counts: emptyCounts,
    };
  }

  if (rawEntries.length === 0) {
    return {
      validJson: false,
      fatalError: "匯入內容不包含任何評估筆數。",
      hasBlockingErrors: true,
      unverifiedCardCount: 0,
      missingDirectionCount: 0,
      inheritedDirectionCount: 0,
      items: [],
      counts: emptyCounts,
    };
  }

  // Track batch-internal fingerprints to stay idempotent even if the same item appears twice in one file
  const simulatedExisting = [...existingAssessments];
  const items: AcImportPreviewItem[] = [];
  const counts = { ...emptyCounts };
  let unverifiedCardCount = 0;
  let missingDirectionCount = 0;
  let inheritedDirectionCount = 0;

  rawEntries.forEach((raw, index) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      counts.errors += 1;
      items.push({
        index,
        status: "error",
        draft: null,
        errors: [`第 ${index + 1} 筆不是有效的 JSON 物件。`],
        warnings: [],
        resolvedSummary: `第 ${index + 1} 筆（格式錯誤）`,
      });
      return;
    }

    const obj = raw as Record<string, unknown>;
    const pickString = (key: string, altKey?: string): string => {
      const itemVal = obj[key];
      if (typeof itemVal === "string" && itemVal.trim()) return itemVal.trim();
      if (altKey) {
        const itemAlt = obj[altKey];
        if (typeof itemAlt === "string" && itemAlt.trim()) return itemAlt.trim();
      }
      const rootVal = rootMeta[key];
      if (typeof rootVal === "string" && rootVal.trim()) return rootVal.trim();
      if (altKey) {
        const rootAlt = rootMeta[altKey];
        if (typeof rootAlt === "string" && rootAlt.trim()) return rootAlt.trim();
      }
      return "";
    };

    const hasExplicitArchiveSetField =
      (Object.prototype.hasOwnProperty.call(obj, "archiveSetId") && obj.archiveSetId !== undefined)
      || (Object.prototype.hasOwnProperty.call(rootMeta, "archiveSetId") && rootMeta.archiveSetId !== undefined);
    const rawArchiveSetId = pickString("archiveSetId") || null;
    const rawRecordId = typeof obj.recordId === "string" ? obj.recordId.trim() : "";
    const rawGroupId = pickString("groupId");
    const rawObservationId = pickString("observationId");
    const rawOrder = parseQuestionOrderInput(obj);

    const rawExpectedCardName = (
      typeof obj.expectedCardName === "string" && obj.expectedCardName.trim()
        ? obj.expectedCardName
        : typeof obj.cardName === "string" && obj.cardName.trim()
          ? obj.cardName
          : typeof obj.card === "string"
            ? obj.card
            : ""
    ).trim();
    const rawExpectedOrientation = (
      typeof obj.expectedOrientation === "string" && obj.expectedOrientation.trim()
        ? obj.expectedOrientation
        : typeof obj.orientation === "string" && obj.orientation.trim()
          ? obj.orientation
          : typeof obj.orientationLabel === "string"
            ? obj.orientationLabel
            : ""
    ).trim();
    const normalizedExpectedCardForMatch = rawExpectedCardName ? normalizeTarotCardName(rawExpectedCardName) : null;
    const normalizedExpectedOrientationForMatch = rawExpectedOrientation ? normalizeExpectedOrientation(rawExpectedOrientation) : null;

    const matchingErrors: string[] = [];
    const warnings: string[] = [];
    let matchedRecord: ParsedTarotRecord | undefined;

    if (contextRecords.length > 0) {
      const scopedRecords = hasExplicitArchiveSetField
        ? contextRecords.filter((rec) => (rec.archiveSetId ?? null) === rawArchiveSetId)
        : contextRecords;

      const matchesObsId = (rec: ParsedTarotRecord, obsId: string): boolean =>
        rec.observationCode === obsId || rec.groupId === obsId;

      const matchesExpectedCardAndOrientation = (rec: ParsedTarotRecord): boolean => {
        if (!normalizedExpectedCardForMatch || !normalizedExpectedOrientationForMatch) return false;
        const actualCard = normalizeTarotCardName(rec.normalizedCardName || rec.cardName) ?? rec.normalizedCardName;
        return normalizedExpectedCardForMatch === actualCard && normalizedExpectedOrientationForMatch === rec.orientation;
      };

      let candidates: ParsedTarotRecord[] = [];
      let unscopedCandidates: ParsedTarotRecord[] = [];

      if (rawGroupId && Number.isInteger(rawOrder)) {
        const groupMatches = scopedRecords.filter(
          (rec) => rec.groupId === rawGroupId && rec.questionOrder === rawOrder,
        );
        unscopedCandidates = contextRecords.filter(
          (rec) => rec.groupId === rawGroupId && rec.questionOrder === rawOrder,
        );
        if (rawObservationId) {
          const obsMatches = scopedRecords.filter(
            (rec) => matchesObsId(rec, rawObservationId) && rec.questionOrder === rawOrder,
          );
          const consistent = groupMatches.filter((rec) => matchesObsId(rec, rawObservationId));
          if (groupMatches.length > 0 && consistent.length === 0) {
            matchingErrors.push(
              `groupId（${rawGroupId}）與 observationId（${rawObservationId}）指向不同原始觀測群組，已阻擋匯入。`,
            );
          } else if (groupMatches.length === 0 && obsMatches.length > 0) {
            if (rawGroupId === rawObservationId) {
              candidates = obsMatches;
            } else {
              matchingErrors.push(
                `groupId（${rawGroupId}）與 observationId（${rawObservationId}）不一致（找不到該 groupId），已阻擋匯入。`,
              );
            }
          } else {
            candidates = consistent;
          }
        } else {
          candidates = groupMatches;
        }
      } else if (rawObservationId && Number.isInteger(rawOrder)) {
        candidates = scopedRecords.filter(
          (rec) => matchesObsId(rec, rawObservationId) && rec.questionOrder === rawOrder,
        );
        unscopedCandidates = contextRecords.filter(
          (rec) => matchesObsId(rec, rawObservationId) && rec.questionOrder === rawOrder,
        );
      } else if (rawRecordId) {
        candidates = scopedRecords.filter((rec) => rec.id === rawRecordId);
        unscopedCandidates = contextRecords.filter((rec) => rec.id === rawRecordId);
      }

      // 免匯出模板相容：在單一題組詳情頁中，若外部 AI JSON 使用自訂群組代碼（如 OBS-YYYYMMDD-HHMM）
      // 但題序＋牌卡名稱＋正逆位（或單組內唯一牌卡＋正逆位）與本頁唯一牌位 100% 核對一致，則自動對應至本頁真實牌位。
      if (matchingErrors.length === 0 && candidates.length === 0) {
        const distinctScopedGroups = new Set(scopedRecords.map((rec) => `${rec.archiveSetId ?? "main"}::${rec.groupId}`));
        if (distinctScopedGroups.size === 1) {
          const verifiedByCard = Number.isInteger(rawOrder)
            ? scopedRecords.filter(
                (rec) => rec.questionOrder === rawOrder && matchesExpectedCardAndOrientation(rec),
              )
            : (normalizedExpectedCardForMatch && normalizedExpectedOrientationForMatch
                ? scopedRecords.filter((rec) => matchesExpectedCardAndOrientation(rec))
                : []);
          if (verifiedByCard.length === 1) {
            candidates = verifiedByCard;
            const extTag = rawGroupId || rawObservationId;
            if (extTag || !Number.isInteger(rawOrder)) {
              warnings.push(
                `外部紀錄代碼${extTag ? `（${extTag}）` : ""}已依本頁 Q${verifiedByCard[0].questionOrder} 牌卡與正逆位完整核對自動對應。`,
              );
            }
          }
        }
      }

      if (matchingErrors.length === 0) {
        if (candidates.length === 0) {
          if (hasExplicitArchiveSetField && unscopedCandidates.length > 0) {
            matchingErrors.push(
              `指定的 archiveSetId（${rawArchiveSetId ?? "null／現行資料"}）與目標觀測所屬資料集（現行／歷史封存）衝突，不得自動切換或合併，已阻擋匯入。`,
            );
          } else if (Number.isInteger(rawOrder) && (rawGroupId || rawObservationId || rawRecordId)) {
            matchingErrors.push(
              `找不到對應的原始觀測牌位（${rawGroupId || rawObservationId || rawRecordId} 第 ${rawOrder} 題），已阻擋匯入。`,
            );
          } else {
            matchingErrors.push("缺少有效的 groupId／observationId 或題序（questionOrder），無法定位原始牌位，已阻擋匯入。");
          }
        } else if (candidates.length > 1) {
          const distinctArchiveScopes = new Set(candidates.map((rec) => rec.archiveSetId ?? "main"));
          if (distinctArchiveScopes.size > 1) {
            matchingErrors.push(
              "現行資料與歷史封存資料存在相同觀測編號衝突，不得自動選擇或合併，請明確指定 archiveSetId 後重試。",
            );
          } else {
            matchingErrors.push(
              `存在 ${candidates.length} 筆可能配對的原始觀測牌位，無法唯一辨識，已阻擋匯入。`,
            );
          }
        } else {
          matchedRecord = candidates[0];
          if (rawRecordId && rawRecordId !== matchedRecord.id) {
            const belongsToAnotherRecord = contextRecords.some((rec) => rec.id === rawRecordId);
            if (!belongsToAnotherRecord && matchesExpectedCardAndOrientation(matchedRecord)) {
              warnings.push(
                `外部 recordId（${rawRecordId}）已依牌位＋牌卡＋正逆位完整核對自動對應至系統牌位。`,
              );
            } else {
              matchingErrors.push(
                `recordId（${rawRecordId}）與對應原始牌位（${matchedRecord.id}）不一致，已阻擋匯入。`,
              );
            }
          }
        }
      }
    }

    // 原始牌卡名稱與正逆位核對（僅供驗證，不修改原始紀錄；缺欄時維持舊版相容並提示警告）

    if (matchedRecord) {
      if (rawExpectedCardName) {
        const normalizedExpectedCard = normalizeTarotCardName(rawExpectedCardName);
        const normalizedActualCard =
          normalizeTarotCardName(matchedRecord.normalizedCardName || matchedRecord.cardName)
          ?? matchedRecord.normalizedCardName;
        if (!normalizedExpectedCard) {
          matchingErrors.push(`expectedCardName「${rawExpectedCardName}」不在系統標準 78 張牌名中。`);
        } else if (normalizedExpectedCard !== normalizedActualCard) {
          matchingErrors.push(
            `牌卡核對不符：JSON 為「${rawExpectedCardName}」（標準化：${normalizedExpectedCard}），原始紀錄為「${normalizedActualCard}」。`,
          );
        }
      }

      if (rawExpectedOrientation) {
        const normalizedExpectedOrientation = normalizeExpectedOrientation(rawExpectedOrientation);
        if (!normalizedExpectedOrientation) {
          matchingErrors.push(
            `expectedOrientation「${rawExpectedOrientation}」無效，正式值僅接受 upright / reversed（或系統標記 正位 / 逆位）。`,
          );
        } else if (normalizedExpectedOrientation !== matchedRecord.orientation) {
          matchingErrors.push(
            `正逆位核對不符：JSON 為「${rawExpectedOrientation}」（${ORIENTATION_LABEL_BY_CODE[normalizedExpectedOrientation]}），原始紀錄為「${matchedRecord.orientation}」（${ORIENTATION_LABEL_BY_CODE[matchedRecord.orientation]}）。`,
          );
        }
      }

      if (!rawExpectedCardName && !rawExpectedOrientation) {
        unverifiedCardCount += 1;
        warnings.push("未提供 expectedCardName 與 expectedOrientation（舊版相容模式），尚未進行原始牌卡與正逆位核對。");
      } else if (!rawExpectedCardName) {
        unverifiedCardCount += 1;
        warnings.push("未提供 expectedCardName，尚未進行原始牌卡名稱核對。");
      } else if (!rawExpectedOrientation) {
        unverifiedCardCount += 1;
        warnings.push("未提供 expectedOrientation，尚未進行原始正逆位核對。");
      }
    } else if (rawExpectedCardName || rawExpectedOrientation) {
      // 即使未提供 contextRecords，仍驗證欄位格式合法性
      if (rawExpectedCardName && !normalizeTarotCardName(rawExpectedCardName)) {
        matchingErrors.push(`expectedCardName「${rawExpectedCardName}」不在系統標準 78 張牌名中。`);
      }
      if (rawExpectedOrientation && !normalizeExpectedOrientation(rawExpectedOrientation)) {
        matchingErrors.push(
          `expectedOrientation「${rawExpectedOrientation}」無效，正式值僅接受 upright / reversed（或系統標記 正位 / 逆位）。`,
        );
      }
    }

    const resolvedRecordId = matchedRecord?.id ?? rawRecordId;
    const resolvedGroupId = matchedRecord?.groupId ?? rawGroupId;
    const resolvedOrder = matchedRecord?.questionOrder ?? rawOrder;
    const resolvedArchiveSetId = matchedRecord ? (matchedRecord.archiveSetId ?? null) : rawArchiveSetId;
    const resolvedObservationId =
      rawObservationId
      || matchedRecord?.observationCode
      || resolvedGroupId;

    // 原始功能位嚴格唯讀核對：禁止依中文關鍵字或題序推論；原始欄位與題目標記衝突時直接阻擋
    let resolvedFunctionalRole: RntcFunctionalRoleCode =
      (typeof obj.functionalRole === "string" && obj.functionalRole.trim()
        ? (obj.functionalRole.trim().toUpperCase() as RntcFunctionalRoleCode)
        : "UNSPECIFIED");
    if (matchedRecord) {
      const roleResolution = resolveStrictReadOnlyFunctionalRole({
        questionText: matchedRecord.questionText,
        isOpenObservation: matchedRecord.recordType === "open_observation",
        storedFunctionalRole: matchedRecord.functionalRole,
      });
      if (roleResolution.source === "conflict") {
        matchingErrors.push(roleResolution.conflictMessage ?? "原始功能位欄位與題目明確標記衝突，已阻擋匯入。");
      } else if (roleResolution.role !== "UNSPECIFIED") {
        if (resolvedFunctionalRole !== "UNSPECIFIED" && resolvedFunctionalRole !== roleResolution.role) {
          warnings.push(`匯入功能位（${resolvedFunctionalRole}）與原始鎖定功能位（${roleResolution.role}）不同，已依唯讀核對原則保留原始功能位 ${roleResolution.role}。`);
        }
        resolvedFunctionalRole = roleResolution.role;
      }
    }

    const pickStringKeys = (...keys: string[]): string => {
      for (const key of keys) {
        const itemVal = obj[key];
        if (typeof itemVal === "string" && itemVal.trim()) return itemVal.trim();
      }
      for (const key of keys) {
        const rootVal = rootMeta[key];
        if (typeof rootVal === "string" && rootVal.trim()) return rootVal.trim();
      }
      return "";
    };

    const pickStringArrayKeys = (...keys: string[]): string[] => {
      for (const key of keys) {
        if (Array.isArray(obj[key])) {
          return (obj[key] as unknown[]).filter((v): v is string => typeof v === "string" && Boolean(v.trim()));
        }
      }
      for (const key of keys) {
        if (Array.isArray(rootMeta[key])) {
          return (rootMeta[key] as unknown[]).filter((v): v is string => typeof v === "string" && Boolean(v.trim()));
        }
      }
      return [];
    };

    const rawCombinedDirections = pickStringArrayKeys("researchDirections", "directions")
      .map((token) => normalizeDirectionCodeToken(token))
      .filter(Boolean);
    const rawPrimaryToken = normalizeDirectionCodeToken(
      pickStringKeys("primaryResearchDirection", "researchDirection", "primaryDirection"),
    ) || rawCombinedDirections[0] || "";
    const explicitSecondaryTokens = pickStringArrayKeys("secondaryResearchDirections", "secondaryDirections")
      .map((token) => normalizeDirectionCodeToken(token))
      .filter(Boolean);
    const rawSecondaryTokens = explicitSecondaryTokens.length > 0
      ? explicitSecondaryTokens
      : rawCombinedDirections.length > 1
        ? rawCombinedDirections.slice(1)
        : [];
    const rawDirectionCodingSource = pickString("researchDirectionCodingSource").toUpperCase();

    let resolvedPrimaryDirection = rawPrimaryToken
      ? (rawPrimaryToken as AnswerCoverageDraftInput["primaryResearchDirection"])
      : null;
    let resolvedSecondaryDirections = rawSecondaryTokens as AnswerCoverageDraftInput["secondaryResearchDirections"];
    let resolvedDirectionCodingSource: AnswerCoverageDraftInput["researchDirectionCodingSource"] =
      rawDirectionCodingSource === "PRE_REGISTERED" || rawDirectionCodingSource === "POST_HOC"
        ? rawDirectionCodingSource
        : null;

    // 若匯入 JSON 未填寫十二大研究面向，但對應原始題組本身已登記面向，自動唯讀繼承避免遺失分類
    if (!resolvedPrimaryDirection && (!resolvedSecondaryDirections || resolvedSecondaryDirections.length === 0) && matchedRecord) {
      const recPrimary = matchedRecord.primaryResearchDirection ?? null;
      const recSecondary = normalizeSecondaryDirections(recPrimary, matchedRecord.secondaryResearchDirections);
      if (recPrimary || recSecondary.length > 0) {
        resolvedPrimaryDirection = recPrimary;
        resolvedSecondaryDirections = recSecondary;
        resolvedDirectionCodingSource = resolvedArchiveSetId
          ? "POST_HOC"
          : (matchedRecord.researchDirectionCodingSource ?? null);
        inheritedDirectionCount += 1;
        warnings.push(
          `JSON 未填十二大研究面向，已自動繼承原始題組登記之面向（${formatDirectionSummaryTag(recPrimary, recSecondary, false)}）。`,
        );
      }
    }

    const rawReviewStatus = pickString("reviewStatus").toUpperCase();
    const rawAssessmentStage = pickString("assessmentStage").toUpperCase();
    const rawOrigQual = typeof obj.originalRegistrationQualification === "string"
      ? obj.originalRegistrationQualification.trim().toUpperCase()
      : "";
    const rawEvaluator = pickString("evaluator");
    const rawEvaluatorModelLabel = pickString("evaluatorModelLabel");
    const normalizedEval = normalizeEvaluatorInput(rawEvaluator, rawEvaluatorModelLabel);
    const rawRuleVersion = pickString("ruleVersion");
    const rawAssessedAt = pickString("assessedAt", "assessmentDate");
    const resolvedCoverageCode = (typeof obj.coverageCode === "string" ? obj.coverageCode.trim().toUpperCase() : "") as AnswerCoverageDraftInput["coverageCode"];

    if (!resolvedPrimaryDirection && (!resolvedSecondaryDirections || resolvedSecondaryDirections.length === 0) && resolvedCoverageCode !== "AC-X") {
      missingDirectionCount += 1;
      warnings.push("未填寫十二大研究面向（primaryResearchDirection 為空，匯入後將歸入未分類）。");
    }

    const draft: AnswerCoverageDraftInput = {
      assessmentId: typeof obj.assessmentId === "string" && obj.assessmentId.trim() ? obj.assessmentId.trim() : undefined,
      observationId: resolvedObservationId,
      recordId: resolvedRecordId,
      groupId: resolvedGroupId,
      questionOrder: resolvedOrder,
      archiveSetId: resolvedArchiveSetId,
      drawFormulaSnapshot:
        obj.drawFormulaSnapshot === "plan_b" || obj.drawFormulaSnapshot === "plan_a" || obj.drawFormulaSnapshot === "unknown"
          ? obj.drawFormulaSnapshot
          : undefined,
      functionalRole: resolvedFunctionalRole,
      postHocFunctionalRole:
        typeof obj.postHocFunctionalRole === "string" && obj.postHocFunctionalRole.trim()
          ? (obj.postHocFunctionalRole.trim().toUpperCase() as Exclude<RntcFunctionalRoleCode, "UNSPECIFIED">)
          : null,
      primaryResearchDirection: resolvedPrimaryDirection,
      secondaryResearchDirections: resolvedSecondaryDirections,
      researchDirectionCodingSource: resolvedDirectionCodingSource,
      coverageCode: resolvedCoverageCode,
      answeredContent: typeof obj.answeredContent === "string"
        ? obj.answeredContent
        : (typeof obj.answered === "string" ? obj.answered : ""),
      unansweredContent: typeof obj.unansweredContent === "string"
        ? obj.unansweredContent
        : (typeof obj.unanswered === "string" ? obj.unanswered : ""),
      limitationReasonCodes: Array.isArray(obj.limitationReasonCodes)
        ? (obj.limitationReasonCodes.filter((v): v is string => typeof v === "string").map((v) => v.trim().toUpperCase()) as AnswerCoverageDraftInput["limitationReasonCodes"])
        : [],
      rationale: typeof obj.rationale === "string" ? obj.rationale : "",
      verificationContent: typeof obj.verificationContent === "string"
        ? obj.verificationContent
        : (typeof obj.verification === "string" ? obj.verification : ""),
      handlingRecommendation: typeof obj.handlingRecommendation === "string"
        ? obj.handlingRecommendation
        : (typeof obj.recommendation === "string" ? obj.recommendation : ""),
      reviewStatus: rawReviewStatus
        ? (rawReviewStatus as AnswerCoverageDraftInput["reviewStatus"])
        : undefined,
      originalRegistrationQualification:
        rawOrigQual === "PRE_REGISTERED"
        || rawOrigQual === "POST_HOC"
        || rawOrigQual === "UNKNOWN"
          ? rawOrigQual
          : undefined,
      assessmentStage:
        rawAssessmentStage === "STANDARD_NEW_OBSERVATION" || rawAssessmentStage === "POST_HOC"
          ? rawAssessmentStage
          : (resolvedArchiveSetId ? "POST_HOC" : "STANDARD_NEW_OBSERVATION"),
      evaluator: normalizedEval.evaluator as AnswerCoverageEvaluator,
      evaluatorModelLabel: normalizedEval.modelLabel || undefined,
      ruleVersion: rawRuleVersion || AC_RULE_VERSION,
      revisionNote: typeof obj.revisionNote === "string" ? obj.revisionNote : undefined,
      assessedAt: rawAssessedAt || undefined,
    };

    const validation = validateAnswerCoverageDraft(draft);
    const mergedErrors = [...matchingErrors, ...validation.errors];
    const mergedWarnings = [...warnings, ...validation.warnings];
    const directionTag = formatDirectionSummaryTag(
      draft.primaryResearchDirection,
      normalizeSecondaryDirections(draft.primaryResearchDirection, draft.secondaryResearchDirections),
      draft.coverageCode === "AC-X",
    );
    const summaryLabel = `${draft.groupId || draft.observationId || "?"} Q${Number.isInteger(draft.questionOrder) ? draft.questionOrder : "?"} · ${draft.evaluator || "?"} · ${draft.coverageCode || "?"} · ${directionTag}`;

    if (mergedErrors.length > 0) {
      counts.errors += 1;
      items.push({
        index,
        status: "error",
        draft,
        errors: mergedErrors,
        warnings: mergedWarnings,
        resolvedSummary: summaryLabel,
      });
      return;
    }

    const chain = getEvaluatorChainForSlot(simulatedExisting, draft.recordId, resolvedArchiveSetId, draft.evaluator);
    const isInitial = chain.length === 0;
    const resolvedReviewStatus =
      draft.reviewStatus && !(isInitial && draft.reviewStatus === "REVISED")
        ? draft.reviewStatus
        : isInitial
          ? "INITIAL"
          : "REVISED";

    const normalizedPrimary = draft.primaryResearchDirection ?? null;
    const normalizedSecondary = normalizeSecondaryDirections(normalizedPrimary, draft.secondaryResearchDirections);
    const normalizedDirectionSource =
      normalizedPrimary || normalizedSecondary.length > 0
        ? (draft.researchDirectionCodingSource ?? (resolvedArchiveSetId ? "POST_HOC" : "PRE_REGISTERED"))
        : null;
    const normalizedOrigQual =
      draft.originalRegistrationQualification ?? (draft.functionalRole !== "UNSPECIFIED" ? "PRE_REGISTERED" : "UNKNOWN");
    const normalizedStage = draft.assessmentStage ?? (resolvedArchiveSetId ? "POST_HOC" : "STANDARD_NEW_OBSERVATION");

    const fp = buildAnswerCoverageContentFingerprint({
      recordId: draft.recordId,
      archiveSetId: resolvedArchiveSetId,
      evaluator: draft.evaluator,
      functionalRole: draft.functionalRole,
      postHocFunctionalRole: draft.postHocFunctionalRole ?? null,
      primaryResearchDirection: normalizedPrimary,
      secondaryResearchDirections: normalizedSecondary,
      researchDirectionCodingSource: normalizedDirectionSource,
      coverageCode: draft.coverageCode,
      answeredContent: draft.answeredContent ?? "",
      unansweredContent: draft.unansweredContent ?? "",
      limitationReasonCodes: normalizeReasonCodes(draft.limitationReasonCodes ?? []),
      rationale: draft.rationale,
      verificationContent: draft.verificationContent ?? "",
      handlingRecommendation: draft.handlingRecommendation ?? "",
      reviewStatus: resolvedReviewStatus,
      originalRegistrationQualification: normalizedOrigQual,
      assessmentStage: normalizedStage,
      ruleVersion: draft.ruleVersion ?? AC_RULE_VERSION,
    });

    const dupById = draft.assessmentId && simulatedExisting.some((item) => item.assessmentId === draft.assessmentId);
    const dupByFp = chain.some((item) => item.contentFingerprint === fp);

    if (dupById || dupByFp) {
      counts.duplicateSkipped += 1;
      items.push({
        index,
        status: "duplicate_skipped",
        draft,
        errors: [],
        warnings: mergedWarnings,
        resolvedSummary: `${summaryLabel}（相同內容，冪等略過）`,
      });
      return;
    }

    const status: AcImportPreviewItemStatus = isInitial ? "new_initial" : "append_revision";
    if (status === "new_initial") counts.newInitial += 1;
    else counts.appendRevision += 1;

    // Push synthetic entry into simulatedExisting so duplicate entries inside the same import file are caught
    simulatedExisting.push({
      assessmentId: draft.assessmentId ?? `sim_${index}`,
      schemaVersion: 1,
      observationId: draft.observationId,
      recordId: draft.recordId,
      groupId: draft.groupId,
      questionOrder: draft.questionOrder,
      archiveSetId: resolvedArchiveSetId,
      functionalRole: draft.functionalRole,
      postHocFunctionalRole: draft.postHocFunctionalRole ?? null,
      primaryResearchDirection: normalizedPrimary,
      secondaryResearchDirections: normalizedSecondary,
      researchDirectionCodingSource: normalizedDirectionSource,
      coverageCode: draft.coverageCode,
      answeredContent: draft.answeredContent,
      unansweredContent: draft.unansweredContent,
      limitationReasonCodes: normalizeReasonCodes(draft.limitationReasonCodes ?? []),
      rationale: draft.rationale,
      verificationContent: draft.verificationContent ?? "",
      handlingRecommendation: draft.handlingRecommendation ?? "",
      reviewStatus: resolvedReviewStatus,
      originalRegistrationQualification: normalizedOrigQual,
      assessmentStage: normalizedStage,
      evaluator: draft.evaluator,
      ruleVersion: draft.ruleVersion ?? AC_RULE_VERSION,
      revisionNumber: chain.length + 1,
      isInitialAssessment: isInitial,
      supersedesAssessmentId: chain.length > 0 ? chain[chain.length - 1].assessmentId : null,
      contentFingerprint: fp,
      assessedAt: draft.assessedAt ?? "",
      createdAt: "",
    });

    items.push({
      index,
      status,
      draft,
      errors: [],
      warnings: mergedWarnings,
      resolvedSummary: status === "new_initial" ? `${summaryLabel}（建立首評 v1）` : `${summaryLabel}（追加修訂 v${chain.length + 1}）`,
    });
  });

  return {
    validJson: true,
    hasBlockingErrors: counts.errors > 0,
    unverifiedCardCount,
    missingDirectionCount,
    inheritedDirectionCount,
    items,
    counts,
  };
}

export function commitAnswerCoverageJsonImport(preview: AcImportPreviewResult): {
  createdInitial: number;
  appendedRevision: number;
  duplicateSkipped: number;
  blocked: boolean;
} {
  if (!preview.validJson || preview.counts.errors > 0 || preview.hasBlockingErrors) {
    return { createdInitial: 0, appendedRevision: 0, duplicateSkipped: 0, blocked: true };
  }

  let createdInitial = 0;
  let appendedRevision = 0;
  let duplicateSkipped = 0;

  for (const item of preview.items) {
    if (!item.draft || item.status === "error" || item.status === "duplicate_skipped") {
      if (item.status === "duplicate_skipped") duplicateSkipped += 1;
      continue;
    }
    const outcome = appendAnswerCoverageAssessment(item.draft);
    if (outcome.status === "created_initial") createdInitial += 1;
    else if (outcome.status === "appended_revision") appendedRevision += 1;
    else duplicateSkipped += 1;
  }

  return { createdInitial, appendedRevision, duplicateSkipped, blocked: false };
}
