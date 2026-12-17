import {
  SEPHIRAH_BY_ID,
  SEPHIROTH_LIST,
  THOTH_PATHS,
  THOTH_SUIT_META,
  type SephirahId,
  type ThothSuitKey,
} from "../data/thothKabbalahMap";
import treeOfLifeBgUrl from "../../../assets/tree-of-life-bg.jpg";
import {
  buildTreeBackdropImageSvg,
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

function wrapLines(text: string, maxCharsPerLine: number, maxLines = 3): string[] {
  const lines: string[] = [];
  let remaining = text.trim();
  while (remaining.length > 0 && lines.length < maxLines) {
    if (remaining.length <= maxCharsPerLine || lines.length === maxLines - 1) {
      lines.push(truncateText(remaining, maxCharsPerLine + 2));
      break;
    }
    let splitAt = maxCharsPerLine;
    // Prefer breaking cleanly after Chinese punctuation or space
    const windowStr = remaining.slice(0, maxCharsPerLine);
    const punctIdx = Math.max(
      windowStr.lastIndexOf("、"),
      windowStr.lastIndexOf("，"),
      windowStr.lastIndexOf("："),
      windowStr.lastIndexOf("。"),
      windowStr.lastIndexOf("）"),
      windowStr.lastIndexOf(" "),
    );
    if (punctIdx >= Math.floor(maxCharsPerLine * 0.55)) {
      splitAt = punctIdx + 1;
    } else {
      // Never split inside ASCII numbers/letters/symbols (e.g. `05`, `P28`, `8↔10`)
      while (splitAt > 1 && /[0-9A-Za-z↔\-]/.test(remaining[splitAt - 1]) && /[0-9A-Za-z↔\-]/.test(remaining[splitAt])) {
        splitAt -= 1;
      }
    }
    lines.push(remaining.slice(0, splitAt).trimEnd());
    remaining = remaining.slice(splitAt).trimStart();
  }
  return lines;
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
 * Generates a self-contained 1280×860 SVG of the complete Tree of Life Research Card
 * (Left: Thoth Kabbalah Tree of Life; Right: Thoth card table, pillar/level bars, and structural notes)
 * ready to rasterize to high-DPI PNG without any external font or CORS dependency.
 */
export function buildTreeOfLifeExportSvg(
  analysis: TreeOfLifeAnalysis,
  courtMode: CourtDisplayMode,
  backdropDataUrl = "",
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

  // Offset tree into left stage (x: 36..672, y: 126..824); center when no side court cards
  const treeOffsetX = courtMode === "side" && sideCourtCards.length > 0 ? 36 : 74;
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

  // Right column cards list (x: 690..1244)
  const rightX = 690;
  const rightW = 554;
  const cardRowH = 54;
  const coordPillW = 158;
  const coordPillX = rightW - 32 - coordPillW - 10;
  const cardRowsSvg = analysis.cards.slice(0, 6).map((card, i) => {
    const y = 176 + i * (cardRowH + 8);
    const color = SUIT_COLOR[card.suit];
    const originNote = card.translatedFromWaite ? ` · 原：${card.rawCardName}` : "";
    return `
      <g transform="translate(${rightX + 16}, ${y})">
        <rect width="${rightW - 32}" height="${cardRowH}" rx="10" fill="#121d35" stroke="rgba(148,163,184,0.18)" />
        <rect width="4" height="${cardRowH}" rx="2" fill="${color}" />
        <text x="18" y="32" fill="#e6c684" font-size="13" font-weight="700" font-family="${fontFamily}">${String(card.position).padStart(2, "0")}</text>
        <text x="44" y="23" fill="#f8fafc" font-size="13" font-weight="700" font-family="${fontFamily}">${escXml(truncateText(`${card.thothNameZh}（${card.thothNameEn}）`, 27))}</text>
        <text x="44" y="42" fill="#94a3b8" font-size="10.8" font-family="${fontFamily}">${escXml(truncateText(`${card.metaSubtitle}${originNote}`, 34))}</text>
        <rect x="${coordPillX}" y="14" width="${coordPillW}" height="26" rx="6" fill="rgba(214,180,108,0.12)" stroke="rgba(214,180,108,0.34)" />
        <text x="${coordPillX + coordPillW / 2}" y="31" text-anchor="middle" fill="#fde68a" font-size="10.8" font-weight="700" font-family="${fontFamily}">${escXml(card.coordinateLabel)}</text>
      </g>`;
  }).join("\n");

  const listBoxH = Math.max(120, 56 + analysis.cards.slice(0, 6).length * (cardRowH + 8));
  const statsBoxY = 126 + listBoxH + 14;
  const nodeTotal = Math.max(1, analysis.pillarCounts.severity + analysis.pillarCounts.middle + analysis.pillarCounts.mercy);
  const barW = rightW - 36;

  const sevW = Math.round((analysis.pillarCounts.severity / nodeTotal) * barW);
  const midW = Math.round((analysis.pillarCounts.middle / nodeTotal) * barW);
  const merW = Math.round((analysis.pillarCounts.mercy / nodeTotal) * barW);
  const fmtPos = (arr: number[]) => (arr.length > 0 ? `（${arr.map((n) => String(n).padStart(2, "0")).join("、")}）` : "");
  const touchedText = analysis.majorTouchedSephiroth.length > 0
    ? analysis.majorTouchedSephiroth.map((id) => `${id} ${SEPHIRAH_BY_ID[id].zhName}`).join("、")
    : "無";

  const statsBoxH = 158;
  const insightsBoxY = statsBoxY + statsBoxH + 14;
  let insightCursorY = insightsBoxY + 44;
  const insightLinesSvg = analysis.insights.slice(0, 3).map((ins) => {
    const wrapped = wrapLines(ins, 36, 3);
    const block = wrapped.map((line, li) => {
      const y = insightCursorY;
      insightCursorY += 17;
      return `<text x="${rightX + 20}" y="${y}" fill="${li === 0 ? "#e2e8f0" : "#cbd5e1"}" font-size="11.8" font-family="${fontFamily}">${li === 0 ? "• " : "  "}${escXml(line)}</text>`;
    }).join("\n");
    insightCursorY += 6;
    return block;
  }).join("\n");

  const subtitleParts = [
    analysis.dateTimeLabel,
    analysis.groupId,
    "托特標準（VIII 調節 / XI 慾望 / IV 皇帝 P28 / XVII 星星 P15）",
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

    <!-- Left Tree Stage with Custom Midnight Botanical Tree of Life Backdrop -->
    <rect x="36" y="126" width="636" height="698" rx="16" fill="rgba(7,11,22,0.84)" stroke="rgba(214,180,108,0.24)" />
    <g transform="translate(${treeOffsetX}, ${treeOffsetY})">
      ${buildTreeBackdropImageSvg(backdropDataUrl)}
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

    <!-- Right Column Box 2: Three Pillars (Nodes Only) + Major Paths + Grounding -->
    <rect x="${rightX}" y="${statsBoxY}" width="${rightW}" height="${statsBoxH}" rx="14" fill="rgba(11,18,34,0.78)" stroke="rgba(148,163,184,0.18)" />
    <text x="${rightX + 18}" y="${statsBoxY + 26}" fill="#fde68a" font-size="13.5" font-weight="700" font-family="${fontFamily}">三柱落點、大牌路徑與落地層次</text>
    <text x="${rightX + 18}" y="${statsBoxY + 50}" fill="#cbd5e1" font-size="11.2" font-family="${fontFamily}">${escXml(`質點落點：嚴厲柱 ${analysis.pillarCounts.severity} 張${fmtPos(analysis.pillarPositions.severity)} ｜ 平衡柱 ${analysis.pillarCounts.middle} 張${fmtPos(analysis.pillarPositions.middle)} ｜ 慈悲柱 ${analysis.pillarCounts.mercy} 張${fmtPos(analysis.pillarPositions.mercy)}`)}</text>
    <rect x="${rightX + 18}" y="${statsBoxY + 60}" width="${barW}" height="7" rx="3.5" fill="rgba(148,163,184,0.14)" />
    <rect x="${rightX + 18}" y="${statsBoxY + 60}" width="${sevW}" height="7" rx="3.5" fill="#fda4af" />
    <rect x="${rightX + 18 + sevW}" y="${statsBoxY + 60}" width="${midW}" height="7" rx="3.5" fill="#fde68a" />
    <rect x="${rightX + 18 + sevW + midW}" y="${statsBoxY + 60}" width="${merW}" height="7" rx="3.5" fill="#7dd3fc" />

    <text x="${rightX + 18}" y="${statsBoxY + 90}" fill="#fde68a" font-size="11.2" font-family="${fontFamily}">${escXml(truncateText(`大牌路徑（跨柱連動）：${analysis.majorPathCount} 條（觸及 ${touchedText}）`, 44))}</text>
    <text x="${rightX + 18}" y="${statsBoxY + 114}" fill="#cbd5e1" font-size="11.2" font-family="${fontFamily}">高層理念（1–3）：${analysis.levelCounts.supernal} 張　｜　中層心理（4–6）：${analysis.levelCounts.ethical} 張　｜　行動與現實（7–10）：${analysis.levelCounts.astral_material} 張</text>
    <text x="${rightX + 18}" y="${statsBoxY + 138}" fill="${analysis.reachesMalkuth ? "#6ee7b7" : "#fde68a"}" font-size="11.2" font-weight="700" font-family="${fontFamily}">${analysis.reachesMalkuth ? "✓ 已觸及 10 王國（Malkuth）現實落地節點" : "○ 尚未直接連至 10 王國（Malkuth）現實落地節點"}</text>

    <!-- Right Column Box 3: Insights -->
    ${insightsBoxY + 110 <= height - 18 ? `
      <rect x="${rightX}" y="${insightsBoxY}" width="${rightW}" height="${height - 32 - insightsBoxY}" rx="14" fill="rgba(11,18,34,0.78)" stroke="rgba(148,163,184,0.18)" />
      <text x="${rightX + 18}" y="${insightsBoxY + 24}" fill="#fde68a" font-size="13.5" font-weight="700" font-family="${fontFamily}">白話結構重點</text>
      ${insightLinesSvg}
    ` : ""}
  </svg>`;
}

export async function downloadTreeOfLifePng(
  analysis: TreeOfLifeAnalysis,
  courtMode: CourtDisplayMode,
): Promise<void> {
  const backdropDataUrl = await loadBackdropDataUrl();
  const svgString = buildTreeOfLifeExportSvg(analysis, courtMode, backdropDataUrl);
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
