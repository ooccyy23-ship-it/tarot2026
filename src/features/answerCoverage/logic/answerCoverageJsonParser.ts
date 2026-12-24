import type { ParsedTarotRecord, TarotOrientation } from "../../records/types/tarotRecord";
import type {
  AnswerCoverageDraftInput,
  AnswerCoverageEvaluator,
  CrossSnapshotIdAnomaly,
} from "../types/answerCoverage";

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
  /** P0 / P4-R06：匯入前清楚顯示目標評估層（所有回傳路徑均賦值） */
  targetEvaluators: AnswerCoverageEvaluator[];
  /** P0 / P4-R06：是否存在疑似跨 AI 文字重疊且須本次人工確認之項目 */
  requiresCrossAiHumanConfirmation: boolean;
  /** P0 / P4-R06：跨 AI 重疊比對到的他方評估 ID 清單（供確認快照綁定） */
  matchedOtherEvaluatorAssessmentIds: string[];
  /** P0 / P4-R06：綁定本次確認之批次內容指紋（變更內容即強制重確認） */
  batchContentHash: string;
  /** P4-R07 / Addendum TASK-06：跨快照 ID 差異或完整欄位判重待核清單 */
  crossSnapshotAnomalies: CrossSnapshotIdAnomaly[];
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

export type AcImportPreviewOptions = {
  /** P4-R09：平行比較或新建正式 AC 時強制要求必帶 expectedCardName 與 expectedOrientation */
  requireVerifiedCardAndOrientation?: boolean;
  /** V1.2 修正 03：新平行比較 AC 強制六項完整配對（觀測ID、牌位ID、牌名、正逆位、原始題文、固定功能位），與歷史相容豁免嚴格分流 */
  strictParallelPairing?: boolean;
  /** P4-R05 / P4-R06：歷史還原分流（由受權入口顯式指定，不可由一般 JSON 欄位自填豁免） */
  writeMode?: "create_or_revise" | "restore_historical";
};

export function computeBatchHash(rawText: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < rawText.length; i += 1) {
    h ^= rawText.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** 標準化單一研究面向代碼（接受 D01–D12、大小寫或附中文標籤如 "D04 關係循環機制"；無效值原樣回傳供驗證阻擋） */
export function normalizeDirectionCodeToken(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) return "";
  if (/^D(0[1-9]|1[0-2])$/.test(cleaned)) return cleaned;
  const prefixed = cleaned.match(/^(D(?:0[1-9]|1[0-2]))(?:\s|[｜|:：\-—(（])/);
  if (prefixed) return prefixed[1];
  return cleaned;
}

export function formatDirectionSummaryTag(
  primary: string | null | undefined,
  secondary: ReadonlyArray<string>,
  isNonApplicable: boolean,
): string {
  if (primary && secondary.length > 0) return `${primary}+${secondary.join("/")}`;
  if (primary) return primary;
  if (secondary.length > 0) return `次${secondary.join("/")}`;
  return isNonApplicable ? "AC-X" : "⚠未填12面向";
}

export const ORIENTATION_LABEL_BY_CODE: Record<TarotOrientation, "正位" | "逆位"> = {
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
export function parseQuestionOrderInput(obj: Record<string, unknown>): number {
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
export function normalizeEvaluatorInput(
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
