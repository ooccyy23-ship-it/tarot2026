export type QuestionRoleTone =
  | "obstacle"
  | "condition"
  | "verify"
  | "state"
  | "action"
  | "time"
  | "neutral";

export type CanonicalQuestionRole =
  | "OBSTACLE"
  | "CONDITION"
  | "ACTION"
  | "VERIFY"
  | "STATE"
  | "TIME"
  | "OTHER";

export type ParsedQuestionRoleTag = {
  /** Canonical RNTC functional role used for filtering and analytics grouping. */
  roleTag: string | null;
  /** Exact label rendered inside the row micro-badge (e.g. `OBSTACLE` or `深層擔憂`). */
  displayLabel: string | null;
  roleTone: QuestionRoleTone;
  cleanedText: string;
};

const ENGLISH_ROLE_TAG_PATTERN = /[（(]\s*([A-Z][A-Z0-9_-]{1,20})\s*[）)]/;
const CHINESE_PREFIX_PATTERN = /^([^｜|？?]{2,14})\s*[｜|]\s*(.+)$/;
const TIME_WINDOW_PREFIX_PATTERN = /^\d{3,4}[/-]\d{1,2}[/-]\d{1,2}\s*[－—–\-~～至]\s*(?:\d{3,4}[/-])?\d{1,2}[/-]\d{1,2}\s*[｜|]\s*(.+)$/;
const ARCHIVE_SLOT_PREFIX_PATTERN = /^(?:第\s*\d+\s*(?:牌位|張|題)|位置\s*\d+)$/;

const ENGLISH_TO_CANONICAL: Record<string, { role: CanonicalQuestionRole; tone: QuestionRoleTone }> = {
  OBSTACLE: { role: "OBSTACLE", tone: "obstacle" },
  BLOCK: { role: "OBSTACLE", tone: "obstacle" },
  BOTTLENECK: { role: "OBSTACLE", tone: "obstacle" },
  RISK: { role: "OBSTACLE", tone: "obstacle" },
  LIMIT: { role: "OBSTACLE", tone: "obstacle" },
  CONDITION: { role: "CONDITION", tone: "condition" },
  KEY: { role: "CONDITION", tone: "condition" },
  BRIDGE: { role: "CONDITION", tone: "condition" },
  RESOURCE: { role: "CONDITION", tone: "condition" },
  LEVER: { role: "CONDITION", tone: "condition" },
  VERIFY: { role: "VERIFY", tone: "verify" },
  CHECK: { role: "VERIFY", tone: "verify" },
  SIGNAL: { role: "VERIFY", tone: "verify" },
  OUTCOME: { role: "VERIFY", tone: "verify" },
  EVIDENCE: { role: "VERIFY", tone: "verify" },
  STATE: { role: "STATE", tone: "state" },
  CURRENT: { role: "STATE", tone: "state" },
  CORE: { role: "STATE", tone: "state" },
  STATUS: { role: "STATE", tone: "state" },
  ACTION: { role: "ACTION", tone: "action" },
  MOVE: { role: "ACTION", tone: "action" },
  NEXT: { role: "ACTION", tone: "action" },
  TREND: { role: "ACTION", tone: "action" },
  DIRECTION: { role: "ACTION", tone: "action" },
  TIME: { role: "TIME", tone: "time" },
  WINDOW: { role: "TIME", tone: "time" },
};

const CANONICAL_ROLE_LABELS: Record<string, string> = {
  STATE: "狀態定位",
  OBSTACLE: "阻力擔憂",
  CONDITION: "條件突破",
  ACTION: "行動轉化",
  VERIFY: "現實驗證",
  TIME: "時間窗口",
  OTHER: "其他主題",
};

const KNOWN_ROLE_PRIORITY: Record<string, number> = {
  STATE: 1,
  OBSTACLE: 2,
  CONDITION: 3,
  ACTION: 4,
  VERIFY: 5,
  TIME: 6,
  OTHER: 90,
};

function classifyChinesePrefix(prefix: string): { role: CanonicalQuestionRole; tone: QuestionRoleTone } {
  if (/時間窗口|窗口|時段|備用牌/.test(prefix)) {
    return { role: "TIME", tone: "time" };
  }
  if (/條件|轉換|突破|關鍵|橋樑|能力|資源|門檻|前提/.test(prefix)) {
    return { role: "CONDITION", tone: "condition" };
  }
  if (/驗證|辨識|行為|現實|訊號|指標|核對|結果|證據/.test(prefix)) {
    return { role: "VERIFY", tone: "verify" };
  }
  if (/擔憂|阻力|阻礙|限制|卡點|恐懼|風險|衝突|矛盾|壓力|瓶頸|防備|防衛/.test(prefix)) {
    return { role: "OBSTACLE", tone: "obstacle" };
  }
  if (/行動|轉化|推進|動能|選擇|趨勢|走向|接觸|表達|互動|節奏/.test(prefix)) {
    return { role: "ACTION", tone: "action" };
  }
  if (/期盼|結構|定位|角色|狀態|內在|心理|意義|核心|情感|需求|認知|視角|特質/.test(prefix)) {
    return { role: "STATE", tone: "state" };
  }
  return { role: "OTHER", tone: "neutral" };
}

export function getQuestionRoleTone(tag: string): QuestionRoleTone {
  const upper = tag.toUpperCase();
  if (upper in ENGLISH_TO_CANONICAL) return ENGLISH_TO_CANONICAL[upper].tone;
  return "neutral";
}

export function getQuestionRoleSubtitle(tag: string): string {
  return CANONICAL_ROLE_LABELS[tag.toUpperCase()] ?? "";
}

export function getQuestionRoleSortOrder(tag: string): number {
  return KNOWN_ROLE_PRIORITY[tag.toUpperCase()] ?? 99;
}

/**
 * Extracts a structured role tag from a question string without mutating stored data.
 * Supports:
 * 1) Parenthesized uppercase English tags: `(OBSTACLE)` / `（CONDITION）` / `(VERIFY)`
 * 2) Short structured Chinese prefixes before `｜` / `|`: e.g. `深層擔憂｜...`, `行動轉化｜...`
 */
export function parseQuestionRoleTag(questionText: string | undefined | null): ParsedQuestionRoleTag {
  const raw = (questionText ?? "").trim();
  if (!raw) {
    return { roleTag: null, displayLabel: null, roleTone: "neutral", cleanedText: "" };
  }

  // 1) Explicit uppercase English tag in parentheses
  const englishMatch = ENGLISH_ROLE_TAG_PATTERN.exec(raw);
  if (englishMatch) {
    const rawTag = englishMatch[1].toUpperCase();
    const mapped = ENGLISH_TO_CANONICAL[rawTag];
    const before = raw.slice(0, englishMatch.index).trimEnd();
    const after = raw.slice(englishMatch.index + englishMatch[0].length).trimStart();

    let cleanedText = "";
    if (before && after) {
      const joiner = /^[｜|，,。？?！!：:；;]/.test(after) ? "" : " ";
      cleanedText = `${before}${joiner}${after}`;
    } else {
      cleanedText = before || after;
    }
    cleanedText = cleanedText.replace(/\s{2,}/g, " ").trim();

    return {
      roleTag: mapped?.role ?? rawTag,
      displayLabel: rawTag,
      roleTone: mapped?.tone ?? "neutral",
      cleanedText: cleanedText || raw,
    };
  }

  // 2) T-Model date-range time window question (e.g. `2026/12/14－2026/12/15｜第一時間窗口｜...`)
  if (TIME_WINDOW_PREFIX_PATTERN.test(raw)) {
    return {
      roleTag: "TIME",
      displayLabel: "時間窗口",
      roleTone: "time",
      cleanedText: raw,
    };
  }

  // 3) Short structured Chinese/title prefix before `｜` or `|`
  const prefixMatch = CHINESE_PREFIX_PATTERN.exec(raw);
  if (prefixMatch) {
    const prefix = prefixMatch[1].trim();
    const body = prefixMatch[2].trim();
    if (prefix.length >= 2 && body.length > 0 && !ARCHIVE_SLOT_PREFIX_PATTERN.test(prefix)) {
      const classified = classifyChinesePrefix(prefix);
      return {
        roleTag: classified.role,
        displayLabel: prefix,
        roleTone: classified.tone,
        cleanedText: body,
      };
    }
  }

  return { roleTag: null, displayLabel: null, roleTone: "neutral", cleanedText: raw };
}
