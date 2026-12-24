import { TarotElementIcon } from "../../../components/ui/TarotCardSuitMarker";

export function DrawStageOrnamentLayer({
  accent = "gold",
  variant = "single",
}: {
  accent?: "gold" | "emerald";
  variant?: "single" | "five";
}) {
  if (variant === "five") {
    return (
      <div className={`single-stage-ornaments is-${accent}`} aria-hidden="true">
        <span className="single-stage-corner tl" />
        <span className="single-stage-corner tr" />
        <span className="single-stage-corner bl" />
        <span className="single-stage-corner br" />
        <svg className="single-stage-celestial-bg" viewBox="0 0 220 220" fill="none">
          <circle cx="110" cy="110" r="92" stroke="#e5c158" strokeWidth="0.9" strokeDasharray="3 6" />
          <circle
            cx="110"
            cy="110"
            r="68"
            stroke={accent === "emerald" ? "#34d399" : "#e5c158"}
            strokeWidth="0.7"
            opacity={accent === "emerald" ? "0.55" : "0.65"}
          />
          <line x1="110" y1="10" x2="110" y2="210" stroke="#e5c158" strokeWidth="0.5" opacity="0.35" />
          <line x1="10" y1="110" x2="210" y2="110" stroke="#e5c158" strokeWidth="0.5" opacity="0.35" />
          <path
            d="M110 24L112 31L119 33L112 35L110 42L108 35L101 33L108 31Z"
            fill={accent === "emerald" ? "#6ee7b7" : "#e5c158"}
          />
        </svg>
      </div>
    );
  }

  return (
    <div className="single-stage-ornament-layer" aria-hidden="true">
      <span className="single-stage-corner tl" />
      <span className="single-stage-corner tr" />
      <span className="single-stage-corner bl" />
      <span className="single-stage-corner br" />
      <svg className="single-stage-celestial-bg" viewBox="0 0 220 220" fill="none">
        <circle cx="110" cy="110" r="92" stroke="#e5c158" strokeWidth="0.9" strokeDasharray="3 6" />
        <circle
          cx="110"
          cy="110"
          r="68"
          stroke={accent === "emerald" ? "#34d399" : "#e5c158"}
          strokeWidth="0.7"
          opacity={accent === "emerald" ? "0.55" : "0.65"}
        />
        <circle cx="110" cy="110" r="44" stroke="#e5c158" strokeWidth="0.6" strokeDasharray="2 5" opacity="0.5" />
        <path d="M110 8V28M110 192V212M8 110H28M192 110H212" stroke="#e5c158" strokeWidth="0.8" opacity="0.6" />
        <path d="M110 14L112 19L117 21L112 23L110 28L108 23L103 21L108 19Z" fill="#f8e3a0" />
        <path d="M36 44L37.4 47.4L40.8 48.8L37.4 50.2L36 53.6L34.6 50.2L31.2 48.8L34.6 47.4Z" fill="#e5c158" />
        <path
          d="M178 164L179.4 167.4L182.8 168.8L179.4 170.2L178 173.6L176.6 170.2L173.2 168.8L176.6 167.4Z"
          fill={accent === "emerald" ? "#6ee7b7" : "#e5c158"}
        />
      </svg>
    </div>
  );
}

export interface FourElementCompassCardProps {
  topLabel: string;
  isFlipping: boolean;
  onFlip: () => void;
  title?: string;
  ariaLabel?: string;
}

export function FourElementCompassCard({
  topLabel,
  isFlipping,
  onFlip,
  title = "點擊以加密亂數判定正逆位",
  ariaLabel = "點擊四元素羅盤拋硬幣鎖定正逆位",
}: FourElementCompassCardProps) {
  return (
    <div className="single-tarot-card is-locked-blind">
      <div className="single-tarot-card-inner">
        <span className="single-card-top-seq">{topLabel}</span>
        <button
          type="button"
          className={`single-four-elements${isFlipping ? " is-flipping" : ""}`}
          disabled={isFlipping}
          onClick={onFlip}
          title={title}
          aria-label={ariaLabel}
        >
          <svg className="single-elem-bg" viewBox="0 0 92 92" fill="none" aria-hidden="true">
            <path d="M46 14L78 46L46 78L14 46Z" stroke="#e5c158" strokeWidth="0.9" opacity="0.45" />
            <path d="M46 24V68M24 46H68" stroke="#e5c158" strokeWidth="0.7" strokeDasharray="2 3" opacity="0.38" />
            <path d="M46 38.5L48.1 43.9L53.5 46L48.1 48.1L46 53.5L43.9 48.1L38.5 46L43.9 43.9Z" fill="#f8e3a0" />
          </svg>
          <span className="single-elem-node is-fire" aria-hidden="true">
            <TarotElementIcon suit="wands" size={13} strokeWidth={2} />
          </span>
          <span className="single-elem-node is-air" aria-hidden="true">
            <TarotElementIcon suit="swords" size={13} strokeWidth={2} />
          </span>
          <span className="single-elem-node is-water" aria-hidden="true">
            <TarotElementIcon suit="cups" size={13} strokeWidth={2} />
          </span>
          <span className="single-elem-node is-earth" aria-hidden="true">
            <TarotElementIcon suit="pentacles" size={13} strokeWidth={2} />
          </span>
        </button>
        <span className="single-card-back-label">{isFlipping ? "FLIPPING..." : "BLIND DRAW"}</span>
      </div>
    </div>
  );
}
