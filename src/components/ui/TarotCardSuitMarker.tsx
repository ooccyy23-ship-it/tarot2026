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

export function getCardSuitKey(cardName: string, fallbackSuit?: TarotSuit): TarotSuit {
  if (fallbackSuit && fallbackSuit in SUIT_VISUAL_INFO) return fallbackSuit;
  return getTarotCardMetadata(cardName)?.suit ?? "major";
}

export function TarotCardSuitMarker({
  cardName,
  suit,
  showLabel = false,
}: {
  cardName: string;
  suit?: TarotSuit;
  showLabel?: boolean;
}) {
  const resolved = getCardSuitKey(cardName, suit);
  const meta = SUIT_VISUAL_INFO[resolved];

  if (showLabel) {
    return (
      <span
        className={`tarot-suit-tag is-suit-${resolved}`}
        title={meta.isMajor ? "大阿爾克那" : `${meta.label}（${meta.elementLabel}元素）`}
      >
        {meta.isMajor ? (
          <span className="tarot-suit-glyph" aria-hidden="true">✦</span>
        ) : (
          <i className="tarot-suit-dot" aria-hidden="true" />
        )}
        <span>{meta.isMajor ? "大阿爾克那" : `${meta.label} · ${meta.elementLabel}`}</span>
      </span>
    );
  }

  return meta.isMajor ? (
    <span className="tarot-suit-glyph is-suit-major" title="大阿爾克那" aria-hidden="true">
      ✦
    </span>
  ) : (
    <i
      className={`tarot-suit-dot is-suit-${resolved}`}
      title={`${meta.label}（${meta.elementLabel}元素）`}
      aria-hidden="true"
    />
  );
}
