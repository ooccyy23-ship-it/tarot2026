import { formatTarotGroupCopyText } from "../../records/logic/formatTarotGroupCopyText";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";

export const TREE_OF_LIFE_PREFILL_KEY = "tarot2026:tree-of-life-prefill:v1";
export const TREE_OF_LIFE_RETURN_KEY = "tarot2026:tree-of-life-return:v1";

export interface TreeOfLifeReturnTarget {
  hash: string;
  label: string;
}

export function openGroupInTreeOfLife(
  groupRecords: ReadonlyArray<ParsedTarotRecord>,
  options?: {
    returnHash?: string;
    returnLabel?: string;
    onBeforeNavigate?: () => void;
  },
): void {
  if (groupRecords.length === 0) return;
  options?.onBeforeNavigate?.();
  const text = formatTarotGroupCopyText([...groupRecords], { includeOrientation: false });
  try {
    window.sessionStorage?.setItem(TREE_OF_LIFE_PREFILL_KEY, text);
    if (options?.returnHash) {
      const target: TreeOfLifeReturnTarget = {
        hash: options.returnHash,
        label: options.returnLabel || "← 返回抽牌資料庫",
      };
      window.sessionStorage?.setItem(TREE_OF_LIFE_RETURN_KEY, JSON.stringify(target));
    } else {
      window.sessionStorage?.removeItem(TREE_OF_LIFE_RETURN_KEY);
    }
  } catch {
    // Ignore sessionStorage restrictions.
  }
  window.location.hash = "/tree-of-life";
}

export function TreeOfLifeIcon({ size = 15, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="12" cy="4" r="2.2" />
      <circle cx="5.5" cy="9.5" r="2" />
      <circle cx="18.5" cy="9.5" r="2" />
      <circle cx="12" cy="13.5" r="2.2" />
      <circle cx="12" cy="20" r="2" />
      <path d="M10.2 5.3L7.1 8.1M13.8 5.3L16.9 8.1M7.3 10.6L10.2 12.4M16.7 10.6L13.8 12.4M12 6.2v5.1M12 15.7V18" />
    </svg>
  );
}
