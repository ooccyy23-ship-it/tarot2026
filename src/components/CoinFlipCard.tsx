import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRotateLeft, faCheck, faCompass, faLock } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useRef, type Ref } from "react";
import type { DrawCard } from "../types/tarot";

type CoinFlipCardProps = {
  card: DrawCard;
  canInteract: boolean;
  isFlipping: boolean;
  revealResult?: boolean;
  onStart: () => void;
  onStop: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
  disabledReason?: string;
};

export function CoinFlipCard({
  card,
  canInteract,
  isFlipping,
  revealResult = true,
  onStart,
  onStop,
  buttonRef,
  disabledReason,
}: CoinFlipCardProps) {
  const locked = card.orientationResult?.locked ?? false;
  const isRevealed = locked && revealResult;
  const orientationLabel = card.orientationResult?.orientation === "upright" ? "正位" : "逆位";
  const cardStateClass = locked
    ? isRevealed
      ? card.orientationResult?.orientation === "upright"
        ? "is-completed is-upright"
        : "is-completed is-reversed"
      : "is-completed is-sealed"
    : canInteract
      ? "is-ready"
      : "is-disabled";

  const onStopRef = useRef(onStop);
  onStopRef.current = onStop;

  useEffect(() => {
    if (!isFlipping) return;
    const timer = window.setTimeout(() => onStopRef.current(), 1000);
    return () => window.clearTimeout(timer);
  }, [isFlipping]);

  return (
    <article className={`coin-card ${cardStateClass}`}>
      <div className="coin-card-header">
        <p className="coin-title">第 {card.order} 張牌</p>
      </div>

      <div
        className={`coin-visual ${isFlipping ? "is-flipping" : ""} ${locked ? "is-locked" : ""}`}
        aria-hidden="true"
      >
        <FontAwesomeIcon
          icon={locked
            ? isRevealed
              ? card.orientationResult?.orientation === "upright"
                ? faCheck
                : faArrowRotateLeft
              : faLock
            : faCompass}
        />
      </div>

      <p className="coin-status" aria-live="polite">
        {locked ? (
          isRevealed ? (
            <strong>{card.orientationResult?.orientation === "upright" ? "✓ 正位" : "↺ 逆位"}</strong>
          ) : (
            <strong>已鎖定</strong>
          )
        ) : isFlipping ? "抽牌中…" : canInteract ? <strong>輪到此張</strong> : (disabledReason || "等待抽牌")}
      </p>

      <div className="coin-action-slot">
        {!locked && !isFlipping ? (
          <button
            className={`${canInteract ? "primary-button is-active-cta" : "secondary-button"} coin-action-button`}
            type="button"
            disabled={!canInteract}
            ref={buttonRef}
            title={!canInteract ? disabledReason : undefined}
            onClick={onStart}
          >
            {canInteract ? "開始抽牌" : "等待解鎖"}
          </button>
        ) : locked ? (
          <span className="coin-orientation-label">
            {isRevealed ? orientationLabel : "待五張完成揭示"}
          </span>
        ) : null}
      </div>
    </article>
  );
}
