import { RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE } from "../../answerCoverage/types/answerCoverage";
import { formatDateForDisplay } from "../parser/observationDateTime";
import type { ParsedTarotRecord } from "../types/tarotRecord";

/**
 * Formats a tarot record group into clean plain text (純題組與牌面)
 * ready to paste directly into ChatGPT or other AI chat tools.
 */
export function formatTarotGroupCopyText(
  groupRecords: ParsedTarotRecord[],
  options?: { includeOrientation?: boolean },
): string {
  if (!groupRecords.length) return "";
  const includeOrientation = options?.includeOrientation !== false;

  const sorted = [...groupRecords].sort(
    (left, right) => (left.position ?? left.questionOrder) - (right.position ?? right.questionOrder),
  );
  const summary = sorted[0];
  const isOpenObservation = summary.recordType === "open_observation";

  const dateText = formatDateForDisplay(summary.observationDate);
  const timeText = summary.observationTime?.trim() ?? "";
  const dateTimeLine = [dateText, timeText].filter(Boolean).join(" ");

  const lines: string[] = [];

  if (isOpenObservation) {
    const code = summary.observationCode?.trim() || summary.groupId;
    lines.push(`【無題觀測】${code}`);
    if (dateTimeLine) {
      lines.push(`日期時間：${dateTimeLine}`);
    }
    lines.push("");

    sorted.forEach((record, index) => {
      const order = String(record.position ?? record.questionOrder ?? index + 1).padStart(2, "0");
      lines.push(includeOrientation ? `${order}. ${record.cardName}（${record.orientationLabel}）` : `${order}. ${record.cardName}`);
    });

    const trimmedNote = summary.note?.trim();
    if (trimmedNote) {
      lines.push("");
      lines.push(`備註：${trimmedNote}`);
    }
    return lines.join("\n");
  }

  const title = summary.groupTitle?.trim() || summary.groupId;
  lines.push(`【題組】${title}`);
  const metaParts: string[] = [];
  if (dateTimeLine) metaParts.push(`日期時間：${dateTimeLine}`);
  if (summary.groupId) metaParts.push(`編號：${summary.groupId}`);
  if (metaParts.length) {
    lines.push(metaParts.join("｜"));
  }
  const primaryDir = summary.primaryResearchDirection ?? null;
  const secondaryDirs = [...new Set((summary.secondaryResearchDirections ?? []).filter((code) => code && code !== primaryDir))].sort();
  if (primaryDir || secondaryDirs.length > 0) {
    const dirParts: string[] = [];
    if (primaryDir) {
      dirParts.push(`主 ${primaryDir}（${RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[primaryDir]}）`);
    }
    if (secondaryDirs.length > 0) {
      dirParts.push(`次 ${secondaryDirs.join("、")}`);
    }
    lines.push(`研究面向：${dirParts.join("｜")}`);
  }
  lines.push("");

  sorted.forEach((record, index) => {
    const order = String(record.position ?? record.questionOrder ?? index + 1).padStart(2, "0");
    const promptText = record.interpretation?.trim() || record.questionText?.trim() || "（無題目）";
    lines.push(`${order}. ${promptText}`);
    lines.push(includeOrientation ? `   → ${record.cardName}（${record.orientationLabel}）` : `   → ${record.cardName}`);
  });

  return lines.join("\n");
}

export async function copyPlainTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document === "undefined") return false;

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-9999px";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();

  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return copied;
}
