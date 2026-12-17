/**
 * Shared SVG defs & botanical Tree of Life artwork frame aligned to the 560×660
 * Kabbalah Sephiroth topology (x=280 middle pillar, y=68 Kether .. y=602 Malkuth).
 */
export const TREE_BACKDROP_BOUNDS = {
  x: 10,
  y: 34,
  width: 540,
  height: 618,
  rx: 14,
} as const;

export const TREE_BACKDROP_DEFS_SVG = `
  <clipPath id="tolBgClip">
    <rect x="${TREE_BACKDROP_BOUNDS.x}" y="${TREE_BACKDROP_BOUNDS.y}" width="${TREE_BACKDROP_BOUNDS.width}" height="${TREE_BACKDROP_BOUNDS.height}" rx="${TREE_BACKDROP_BOUNDS.rx}" />
  </clipPath>
  <radialGradient id="tolBgVignette" cx="50%" cy="48%" r="62%">
    <stop offset="0%" stop-color="#060c18" stop-opacity="0.16" />
    <stop offset="68%" stop-color="#060c18" stop-opacity="0.34" />
    <stop offset="100%" stop-color="#050a14" stop-opacity="0.68" />
  </radialGradient>
  <radialGradient id="tolOrbIdle" cx="38%" cy="32%" r="65%">
    <stop offset="0%" stop-color="#3a455e" stop-opacity="0.92" />
    <stop offset="55%" stop-color="#19243d" stop-opacity="0.94" />
    <stop offset="100%" stop-color="#0c1324" stop-opacity="0.96" />
  </radialGradient>
  <radialGradient id="tolOrbGold" cx="38%" cy="30%" r="68%">
    <stop offset="0%" stop-color="#fff8dc" stop-opacity="0.95" />
    <stop offset="42%" stop-color="#d6a95c" stop-opacity="0.88" />
    <stop offset="100%" stop-color="#382510" stop-opacity="0.95" />
  </radialGradient>
  <filter id="tolSoftGlow" x="-50%" y="-50%" width="200%" height="200%">
    <feGaussianBlur stdDeviation="5.5" result="blur" />
    <feMerge>
      <feMergeNode in="blur" />
      <feMergeNode in="SourceGraphic" />
    </feMerge>
  </filter>
  <filter id="tolBeamGlow" x="-50%" y="-50%" width="200%" height="200%">
    <feGaussianBlur stdDeviation="6.5" result="blur" />
    <feMerge>
      <feMergeNode in="blur" />
      <feMergeNode in="blur" />
      <feMergeNode in="SourceGraphic" />
    </feMerge>
  </filter>
`;

export function buildTreeBackdropImageSvg(imageHref: string): string {
  const { x, y, width, height, rx } = TREE_BACKDROP_BOUNDS;
  if (!imageHref) {
    return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${rx}" fill="#070d1a" />`;
  }
  return `
    <g clip-path="url(#tolBgClip)">
      <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#060c18" />
      <image href="${imageHref}" x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice" opacity="0.84" />
      <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="url(#tolBgVignette)" />
    </g>
    <rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${rx}" fill="none" stroke="rgba(214,180,108,0.28)" stroke-width="1" />
  `;
}
