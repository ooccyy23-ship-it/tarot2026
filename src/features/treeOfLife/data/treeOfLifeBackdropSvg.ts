/**
 * Shared painterly multi-layered SVG artwork for the Ancient Starry Tree of Life backdrop
 * aligned precisely to the 560×660 Kabbalah Sephiroth topology:
 * - Canopy frames Sephiroth 1..5 (cy 68..262)
 * - Gnarled trunk & branches anchor Sephiroth 6..9 (cy 328..498)
 * - Deep roots & earth mound cradle Sephirah 10 Malkuth (cy 602)
 */
export const TREE_BACKDROP_DEFS_SVG = `
  <radialGradient id="tolSkyGlow" cx="50%" cy="38%" r="58%">
    <stop offset="0%" stop-color="#192948" stop-opacity="0.72" />
    <stop offset="55%" stop-color="#0d172c" stop-opacity="0.45" />
    <stop offset="100%" stop-color="#060b16" stop-opacity="0" />
  </radialGradient>
  <radialGradient id="tolCanopyDeep" cx="50%" cy="38%" r="54%">
    <stop offset="0%" stop-color="#1b4d44" stop-opacity="0.92" />
    <stop offset="55%" stop-color="#103230" stop-opacity="0.88" />
    <stop offset="100%" stop-color="#091d22" stop-opacity="0.2" />
  </radialGradient>
  <radialGradient id="tolCanopyLeaf" cx="42%" cy="32%" r="60%">
    <stop offset="0%" stop-color="#286655" stop-opacity="0.78" />
    <stop offset="65%" stop-color="#133b35" stop-opacity="0.72" />
    <stop offset="100%" stop-color="#0a2024" stop-opacity="0" />
  </radialGradient>
  <linearGradient id="tolTrunkGrad" x1="0%" y1="0%" x2="100%" y2="0%">
    <stop offset="0%" stop-color="#2a1b12" />
    <stop offset="28%" stop-color="#5c3e26" />
    <stop offset="52%" stop-color="#785233" />
    <stop offset="76%" stop-color="#4d321e" />
    <stop offset="100%" stop-color="#23160e" />
  </linearGradient>
  <linearGradient id="tolBranchGrad" x1="0%" y1="0%" x2="100%" y2="100%">
    <stop offset="0%" stop-color="#6e4b2e" />
    <stop offset="55%" stop-color="#4b321f" />
    <stop offset="100%" stop-color="#26180f" />
  </linearGradient>
  <radialGradient id="tolEarthGrad" cx="50%" cy="35%" r="60%">
    <stop offset="0%" stop-color="#362418" stop-opacity="0.92" />
    <stop offset="60%" stop-color="#1d1410" stop-opacity="0.88" />
    <stop offset="100%" stop-color="#080d18" stop-opacity="0" />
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

export const TREE_BACKDROP_ART_SVG = `
  <!-- Cosmic Nebula & Starfield -->
  <rect x="0" y="0" width="560" height="660" fill="url(#tolSkyGlow)" />
  <g fill="#fef3c7" opacity="0.65">
    <circle cx="42" cy="56" r="1.4" /><circle cx="88" cy="34" r="1.1" /><circle cx="156" cy="48" r="1.6" />
    <circle cx="404" cy="42" r="1.3" /><circle cx="472" cy="58" r="1.5" /><circle cx="518" cy="96" r="1.2" />
    <circle cx="34" cy="182" r="1.3" /><circle cx="526" cy="214" r="1.4" /><circle cx="48" cy="336" r="1.2" />
    <circle cx="514" cy="358" r="1.5" /><circle cx="38" cy="488" r="1.3" /><circle cx="522" cy="494" r="1.1" />
    <circle cx="92" cy="420" r="1.0" /><circle cx="470" cy="410" r="1.2" />
  </g>
  <!-- Subtle Constellation Lines -->
  <g stroke="rgba(253,230,138,0.22)" stroke-width="0.8" fill="none">
    <polyline points="354,54 388,78 424,66 456,88" />
    <polyline points="104,76 142,60 176,82" />
    <polyline points="468,186 498,214 484,244" />
  </g>

  <!-- Gilded Hairline Frame -->
  <rect x="10" y="10" width="540" height="640" rx="14" fill="none" stroke="rgba(214,180,108,0.28)" stroke-width="1" />

  <!-- Ancient Tree Canopy (Layered Dark-Emerald Foliage Crown) -->
  <g opacity="0.95">
    <ellipse cx="280" cy="176" rx="228" ry="148" fill="url(#tolCanopyDeep)" />
    <circle cx="280" cy="86" r="76" fill="url(#tolCanopyLeaf)" />
    <circle cx="176" cy="118" r="82" fill="url(#tolCanopyLeaf)" />
    <circle cx="384" cy="118" r="82" fill="url(#tolCanopyLeaf)" />
    <circle cx="114" cy="188" r="74" fill="url(#tolCanopyLeaf)" />
    <circle cx="446" cy="188" r="74" fill="url(#tolCanopyLeaf)" />
    <circle cx="152" cy="264" r="68" fill="url(#tolCanopyLeaf)" />
    <circle cx="408" cy="264" r="68" fill="url(#tolCanopyLeaf)" />
    <circle cx="280" cy="196" r="96" fill="url(#tolCanopyLeaf)" />
  </g>

  <!-- Foliage Highlight Clusters & Golden Fruit Accents -->
  <g fill="#2e6f5b" opacity="0.34">
    <ellipse cx="222" cy="72" rx="34" ry="18" transform="rotate(-14 222 72)" />
    <ellipse cx="338" cy="72" rx="34" ry="18" transform="rotate(14 338 72)" />
    <ellipse cx="102" cy="158" rx="32" ry="16" transform="rotate(-24 102 158)" />
    <ellipse cx="458" cy="158" rx="32" ry="16" transform="rotate(24 458 158)" />
    <ellipse cx="92" cy="242" rx="30" ry="15" transform="rotate(-18 92 242)" />
    <ellipse cx="468" cy="242" rx="30" ry="15" transform="rotate(18 468 242)" />
  </g>
  <!-- Subtle Golden Fruits & Canopy Starlight Sparkles -->
  <g>
    <circle cx="236" cy="54" r="4.2" fill="#e6a950" opacity="0.72" />
    <circle cx="446" cy="118" r="4" fill="#d98a3c" opacity="0.68" />
    <circle cx="106" cy="204" r="3.8" fill="#5fb878" opacity="0.62" />
    <circle cx="462" cy="268" r="3.8" fill="#e6a950" opacity="0.65" />
    <circle cx="118" cy="292" r="3.5" fill="#d98a3c" opacity="0.62" />
    <!-- 4-point canopy sparkles -->
    <g fill="#fef3c7" opacity="0.82">
      <path d="M188,66 l2,6 l6,2 l-6,2 l-2,6 l-2,-6 l-6,-2 l6,-2 z" />
      <path d="M366,64 l2,6 l6,2 l-6,2 l-2,6 l-2,-6 l-6,-2 l6,-2 z" />
      <path d="M84,186 l1.5,5 l5,1.5 l-5,1.5 l-1.5,5 l-1.5,-5 l-5,-1.5 l5,-1.5 z" />
      <path d="M478,194 l1.5,5 l5,1.5 l-5,1.5 l-1.5,5 l-1.5,-5 l-5,-1.5 l5,-1.5 z" />
      <path d="M150,298 l1.4,4.5 l4.5,1.4 l-4.5,1.4 l-1.4,4.5 l-1.4,-4.5 l-4.5,-1.4 l4.5,-1.4 z" />
      <path d="M412,302 l1.4,4.5 l4.5,1.4 l-4.5,1.4 l-1.4,4.5 l-1.4,-4.5 l-4.5,-1.4 l4.5,-1.4 z" />
    </g>
  </g>

  <!-- Shadowed Earth Mound at Base -->
  <ellipse cx="280" cy="606" rx="250" ry="62" fill="url(#tolEarthGrad)" />

  <!-- Ancient Gnarled Trunk & Symmetrical Branches -->
  <g>
    <!-- Upper & Mid Branches -->
    <path d="M266,310 C244,244 196,192 126,144 C156,184 214,244 252,324 Z" fill="url(#tolBranchGrad)" opacity="0.88" />
    <path d="M294,310 C316,244 364,192 434,144 C404,184 346,244 308,324 Z" fill="url(#tolBranchGrad)" opacity="0.88" />
    <path d="M254,352 C206,316 154,290 96,258 C148,298 198,334 246,374 Z" fill="url(#tolBranchGrad)" opacity="0.85" />
    <path d="M306,352 C354,316 406,290 464,258 C412,298 362,334 314,374 Z" fill="url(#tolBranchGrad)" opacity="0.85" />
    <path d="M276,288 C272,216 276,146 280,76 C284,146 288,216 284,288 Z" fill="url(#tolBranchGrad)" opacity="0.72" />
    <path d="M188,210 C158,186 122,172 86,166" stroke="#5c3e26" stroke-width="5" stroke-linecap="round" fill="none" opacity="0.75" />
    <path d="M372,210 C402,186 438,172 474,166" stroke="#5c3e26" stroke-width="5" stroke-linecap="round" fill="none" opacity="0.75" />

    <!-- Main Central Trunk (anchoring Tiphareth 6 -> Yesod 9) -->
    <path d="M242,312 C248,376 244,448 228,512 C214,544 172,566 116,580 C166,576 208,566 244,548 L316,548 C352,566 394,576 444,580 C388,566 346,544 332,512 C316,448 312,376 318,312 Z" fill="url(#tolTrunkGrad)" opacity="0.92" />

    <!-- Bark Texture Lines -->
    <g stroke="rgba(230,198,132,0.18)" stroke-width="1.2" fill="none" stroke-linecap="round">
      <path d="M262,334 C266,396 262,456 252,518" />
      <path d="M280,326 C280,392 280,458 280,526" />
      <path d="M298,334 C294,396 298,456 308,518" />
    </g>

    <!-- Spreading Organic Roots framing Malkuth (10) -->
    <g fill="none" stroke-linecap="round">
      <path d="M244,530 C196,542 132,544 68,574 C52,582 40,594 34,606" stroke="#593c25" stroke-width="9" opacity="0.88" />
      <path d="M316,530 C364,542 428,544 492,574 C508,582 520,594 526,606" stroke="#593c25" stroke-width="9" opacity="0.88" />
      <path d="M252,542 C206,568 158,588 94,614 C74,622 58,630 48,638" stroke="#4a311e" stroke-width="7.5" opacity="0.86" />
      <path d="M308,542 C354,568 402,588 466,614 C486,622 502,630 512,638" stroke="#4a311e" stroke-width="7.5" opacity="0.86" />
      <path d="M264,552 C234,584 202,608 152,634" stroke="#3f2919" stroke-width="6" opacity="0.85" />
      <path d="M296,552 C326,584 358,608 408,634" stroke="#3f2919" stroke-width="6" opacity="0.85" />
      <path d="M226,568 C196,586 168,610 132,630" stroke="#6c4b30" stroke-width="2.4" opacity="0.55" />
      <path d="M334,568 C364,586 392,610 428,630" stroke="#6c4b30" stroke-width="2.4" opacity="0.55" />
      <path d="M266,574 C252,602 238,622 216,640" stroke="#6c4b30" stroke-width="2.5" opacity="0.6" />
      <path d="M294,574 C308,602 322,622 344,640" stroke="#6c4b30" stroke-width="2.5" opacity="0.6" />
    </g>
  </g>
`;
