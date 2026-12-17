import {
  SEPHIRAH_BY_ID,
  SEPHIROTH_LIST,
  THOTH_PATHS,
  THOTH_SUIT_META,
  type SephirahId,
  type ThothSuitKey,
} from "../data/thothKabbalahMap";
import {
  TREE_BACKDROP_ART_SVG,
  TREE_BACKDROP_DEFS_SVG,
} from "../data/treeOfLifeBackdropSvg";
import type { TreeOfLifeAnalysis, TreeOfLifeMappedCard } from "./parseTreeOfLifeInput";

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

function wrapLines(text: string, maxCharsPerLine: number, maxLines = 2): string[] {
  const lines: string[] = [];
  let remaining = text.trim();
  while (remaining.length > 0 && lines.length < maxLines) {
    if (remaining.length <= maxCharsPerLine || lines.length === maxLines - 1) {
      lines.push(truncateText(remaining, maxCharsPerLine));
      break;
    }
    lines.push(remaining.slice(0, maxCharsPerLine));
    remaining = remaining.slice(maxCharsPerLine);
  }
  return lines;
}

/**
 * Generates a self-contained 1280×860 SVG of the complete Tree of Life Research Card
 * (Left: Thoth Kabbalah Tree of Life; Right: Thoth card table, pillar/level bars, and structural notes)
 * ready to rasterize to high-DPI PNG without any external font or CORS dependency.
 */
export function buildTreeOfLifeExportSvg(
  analysis: TreeOfLifeAnalysis,
  courtMode: CourtDisplayMode,
): string {
  const width = 1280;
  const height = 860;
  const fontFamily = "'Noto Sans TC', 'Microsoft JhengHei', 'PingFang TC', system-ui, sans-serif";

  const activePathsByNum = new Map<number, TreeOfLifeMappedCard[]>();
  const nodeCardsBySeph = new Map<SephirahId, TreeOfLifeMappedCard[]>();
  const sideCourtCards: TreeOfLifeMappedCard[] = [];
  const activeEndpoints = new Set<SephirahId>(analysis.activeEndpointSephiroth);

  for (const card of analysis.cards) {
    if (card.kind === "major" && card.path) {
      const list = activePathsByNum.get(card.path.pathNumber) ?? [];
      list.push(card);
      activePathsByNum.set(card.path.pathNumber, list);
    } else if (card.sephirahId) {
      if (card.kind === "court" && courtMode === "side") {
        sideCourtCards.push(card);
        activeEndpoints.add(card.sephirahId);
      } else {
        const list = nodeCardsBySeph.get(card.sephirahId) ?? [];
        list.push(card);
        nodeCardsBySeph.set(card.sephirahId, list);
      }
    }
  }

  // Offset tree into left stage (x: 34..674, y: 120..804)
  const treeOffsetX = 36;
  const treeOffsetY = 126;

  // Build 22 inactive paths (golden hairlines)
  const inactivePathLines = THOTH_PATHS.map((p) => {
    const a = SEPHIRAH_BY_ID[p.from];
    const b = SEPHIRAH_BY_ID[p.to];
    return `<line x1="${a.cx}" y1="${a.cy}" x2="${b.cx}" y2="${b.cy}" stroke="rgba(253,230,138,0.28)" stroke-width="1.4" />`;
  }).join("\n");

  // Build active major paths (3-layer luminous energy beams)
  const activePathEls = [...activePathsByNum.entries()].map(([pathNum, cards]) => {
    const path = THOTH_PATHS.find((p) => p.pathNumber === pathNum)!;
    const a = SEPHIRAH_BY_ID[path.from];
    const b = SEPHIRAH_BY_ID[path.to];
    const mx = (a.cx + b.cx) / 2;
    const my = (a.cy + b.cy) / 2;
    const label = cards
      .map((c) => `${String(c.position).padStart(2, "0")} ${c.thothShortZh}`)
      .join(" / ");
    const pillW = Math.max(96, label.length * 10 + 34);
    return `
      <line x1="${a.cx}" y1="${a.cy}" x2="${b.cx}" y2="${b.cy}" stroke="#f59e0b" stroke-width="10" stroke-opacity="0.34" stroke-linecap="round" filter="url(#tolBeamGlow)" />
      <line x1="${a.cx}" y1="${a.cy}" x2="${b.cx}" y2="${b.cy}" stroke="#fde68a" stroke-width="4.2" stroke-linecap="round" />
      <line x1="${a.cx}" y1="${a.cy}" x2="${b.cx}" y2="${b.cy}" stroke="#fffbeb" stroke-width="1.5" stroke-linecap="round" />
      <g transform="translate(${mx}, ${my})">
        <rect x="${-pillW / 2}" y="-12" width="${pillW}" height="24" rx="12" fill="rgba(16,22,40,0.92)" stroke="#fde68a" stroke-width="1.4" />
        <text x="0" y="4" text-anchor="middle" fill="#fef3c7" font-size="11" font-weight="700" font-family="${fontFamily}">${escXml(`${label} · P${path.pathNumber}`)}</text>
      </g>`;
  }).join("\n");

  // Build side court cards if courtMode === "side"
  const sideCourtEls = sideCourtCards.map((card, idx) => {
    const seph = SEPHIRAH_BY_ID[card.sephirahId!];
    const boxX = 508;
    const boxY = 82 + idx * 92;
    const color = SUIT_COLOR[card.suit];
    return `
      <line x1="${seph.cx}" y1="${seph.cy}" x2="${boxX}" y2="${boxY + 34}" stroke="${color}" stroke-width="1.8" stroke-dasharray="5 4" />
      <rect x="${boxX}" y="${boxY}" width="110" height="72" rx="10" fill="#12213d" stroke="${color}" stroke-width="1.4" />
      <text x="${boxX + 55}" y="${boxY + 18}" text-anchor="middle" fill="${color}" font-size="10" font-weight="700" font-family="${fontFamily}">宮廷席位</text>
      <text x="${boxX + 55}" y="${boxY + 36}" text-anchor="middle" fill="#f8fafc" font-size="11.5" font-weight="700" font-family="${fontFamily}">${escXml(`${String(card.position).padStart(2, "0")} ${card.thothShortZh}`)}</text>
      <text x="${boxX + 55}" y="${boxY + 52}" text-anchor="middle" fill="#cbd5e1" font-size="10" font-family="${fontFamily}">${escXml(card.courtElementCombo ?? "")}</text>
      <text x="${boxX + 55}" y="${boxY + 65}" text-anchor="middle" fill="#94a3b8" font-size="9.5" font-family="${fontFamily}">→ ${seph.id} ${seph.zhName}</text>`;
  }).join("\n");

  // Build 10 Sephiroth luminous orbs + node card pills
  const sephNodes = SEPHIROTH_LIST.map((seph) => {
    const cardsOnNode = nodeCardsBySeph.get(seph.id) ?? [];
    const hasCards = cardsOnNode.length > 0;
    const isEndpoint = activeEndpoints.has(seph.id);
    const primaryColor = hasCards
      ? SUIT_COLOR[cardsOnNode[0].suit]
      : isEndpoint
        ? "#fde68a"
        : "rgba(230,198,132,0.52)";
    const radius = hasCards ? 27 : isEndpoint ? 25 : 23;
    const fill = hasCards || isEndpoint ? "url(#tolOrbGold)" : "url(#tolOrbIdle)";
    const halo = hasCards || isEndpoint
      ? `<circle r="${radius + 9}" fill="${hasCards ? primaryColor : "#fde68a"}" opacity="${hasCards ? 0.24 : 0.14}" filter="url(#tolSoftGlow)" />`
      : "";

    const cardTags = cardsOnNode.map((card, idx) => {
      const color = SUIT_COLOR[card.suit];
      const prefix = card.kind === "court" ? "♛ " : "";
      const tagText = `${prefix}${String(card.position).padStart(2, "0")} ${card.thothShortZh}`;
      const tagW = Math.max(94, tagText.length * 10 + 18);
      const yOffset = idx === 0 ? 32 : -53 - (idx - 1) * 24;
      return `
        <rect x="${-tagW / 2}" y="${yOffset}" width="${tagW}" height="21" rx="10" fill="rgba(12,19,36,0.92)" stroke="${color}" stroke-width="1.25" />
        <text x="0" y="${yOffset + 14}" text-anchor="middle" fill="#f8fafc" font-size="10.5" font-weight="700" font-family="${fontFamily}">${escXml(tagText)}</text>`;
    }).join("\n");

    return `
      <g transform="translate(${seph.cx}, ${seph.cy})">
        ${halo}
        <circle r="${radius}" fill="${fill}" stroke="${primaryColor}" stroke-width="${hasCards ? 2.6 : 1.7}" />
        <circle r="${radius - 3}" fill="rgba(8,13,25,0.48)" />
        <text y="-2" text-anchor="middle" fill="#ffffff" font-size="11.5" font-weight="700" font-family="${fontFamily}">${seph.id} ${seph.zhName}</text>
        <text y="12" text-anchor="middle" fill="${hasCards || isEndpoint ? "#fef3c7" : "#94a3b8"}" font-size="9" font-family="${fontFamily}">${seph.hebrewEn}</text>
        ${cardTags}
      </g>`;
  }).join("\n");

  // Right column cards list (x: 690..1242)
  const rightX = 690;
  const rightW = 554;
  const cardRowH = 54;
  const cardRowsSvg = analysis.cards.slice(0, 6).map((card, i) => {
    const y = 176 + i * (cardRowH + 8);
    const color = SUIT_COLOR[card.suit];
    const originNote = card.translatedFromWaite ? ` · 原：${card.rawCardName}` : "";
    return `
      <g transform="translate(${rightX + 16}, ${y})">
        <rect width="${rightW - 32}" height="${cardRowH}" rx="10" fill="#121d35" stroke="rgba(148,163,184,0.18)" />
        <rect width="4" height="${cardRowH}" rx="2" fill="${color}" />
        <text x="20" y="32" fill="#e6c684" font-size="13" font-weight="700" font-family="${fontFamily}">${String(card.position).padStart(2, "0")}</text>
        <text x="48" y="23" fill="#f8fafc" font-size="13.5" font-weight="700" font-family="${fontFamily}">${escXml(truncateText(`${card.thothNameZh}（${card.thothNameEn}）`, 32))}</text>
        <text x="48" y="42" fill="#94a3b8" font-size="11" font-family="${fontFamily}">${escXml(truncateText(`${card.metaSubtitle}${originNote}`, 42))}</text>
        <rect x="${rightW - 168}" y="14" width="124" height="25" rx="6" fill="rgba(214,180,108,0.12)" stroke="rgba(214,180,108,0.34)" />
        <text x="${rightW - 106}" y="31" text-anchor="middle" fill="#fde68a" font-size="11" font-weight="700" font-family="${fontFamily}">${escXml(truncateText(card.coordinateLabel, 14))}</text>
      </g>`;
  }).join("\n");

  const listBoxH = Math.max(120, 56 + analysis.cards.slice(0, 6).length * (cardRowH + 8));
  const statsBoxY = 126 + listBoxH + 14;
  const totalCount = Math.max(1, analysis.cards.length);
  const barW = rightW - 36;

  const sevW = Math.round((analysis.pillarCounts.severity / totalCount) * barW);
  const midW = Math.round((analysis.pillarCounts.middle / totalCount) * barW);
  const merW = Math.round((analysis.pillarCounts.mercy / totalCount) * barW);

  const insightsBoxY = statsBoxY + 154;
  const insightLinesSvg = analysis.insights.slice(0, 3).map((ins, idx) => {
    const wrapped = wrapLines(ins, 36, 2);
    const baseY = insightsBoxY + 46 + idx * 42;
    return wrapped.map((line, li) => (
      `<text x="${rightX + 20}" y="${baseY + li * 17}" fill="${li === 0 ? "#e2e8f0" : "#cbd5e1"}" font-size="12" font-family="${fontFamily}">${li === 0 ? "• " : "  "}${escXml(line)}</text>`
    )).join("\n");
  }).join("\n");

  const subtitleParts = [
    analysis.dateTimeLabel,
    "托特塔羅標準（Crowley：VIII 調節 / XI 慾望 / IV 皇帝 P28 / XVII 星星 P15）",
    courtMode === "node" ? "宮廷牌：質點落點" : "宮廷牌：側欄虛線連線",
  ].filter(Boolean);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#101a30" />
        <stop offset="100%" stop-color="#080e1c" />
      </linearGradient>
      ${TREE_BACKDROP_DEFS_SVG}
    </defs>

    <rect width="${width}" height="${height}" rx="20" fill="url(#bgGrad)" />
    <rect x="12" y="12" width="${width - 24}" height="${height - 24}" rx="16" fill="none" stroke="rgba(214,180,108,0.34)" stroke-width="1.2" />

    <!-- Header -->
    <text x="40" y="48" fill="#e6c684" font-size="12" font-weight="700" letter-spacing="2" font-family="${fontFamily}">✦ KABBALAH TREE OF LIFE · THOTH TAROT MAP</text>
    <text x="${width - 40}" y="48" text-anchor="end" fill="rgba(230,198,132,0.58)" font-size="11" font-family="${fontFamily}">TAROT VALIDATION SYSTEM</text>
    <text x="40" y="80" fill="#f8fafc" font-size="22" font-weight="700" font-family="${fontFamily}">${escXml(truncateText(analysis.title, 44))}</text>
    <text x="40" y="103" fill="#94a3b8" font-size="12" font-family="${fontFamily}">${escXml(subtitleParts.join("  ·  "))}</text>
    <line x1="36" y1="114" x2="${width - 36}" y2="114" stroke="rgba(214,180,108,0.2)" />

    <!-- Left Tree Stage with Starry Ancient Tree Backdrop -->
    <rect x="36" y="126" width="636" height="698" rx="16" fill="rgba(7,11,22,0.84)" stroke="rgba(214,180,108,0.24)" />
    <g transform="translate(${treeOffsetX}, ${treeOffsetY})">
      ${TREE_BACKDROP_ART_SVG}
      <text x="116" y="28" text-anchor="middle" fill="#fda4af" font-size="11" font-weight="700" font-family="${fontFamily}">嚴厲柱 · 界線結構</text>
      <text x="280" y="26" text-anchor="middle" fill="#fde68a" font-size="11" font-weight="700" font-family="${fontFamily}">平衡柱 · 核心落地</text>
      <text x="444" y="28" text-anchor="middle" fill="#7dd3fc" font-size="11" font-weight="700" font-family="${fontFamily}">慈悲柱 · 擴展流動</text>
      ${inactivePathLines}
      ${activePathEls}
      ${sideCourtEls}
      ${sephNodes}
    </g>

    <!-- Legend at bottom of Left Stage -->
    <g transform="translate(80, 804)" font-size="11" fill="#94a3b8" font-family="${fontFamily}">
      <circle cx="0" cy="-4" r="4" fill="#fde68a" /><text x="10" y="0">大牌路徑</text>
      <circle cx="88" cy="-4" r="4" fill="${THOTH_SUIT_META.wands.color}" /><text x="98" y="0">權杖・火</text>
      <circle cx="176" cy="-4" r="4" fill="${THOTH_SUIT_META.cups.color}" /><text x="186" y="0">聖杯・水</text>
      <circle cx="264" cy="-4" r="4" fill="${THOTH_SUIT_META.swords.color}" /><text x="274" y="0">寶劍・風</text>
      <circle cx="352" cy="-4" r="4" fill="${THOTH_SUIT_META.pentacles.color}" /><text x="362" y="0">圓盤・土</text>
    </g>

    <!-- Right Column Box 1: Thoth Cards & Coordinates -->
    <rect x="${rightX}" y="126" width="${rightW}" height="${listBoxH}" rx="14" fill="rgba(11,18,34,0.78)" stroke="rgba(148,163,184,0.18)" />
    <text x="${rightX + 18}" y="156" fill="#fde68a" font-size="13.5" font-weight="700" font-family="${fontFamily}">托特牌名與生命之樹座標（共 ${analysis.cards.length} 張）</text>
    ${cardRowsSvg}

    <!-- Right Column Box 2: Three Pillars & Grounding -->
    <rect x="${rightX}" y="${statsBoxY}" width="${rightW}" height="140" rx="14" fill="rgba(11,18,34,0.78)" stroke="rgba(148,163,184,0.18)" />
    <text x="${rightX + 18}" y="${statsBoxY + 28}" fill="#fde68a" font-size="13.5" font-weight="700" font-family="${fontFamily}">三柱能量與落地層次速覽</text>
    <text x="${rightX + 18}" y="${statsBoxY + 52}" fill="#cbd5e1" font-size="11.5" font-family="${fontFamily}">嚴厲柱（左・界線結構）：${analysis.pillarCounts.severity} 張　｜　平衡柱（中・核心協調）：${analysis.pillarCounts.middle} 張　｜　慈悲柱（右・擴展流動）：${analysis.pillarCounts.mercy} 張</text>
    <rect x="${rightX + 18}" y="${statsBoxY + 62}" width="${barW}" height="8" rx="4" fill="rgba(148,163,184,0.14)" />
    <rect x="${rightX + 18}" y="${statsBoxY + 62}" width="${sevW}" height="8" rx="4" fill="#fda4af" />
    <rect x="${rightX + 18 + sevW}" y="${statsBoxY + 62}" width="${midW}" height="8" rx="4" fill="#fde68a" />
    <rect x="${rightX + 18 + sevW + midW}" y="${statsBoxY + 62}" width="${merW}" height="8" rx="4" fill="#7dd3fc" />

    <text x="${rightX + 18}" y="${statsBoxY + 98}" fill="#cbd5e1" font-size="11.5" font-family="${fontFamily}">高層理念（1–3）：${analysis.levelCounts.supernal} 張　｜　中層心理（4–6）：${analysis.levelCounts.ethical} 張　｜　行動與現實（7–10）：${analysis.levelCounts.astral_material} 張</text>
    <text x="${rightX + 18}" y="${statsBoxY + 122}" fill="${analysis.reachesMalkuth ? "#6ee7b7" : "#fde68a"}" font-size="11.5" font-weight="700" font-family="${fontFamily}">${analysis.reachesMalkuth ? "✓ 已觸及 10 王國（Malkuth）現實落地節點" : "○ 尚未直接連至 10 王國（Malkuth）現實落地節點"}</text>

    <!-- Right Column Box 3: Insights -->
    ${insightsBoxY + 140 <= height - 18 ? `
      <rect x="${rightX}" y="${insightsBoxY}" width="${rightW}" height="${height - 36 - insightsBoxY}" rx="14" fill="rgba(11,18,34,0.78)" stroke="rgba(148,163,184,0.18)" />
      <text x="${rightX + 18}" y="${insightsBoxY + 26}" fill="#fde68a" font-size="13.5" font-weight="700" font-family="${fontFamily}">白話結構重點</text>
      ${insightLinesSvg}
    ` : ""}
  </svg>`;
}

export async function downloadTreeOfLifePng(
  analysis: TreeOfLifeAnalysis,
  courtMode: CourtDisplayMode,
): Promise<void> {
  const svgString = buildTreeOfLifeExportSvg(analysis, courtMode);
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
    canvas.width = 1280 * scale;
    canvas.height = 860 * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("無法初始化圖片畫布。");
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, 1280, 860);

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
