import { getTarotCardMetadata } from "../../data/tarotCardCatalog";
import type { TarotSuit } from "../../features/records/types/tarotRecord";

export type SuitVisualMeta = {
  suit: TarotSuit;
  label: string;
  elementLabel: string;
  isMajor: boolean;
};

export const SUIT_VISUAL_INFO: Record<TarotSuit, SuitVisualMeta> = {
  major: { suit: "major", label: "大阿爾克那", elementLabel: "大牌", isMajor: true },
  wands: { suit: "wands", label: "權杖", elementLabel: "火", isMajor: false },
  cups: { suit: "cups", label: "聖杯", elementLabel: "水", isMajor: false },
  swords: { suit: "swords", label: "寶劍", elementLabel: "風", isMajor: false },
  pentacles: { suit: "pentacles", label: "星幣", elementLabel: "土", isMajor: false },
};

const SUIT_ICON_COLORS: Record<TarotSuit, string> = {
  major: "#f8e3a0",
  wands: "#fb923c",
  cups: "#60a5fa",
  swords: "#cbd5e1",
  pentacles: "#4ade80",
};

export function getCardSuitKey(cardName: string, fallbackSuit?: TarotSuit): TarotSuit {
  if (fallbackSuit && fallbackSuit in SUIT_VISUAL_INFO) return fallbackSuit;
  return getTarotCardMetadata(cardName)?.suit ?? "major";
}

export function TarotElementIcon({
  suit,
  size = 14,
  strokeWidth = 1.85,
  className = "",
  title,
}: {
  suit: TarotSuit;
  size?: number;
  strokeWidth?: number;
  className?: string;
  title?: string;
}) {
  const color = SUIT_ICON_COLORS[suit];
  const mergedClass = `tarot-element-svg is-suit-${suit}${className ? ` ${className}` : ""}`;

  if (suit === "wands") {
    return (
      <svg
        className={mergedClass}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {title ? <title>{title}</title> : null}
        <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
      </svg>
    );
  }

  if (suit === "cups") {
    return (
      <svg
        className={mergedClass}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {title ? <title>{title}</title> : null}
        <path d="M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z" />
        <path d="M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97" />
      </svg>
    );
  }

  if (suit === "swords") {
    return (
      <svg
        className={mergedClass}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {title ? <title>{title}</title> : null}
        <path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2" />
        <path d="M9.6 4.6A2 2 0 1 1 11 8H2" />
        <path d="M12.6 19.4A2 2 0 1 0 14 16H2" />
      </svg>
    );
  }

  if (suit === "pentacles") {
    return (
      <svg
        className={mergedClass}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {title ? <title>{title}</title> : null}
        <circle cx="8" cy="8" r="6" />
        <path d="M18.09 10.37A6 6 0 1 1 10.34 18" />
        <path d="M7 6h1v4" />
        <path d="m16.71 13.88.7.71-2.82 2.82" />
      </svg>
    );
  }

  return (
    <svg
      className={mergedClass}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {title ? <title>{title}</title> : null}
      <path d="M12 2.5L14.4 9.6L21.5 12L14.4 14.4L12 21.5L9.6 14.4L2.5 12L9.6 9.6Z" />
    </svg>
  );
}

export function TarotCardSuitMarker({
  cardName,
  suit,
  showLabel = false,
  size,
}: {
  cardName: string;
  suit?: TarotSuit;
  showLabel?: boolean;
  size?: number;
}) {
  const resolved = getCardSuitKey(cardName, suit);
  const meta = SUIT_VISUAL_INFO[resolved];
  const tooltip = meta.isMajor ? "大阿爾克那" : `${meta.label}（${meta.elementLabel}元素）`;

  if (showLabel) {
    return (
      <span className={`tarot-suit-tag is-suit-${resolved}`} title={tooltip}>
        <TarotElementIcon suit={resolved} size={size ?? 13} />
        <span>{meta.isMajor ? "大阿爾克那" : `${meta.label} · ${meta.elementLabel}`}</span>
      </span>
    );
  }

  return (
    <span className={`tarot-suit-icon-wrap is-suit-${resolved}`} title={tooltip} aria-hidden="true">
      <TarotElementIcon suit={resolved} size={size ?? 14} />
    </span>
  );
}
