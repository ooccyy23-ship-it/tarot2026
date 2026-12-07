export function HfBrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="hf-brand-mark-svg"
    >
      <defs>
        <linearGradient id="hf-gold-stroke" x1="12" y1="6" x2="52" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f8e3a0" />
          <stop offset="55%" stopColor="#e5c158" />
          <stop offset="100%" stopColor="#c69b54" />
        </linearGradient>
      </defs>
      <rect x="11" y="6" width="42" height="52" rx="7" stroke="url(#hf-gold-stroke)" strokeWidth="2.1" opacity="0.9" />
      <rect x="14.5" y="9.5" width="35" height="45" rx="4.5" stroke="#e5c158" strokeWidth="0.95" opacity="0.34" />
      <path
        d="M19.5 18.5V45.5M32 18.5V45.5M32 18.5H44.5M19.5 32H42"
        stroke="url(#hf-gold-stroke)"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M42 37.3L43.4 41.1L47.2 42.5L43.4 43.9L42 47.7L40.6 43.9L36.8 42.5L40.6 41.1Z"
        fill="#f8e3a0"
      />
    </svg>
  );
}
