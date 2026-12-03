export type QuestionRoleTone =
  | "obstacle"
  | "condition"
  | "verify"
  | "state"
  | "action"
  | "neutral";

export type ParsedQuestionRoleTag = {
  roleTag: string | null;
  roleTone: QuestionRoleTone;
  cleanedText: string;
};

const ROLE_TAG_PATTERN = /[（(]\s*([A-Z][A-Z0-9_-]{1,20})\s*[）)]/;

const ROLE_TONE_MAP: Record<string, QuestionRoleTone> = {
  OBSTACLE: "obstacle",
  BLOCK: "obstacle",
  BOTTLENECK: "obstacle",
  RISK: "obstacle",
  LIMIT: "obstacle",
  CONDITION: "condition",
  KEY: "condition",
  BRIDGE: "condition",
  RESOURCE: "condition",
  LEVER: "condition",
  VERIFY: "verify",
  CHECK: "verify",
  SIGNAL: "verify",
  OUTCOME: "verify",
  EVIDENCE: "verify",
  STATE: "state",
  CURRENT: "state",
  CORE: "state",
  STATUS: "state",
  ACTION: "action",
  MOVE: "action",
  NEXT: "action",
  TREND: "action",
  DIRECTION: "action",
};

const KNOWN_ROLE_PRIORITY: Record<string, number> = {
  STATE: 1,
  CORE: 2,
  OBSTACLE: 3,
  CONDITION: 4,
  ACTION: 5,
  VERIFY: 6,
};

export function getQuestionRoleTone(tag: string): QuestionRoleTone {
  return ROLE_TONE_MAP[tag.toUpperCase()] ?? "neutral";
}

export function getQuestionRoleSortOrder(tag: string): number {
  return KNOWN_ROLE_PRIORITY[tag.toUpperCase()] ?? 99;
}

/**
 * Extracts a structured uppercase role tag in parentheses such as
 * `(OBSTACLE)` / `（CONDITION）` / `(VERIFY)` from a question string
 * without mutating stored data.
 */
export function parseQuestionRoleTag(questionText: string | undefined | null): ParsedQuestionRoleTag {
  const raw = (questionText ?? "").trim();
  if (!raw) {
    return { roleTag: null, roleTone: "neutral", cleanedText: "" };
  }

  const match = ROLE_TAG_PATTERN.exec(raw);
  if (!match) {
    return { roleTag: null, roleTone: "neutral", cleanedText: raw };
  }

  const roleTag = match[1].toUpperCase();
  const before = raw.slice(0, match.index).trimEnd();
  const after = raw.slice(match.index + match[0].length).trimStart();

  let cleanedText = "";
  if (before && after) {
    const joiner = /^[｜|，,。？?！!：:；;]/.test(after) ? "" : " ";
    cleanedText = `${before}${joiner}${after}`;
  } else {
    cleanedText = before || after;
  }

  cleanedText = cleanedText.replace(/\s{2,}/g, " ").trim();

  return {
    roleTag,
    roleTone: getQuestionRoleTone(roleTag),
    cleanedText: cleanedText || raw,
  };
}
