import treeOfLifeBgUrl from "../../../assets/tree-of-life-bg.jpg";
import { TOL_KNOWLEDGE_VERSION } from "../data/thothKabbalahKnowledge";
import {
  SEPHIRAH_BY_ID,
  THOTH_PATHS,
  THOTH_SUIT_META,
  type ThothSuitKey,
} from "../data/thothKabbalahMap";
import {
  buildTreeBackdropImageSvg,
  TREE_BACKDROP_DEFS_SVG,
} from "../data/treeOfLifeBackdropSvg";
import type { TreeOfLifeAnalysis } from "./parseTreeOfLifeInput";
import { computeTreeOfLifeLayout } from "./treeOfLifeLayoutEngine";

export type CourtDisplayMode = "node" | "side";

const SUIT_COLOR: Record<ThothSuitKey, string> = {
  major: "#fde68a",
  wands: "#ff7a59",
  cups: "#60a5fa",
  swords: "#cbd5e1",
  pentacles: "#4ade80",
};

function escXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function truncateText(text: string, maxChars: number): string {
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
}

let cachedBackdropDataUrlPromise: Promise<string> | null = null;

function loadBackdropDataUrl(): Promise<string> {
  if (!cachedBackdropDataUrlPromise) {
    cachedBackdropDataUrlPromise = fetch(treeOfLifeBgUrl)
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error("backdrop fetch failed"))))
      .then(
        (blob) =>
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
            reader.onerror = () => reject(new Error("backdrop read failed"));
            reader.readAsDataURL(blob);
          }),
      )
      .catch(() => "");
  }
  return cachedBackdropDataUrlPromise;
}

/**
 * Generates a self-contained 820×1040 portrait classic poster SVG (Option A):
 * Centered header + clean meta pill + full collision-free Thoth Tree of Life + minimal legend.
 * Rasterized at 2× (1640×2080) PNG without any external font or CORS dependency.
 */
export function buildTreeOfLifeExportSvg(
  analysis: TreeOfLifeAnalysis,
  courtMode: CourtDisplayMode,
  backdropDataUrl = "",
): { svg: string; width: number; height: number } {
  const width = 820;
  const height = 1040;
  const fontFamily = "'Noto Sans TC', 'Microsoft JhengHei', 'PingFang TC', system-ui, sans-serif";
  const layout = computeTreeOfLifeLayout(analysis.cards, courtMode);

  // Center tree (x = 280) directly at x = 410 -> treeOffsetX = 130
  const treeOffsetX = 130;
  const treeOffsetY = 178;

  // Build 22 base paths
  const inactivePathLines = THOTH_PATHS.map((p) => {
    const a = layout.nodeCoordsById[p.from];
    const b = layout.nodeCoordsById[p.to];
    return `<line x1="${a.cx}" y1="${a.cy}" x2="${b.cx}" y2="${b.cy}" stroke="rgba(253,230,138,0.26)" stroke-width="1.5" />`;
  }).join("\n");

  // Active major beams
  const activeBeamsSvg = layout.activePaths
    .map(({ path }) => {
      const a = layout.nodeCoordsById[path.from];
      const b = layout.nodeCoordsById[path.to];
      return `
        <line x1="${a.cx}" y1="${a.cy}" x2="${b.cx}" y2="${b.cy}" stroke="#f59e0b" stroke-width="11" stroke-opacity="0.34" stroke-linecap="round" filter="url(#tolBeamGlow)" />
        <line x1="${a.cx}" y1="${a.cy}" x2="${b.cx}" y2="${b.cy}" stroke="#fde68a" stroke-width="4.4" stroke-linecap="round" />
        <line x1="${a.cx}" y1="${a.cy}" x2="${b.cx}" y2="${b.cy}" stroke="#fffbeb" stroke-width="1.5" stroke-linecap="round" />`;
    })
    .join("\n");

  // Zone A: 10 Enlarged Sephiroth orbs + M01 fixed short keywords
  const zoneANodesSvg = layout.nodes
    .map((node) => {
      const seph = SEPHIRAH_BY_ID[node.sephirahId];
      const stroke = node.hasCards
        ? SUIT_COLOR[node.cardsOnNode[0].suit]
        : node.isEndpoint
          ? "#fde68a"
          : "rgba(230,198,132,0.52)";
      const fill = node.hasCards || node.isEndpoint ? "url(#tolOrbGold)" : "url(#tolOrbIdle)";
      const halo =
        node.hasCards || node.isEndpoint
          ? `<circle r="${node.r + 10}" fill="${node.hasCards ? stroke : "#fde68a"}" opacity="${node.hasCards ? 0.24 : 0.14}" filter="url(#tolSoftGlow)" />`
          : "";
      return `
        <g transform="translate(${node.cx}, ${node.cy})">
          ${halo}
          <circle r="${node.r}" fill="${fill}" stroke="${stroke}" stroke-width="${node.hasCards ? 2.8 : 1.8}" />
          <circle r="${node.r - 3.5}" fill="rgba(8,13,25,0.48)" />
          <text y="-2.5" text-anchor="middle" fill="#ffffff" font-size="13.5" font-weight="700" font-family="${fontFamily}">${seph.id} ${seph.zhName}</text>
          <text y="13" text-anchor="middle" fill="${node.hasCards || node.isEndpoint ? "#fef3c7" : "#94a3b8"}" font-size="10" font-family="${fontFamily}">${seph.hebrewEn}</text>
        </g>
        <rect x="${node.kwRect.x}" y="${node.kwRect.y}" width="${node.kwRect.w}" height="${node.kwRect.h}" rx="10" fill="rgba(6,11,22,0.9)" stroke="rgba(214,180,108,0.3)" stroke-width="0.9" />
        <text x="${node.kwRect.x + node.kwRect.w / 2}" y="${node.kwRect.y + 14}" text-anchor="middle" fill="#e2e8f0" font-size="10.8" font-weight="600" font-family="${fontFamily}">${escXml(node.shortKeyword)}</text>`;
    })
    .join("\n");

  // Zone B: Court & Minor card side callouts + dashed leader lines
  const zoneBCardsSvg = layout.cardCallouts
    .map((item) => {
      const color = SUIT_COLOR[item.card.suit];
      const { x, y, w, h } = item.rect;
      return `
        <line x1="${item.startX}" y1="${item.startY}" x2="${item.endX}" y2="${item.endY}" stroke="${color}" stroke-width="1.5" stroke-dasharray="4 3" stroke-opacity="0.88" />
        <circle cx="${item.startX}" cy="${item.startY}" r="3" fill="${color}" />
        <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="rgba(12,19,36,0.96)" stroke="${color}" stroke-width="1.6" />
        <text x="${x + w / 2}" y="${y + 18.5}" text-anchor="middle" fill="#f8fafc" font-size="12.5" font-weight="700" font-family="${fontFamily}">${escXml(item.text)}</text>`;
    })
    .join("\n");

  // Zone C: Major Arcana path callouts + short leader lines
  const zoneCPathsSvg = layout.pathCallouts
    .map((item) => {
      const { x, y, w, h } = item.rect;
      const leader = item.needsLeader
        ? `<line x1="${item.anchorX}" y1="${item.anchorY}" x2="${item.targetX}" y2="${item.targetY}" stroke="#fde68a" stroke-width="1.4" stroke-opacity="0.85" />
           <circle cx="${item.anchorX}" cy="${item.anchorY}" r="3.2" fill="#fde68a" stroke="#0b1326" stroke-width="1" />`
        : "";
      return `
        ${leader}
        <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="rgba(16,22,40,0.96)" stroke="#fde68a" stroke-width="1.6" />
        <text x="${x + w / 2}" y="${y + 18.5}" text-anchor="middle" fill="#fef3c7" font-size="12.5" font-weight="700" font-family="${fontFamily}">${escXml(item.text)}</text>`;
    })
    .join("\n");

  const metaParts = [
    analysis.dateTimeLabel,
    analysis.groupId,
    "Crowley 托特標準",
  ].filter(Boolean);
  const metaText = metaParts.join("  ·  ");
  const metaPillW = Math.min(720, Math.max(320, metaText.length * 9 + 44));
  const titleText = truncateText(analysis.title, 34);
  const titleFontSize = titleText.length > 24 ? 20.5 : 24.5;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#101a30" />
        <stop offset="100%" stop-color="#070d1a" />
      </linearGradient>
      ${TREE_BACKDROP_DEFS_SVG}
    </defs>

    <rect width="${width}" height="${height}" rx="22" fill="url(#bgGrad)" />
    <rect x="14" y="14" width="${width - 28}" height="${height - 28}" rx="16" fill="none" stroke="rgba(214,180,108,0.38)" stroke-width="1.25" />

    <!-- Centered Classic Header (Option A) -->
    <text x="${width / 2}" y="52" text-anchor="middle" fill="#e6c684" font-size="12" font-weight="700" letter-spacing="2.4" font-family="${fontFamily}">✦ KABBALAH TREE OF LIFE · THOTH TAROT MAP ✦</text>
    <text x="${width / 2}" y="92" text-anchor="middle" fill="#f8fafc" font-size="${titleFontSize}" font-weight="700" font-family="${fontFamily}">${escXml(titleText)}</text>

    <!-- Single Clean Meta Pill -->
    <rect x="${(width - metaPillW) / 2}" y="108" width="${metaPillW}" height="28" rx="14" fill="rgba(214,180,108,0.1)" stroke="rgba(214,180,108,0.28)" />
    <text x="${width / 2}" y="126.5" text-anchor="middle" fill="#cbd5e1" font-size="12.2" font-family="${fontFamily}">${escXml(metaText)}</text>

    <line x1="48" y1="152" x2="${width - 48}" y2="152" stroke="rgba(214,180,108,0.2)" />

    <!-- Centered Tree Stage -->
    <rect x="36" y="166" width="748" height="786" rx="18" fill="rgba(7,11,22,0.86)" stroke="rgba(214,180,108,0.22)" />
    <g transform="translate(${treeOffsetX}, ${treeOffsetY})">
      ${buildTreeBackdropImageSvg(backdropDataUrl)}
      <text x="118" y="24" text-anchor="middle" fill="#fda4af" font-size="12.5" font-weight="700" font-family="${fontFamily}">嚴厲柱 · 界線結構</text>
      <text x="280" y="22" text-anchor="middle" fill="#fde68a" font-size="12.5" font-weight="700" font-family="${fontFamily}">平衡柱 · 核心整合</text>
      <text x="442" y="24" text-anchor="middle" fill="#7dd3fc" font-size="12.5" font-weight="700" font-family="${fontFamily}">慈悲柱 · 擴展流動</text>
      ${inactivePathLines}
      ${activeBeamsSvg}
      ${zoneANodesSvg}
      ${zoneBCardsSvg}
      ${zoneCPathsSvg}
    </g>

    <!-- Minimal Bottom Legend + Subtle Footer -->
    <g transform="translate(166, 984)" font-size="12" fill="#cbd5e1" font-family="${fontFamily}">
      <circle cx="0" cy="-4" r="4.5" fill="#fde68a" /><text x="11" y="0">大牌路徑</text>
      <circle cx="102" cy="-4" r="4.5" fill="${THOTH_SUIT_META.wands.color}" /><text x="113" y="0">權杖・火</text>
      <circle cx="204" cy="-4" r="4.5" fill="${THOTH_SUIT_META.cups.color}" /><text x="215" y="0">聖杯・水</text>
      <circle cx="306" cy="-4" r="4.5" fill="${THOTH_SUIT_META.swords.color}" /><text x="317" y="0">寶劍・風</text>
      <circle cx="408" cy="-4" r="4.5" fill="${THOTH_SUIT_META.pentacles.color}" /><text x="419" y="0">圓盤・土</text>
    </g>
    <text x="${width / 2}" y="1012" text-anchor="middle" fill="#64748b" font-size="10.5" font-family="${fontFamily}">TAROT VALIDATION SYSTEM · ${TOL_KNOWLEDGE_VERSION} · 不使用正逆位</text>
  </svg>`;

  return { svg, width, height };
}

export async function downloadTreeOfLifePng(
  analysis: TreeOfLifeAnalysis,
  courtMode: CourtDisplayMode,
): Promise<void> {
  const backdropDataUrl = await loadBackdropDataUrl();
  const { svg: svgString, width, height } = buildTreeOfLifeExportSvg(
    analysis,
    courtMode,
    backdropDataUrl,
  );
  const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("無法轉繪生命之樹圖檔，請稍後再試。"));
      image.src = url;
    });

    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("無法初始化圖片畫布。");
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);

    const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!pngBlob) throw new Error("無法產生 PNG 圖檔。");

    const now = new Date();
    const dateKey = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
    const safeTitle = analysis.title.replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 24) || "tree";
    const downloadUrl = URL.createObjectURL(pngBlob);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = `tree-of-life-${dateKey}-${safeTitle}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(downloadUrl);
  } finally {
    URL.revokeObjectURL(url);
  }
}
