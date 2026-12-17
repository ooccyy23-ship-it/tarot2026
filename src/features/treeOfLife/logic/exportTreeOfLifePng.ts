import treeOfLifeBgUrl from "../../../assets/tree-of-life-bg.jpg";
import {
  PATH_KNOWLEDGE_BY_NUM,
  SEPHIRAH_KNOWLEDGE_BY_ID,
  TOL_KNOWLEDGE_VERSION,
} from "../data/thothKabbalahKnowledge";
import {
  SEPHIRAH_BY_ID,
  THOTH_PATHS,
  THOTH_SUIT_META,
  type KabbalahLevel,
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

function levelLabelZh(level: KabbalahLevel): string {
  if (level === "supernal") return "高層(1–3)";
  if (level === "ethical") return "中層(4–6)";
  return "下層(7–10)";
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
      while (
        splitAt > 1
        && /[0-9A-Za-z↔\-]/.test(remaining[splitAt - 1])
        && /[0-9A-Za-z↔\-]/.test(remaining[splitAt])
      ) {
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
 * Generates a self-contained 1360×dynamicHeight SVG of the complete Tree of Life Research Card
 * using the exact same 3-zone collision-free layout engine as the interactive page.
 */
export function buildTreeOfLifeExportSvg(
  analysis: TreeOfLifeAnalysis,
  courtMode: CourtDisplayMode,
  backdropDataUrl = "",
): { svg: string; width: number; height: number } {
  const width = 1440;
  const fontFamily = "'Noto Sans TC', 'Microsoft JhengHei', 'PingFang TC', system-ui, sans-serif";
  const layout = computeTreeOfLifeLayout(analysis.cards, courtMode);

  // Left stage spans x: 32..776 (width 744); tree viewBox is x: -76..636 (width 712) -> translate(124, 130)
  const leftStageX = 32;
  const leftStageW = 744;
  const treeOffsetX = leftStageX + 92;
  const treeOffsetY = 132;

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

  // Zone A: 10 Enlarged Sephiroth orbs + M01 fixed short keywords (11px)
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

  // Zone B: Court & Minor card side callouts (12.5px)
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

  // Zone C: Major Arcana path callouts (12.5px)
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

  // Right Column (x: 794..1408, width: 614)
  const rightX = 794;
  const rightW = 614;
  const cardRowH = 74;
  const coordPillW = 160;
  const coordPillX = rightW - 32 - coordPillW - 10;

  const cardsToRender = analysis.cards.slice(0, 6);
  const cardRowsSvg = cardsToRender
    .map((card, i) => {
      const y = 174 + i * (cardRowH + 8);
      const color = SUIT_COLOR[card.suit];
      const originNote = card.translatedFromWaite ? ` · 原：${card.rawCardName}` : "";
      const isMajor = card.kind === "major" && card.path;
      const symbolLine = isMajor
        ? `路徑象徵：${PATH_KNOWLEDGE_BY_NUM[card.path!.pathNumber]?.endpointRelation ?? ""}`
        : card.sephirahId
          ? `質點象徵：${SEPHIRAH_KNOWLEDGE_BY_ID[card.sephirahId].detailedFunction}`
          : "";

      return `
        <g transform="translate(${rightX + 16}, ${y})">
          <rect width="${rightW - 32}" height="${cardRowH}" rx="10" fill="#121d35" stroke="rgba(148,163,184,0.18)" />
          <rect width="4" height="${cardRowH}" rx="2" fill="${color}" />
          <text x="16" y="23" fill="#e6c684" font-size="12.5" font-weight="700" font-family="${fontFamily}">${String(card.position).padStart(2, "0")}</text>
          <text x="40" y="23" fill="#f8fafc" font-size="12.8" font-weight="700" font-family="${fontFamily}">${escXml(truncateText(`${card.thothNameZh}（${card.thothNameEn}）`, 29))}</text>
          <text x="40" y="40" fill="#94a3b8" font-size="10.4" font-family="${fontFamily}">${escXml(truncateText(`${card.metaSubtitle}${originNote}`, 38))}</text>
          <rect x="40" y="47" width="${rightW - 84}" height="20" rx="5" fill="rgba(6,11,22,0.58)" />
          <text x="48" y="60.5" fill="#cbd5e1" font-size="10.2" font-family="${fontFamily}">${escXml(truncateText(symbolLine, 44))}</text>
          <rect x="${coordPillX}" y="10" width="${coordPillW}" height="24" rx="6" fill="rgba(214,180,108,0.12)" stroke="rgba(214,180,108,0.34)" />
          <text x="${coordPillX + coordPillW / 2}" y="25.5" text-anchor="middle" fill="#fde68a" font-size="10.5" font-weight="700" font-family="${fontFamily}">${escXml(card.coordinateLabel)}</text>
        </g>`;
    })
    .join("\n");

  const listBoxH = 56 + cardsToRender.length * (cardRowH + 8) + 8;

  // Box 2: A / B / C Three-Part Independent Statistics
  const statsBoxY = 126 + listBoxH + 12;
  const statsBoxH = 162;
  const fmtPos = (pos: number[]) =>
    pos.length > 0 ? `（${pos.map((n) => String(n).padStart(2, "0")).join("、")}）` : "";
  const endpointText =
    analysis.endpointPathCounts.length > 0
      ? analysis.endpointPathCounts
          .map((e) => `${e.sephirahId} ${SEPHIRAH_BY_ID[e.sephirahId].zhName} ${e.count}條`)
          .join("、")
      : "無大牌路徑端點";
  const crossText =
    analysis.crossLayerPaths.length > 0
      ? `（${analysis.crossLayerPaths.map((x) => `${x.card.thothShortZh} ${levelLabelZh(x.fromLevel)}↔${levelLabelZh(x.toLevel)}`).join("、")}）`
      : "";

  // Box 3: M05 Malkuth A/B Split + Neutral Summary
  const summaryBoxY = statsBoxY + statsBoxH + 12;
  let insightCursorY = summaryBoxY + 96;
  const insightLinesSvg = analysis.insights
    .slice(0, 3)
    .map((ins) => {
      const wrapped = wrapLines(ins, 42, 2);
      const block = wrapped
        .map((line, li) => {
          const y = insightCursorY;
          insightCursorY += 16.5;
          return `<text x="${rightX + 18}" y="${y}" fill="${li === 0 ? "#e2e8f0" : "#cbd5e1"}" font-size="11.2" font-family="${fontFamily}">${li === 0 ? "• " : "  "}${escXml(line)}</text>`;
        })
        .join("\n");
      insightCursorY += 5;
      return block;
    })
    .join("\n");

  const summaryBoxH = Math.max(150, insightCursorY - summaryBoxY + 26);
  const rightBottom = summaryBoxY + summaryBoxH;
  const leftBottom = 126 + 836;
  const height = Math.max(986, rightBottom + 24, leftBottom + 24);
  const leftStageH = height - 150;

  const subtitleParts = [
    analysis.dateTimeLabel,
    analysis.groupId,
    `知識版本 ${TOL_KNOWLEDGE_VERSION}`,
    "托特標準（VIII 調節 / XI 慾望 / IV 皇帝 P28 / XVII 星星 P15）",
    courtMode === "node" ? "宮廷牌：質點落點" : "宮廷牌：側欄虛線連線",
  ].filter(Boolean);

  const malkuthAText =
    analysis.malkuthDirectCards.length > 0
      ? `${analysis.malkuthDirectCards.length} 張（${analysis.malkuthDirectCards.map((c) => `${String(c.position).padStart(2, "0")} ${c.thothShortZh}`).join("、")}）`
      : "0 張";
  const malkuthBText =
    analysis.malkuthPathCards.length > 0
      ? `${analysis.malkuthPathCards.length} 條（${analysis.malkuthPathCards.map((c) => `${String(c.position).padStart(2, "0")} ${c.thothShortZh} P${c.path!.pathNumber}`).join("、")}）`
      : "0 條";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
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
    <text x="38" y="46" fill="#e6c684" font-size="11.5" font-weight="700" letter-spacing="2" font-family="${fontFamily}">✦ KABBALAH TREE OF LIFE · THOTH TAROT MAP</text>
    <text x="${width - 38}" y="46" text-anchor="end" fill="rgba(230,198,132,0.62)" font-size="11" font-family="${fontFamily}">TAROT VALIDATION SYSTEM · 不使用正逆位</text>
    <text x="38" y="78" fill="#f8fafc" font-size="21" font-weight="700" font-family="${fontFamily}">${escXml(truncateText(analysis.title, 48))}</text>
    <text x="38" y="101" fill="#94a3b8" font-size="11.5" font-family="${fontFamily}">${escXml(subtitleParts.join("  ·  "))}</text>
    <line x1="34" y1="112" x2="${width - 34}" y2="112" stroke="rgba(214,180,108,0.2)" />

    <!-- Left Tree Stage -->
    <rect x="${leftStageX}" y="126" width="${leftStageW}" height="${leftStageH}" rx="16" fill="rgba(7,11,22,0.88)" stroke="rgba(214,180,108,0.24)" />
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

    <!-- Legend & Governance Note at bottom of Left Stage -->
    <g transform="translate(${leftStageX + 100}, ${126 + leftStageH - 42})" font-size="11" fill="#94a3b8" font-family="${fontFamily}">
      <circle cx="0" cy="-4" r="4" fill="#fde68a" /><text x="10" y="0">大牌路徑</text>
      <circle cx="96" cy="-4" r="4" fill="${THOTH_SUIT_META.wands.color}" /><text x="106" y="0">權杖・火</text>
      <circle cx="192" cy="-4" r="4" fill="${THOTH_SUIT_META.cups.color}" /><text x="202" y="0">聖杯・水</text>
      <circle cx="288" cy="-4" r="4" fill="${THOTH_SUIT_META.swords.color}" /><text x="298" y="0">寶劍・風</text>
      <circle cx="384" cy="-4" r="4" fill="${THOTH_SUIT_META.pentacles.color}" /><text x="394" y="0">圓盤・土</text>
    </g>
    <text x="${leftStageX + leftStageW / 2}" y="${126 + leftStageH - 16}" text-anchor="middle" fill="#64748b" font-size="10" font-family="${fontFamily}">大牌路徑僅表結構象徵關聯，不代表固定轉換方向、時間順序或因果關係；宮廷／數字牌以虛線連回所屬質點。</text>

    <!-- Right Box 1: M03 Cards -->
    <rect x="${rightX}" y="126" width="${rightW}" height="${listBoxH}" rx="14" fill="rgba(11,18,34,0.82)" stroke="rgba(148,163,184,0.18)" />
    <text x="${rightX + 18}" y="155" fill="#fde68a" font-size="13.2" font-weight="700" font-family="${fontFamily}">托特牌名、元素與生命之樹象徵功能（共 ${analysis.cards.length} 張）</text>
    ${cardRowsSvg}

    <!-- Right Box 2: A / B / C Three-Part Independent Statistics -->
    <rect x="${rightX}" y="${statsBoxY}" width="${rightW}" height="${statsBoxH}" rx="14" fill="rgba(11,18,34,0.82)" stroke="rgba(148,163,184,0.18)" />
    <text x="${rightX + 18}" y="${statsBoxY + 25}" fill="#fde68a" font-size="13.2" font-weight="700" font-family="${fontFamily}">三柱與高・中・下層三段獨立統計（整組維持 ${analysis.cards.length} 張）</text>

    <text x="${rightX + 18}" y="${statsBoxY + 48}" fill="#e6c684" font-size="11.2" font-weight="700" font-family="${fontFamily}">A. 質點直接落牌（合計 ${analysis.directNodeCount} 張，不計大牌端點）</text>
    <text x="${rightX + 18}" y="${statsBoxY + 66}" fill="#cbd5e1" font-size="11" font-family="${fontFamily}">${escXml(`三柱：嚴厲柱 ${analysis.pillarCounts.severity}張${fmtPos(analysis.pillarPositions.severity)} ｜ 平衡柱 ${analysis.pillarCounts.middle}張${fmtPos(analysis.pillarPositions.middle)} ｜ 慈悲柱 ${analysis.pillarCounts.mercy}張${fmtPos(analysis.pillarPositions.mercy)}`)}</text>
    <text x="${rightX + 18}" y="${statsBoxY + 84}" fill="#cbd5e1" font-size="11" font-family="${fontFamily}">${escXml(`層次：高層(1–3) ${analysis.directLevelCounts.supernal}張 ｜ 中層(4–6) ${analysis.directLevelCounts.ethical}張 ｜ 下層(7–10) ${analysis.directLevelCounts.astral_material}張`)}</text>

    <text x="${rightX + 18}" y="${statsBoxY + 108}" fill="#e6c684" font-size="11.2" font-weight="700" font-family="${fontFamily}">B. 大牌路徑層次（合計 ${analysis.majorPathCount} 條，每張大牌計 1 次）</text>
    <text x="${rightX + 18}" y="${statsBoxY + 126}" fill="#cbd5e1" font-size="11" font-family="${fontFamily}">${escXml(truncateText(`高層內 ${analysis.pathLayerCounts.supernal}條 ｜ 中層內 ${analysis.pathLayerCounts.ethical}條 ｜ 下層內 ${analysis.pathLayerCounts.astral_material}條 ｜ 跨層 ${analysis.pathLayerCounts.cross}條${crossText}`, 48))}</text>

    <text x="${rightX + 18}" y="${statsBoxY + 148}" fill="#cbd5e1" font-size="11" font-family="${fontFamily}">${escXml(truncateText(`C. 路徑端點涉及：${endpointText}`, 48))}</text>

    <!-- Right Box 3: M05 Neutral Summary -->
    <rect x="${rightX}" y="${summaryBoxY}" width="${rightW}" height="${summaryBoxH}" rx="14" fill="rgba(11,18,34,0.82)" stroke="rgba(148,163,184,0.18)" />
    <text x="${rightX + 18}" y="${summaryBoxY + 25}" fill="#fde68a" font-size="13.2" font-weight="700" font-family="${fontFamily}">象徵結構摘要（去因果化表述）</text>

    <rect x="${rightX + 18}" y="${summaryBoxY + 36}" width="${(rightW - 44) / 2}" height="38" rx="8" fill="${analysis.malkuthDirectCards.length > 0 ? "rgba(16,185,129,0.1)" : "rgba(16,26,50,0.75)"}" stroke="${analysis.malkuthDirectCards.length > 0 ? "rgba(110,231,183,0.42)" : "rgba(148,163,184,0.22)"}" />
    <text x="${rightX + 28}" y="${summaryBoxY + 51}" fill="#94a3b8" font-size="10" font-family="${fontFamily}">情況 A｜10 王國直接質點落牌</text>
    <text x="${rightX + 28}" y="${summaryBoxY + 67}" fill="#f8fafc" font-size="11" font-weight="700" font-family="${fontFamily}">${escXml(truncateText(`直接質點落牌 ${malkuthAText}`, 24))}</text>

    <rect x="${rightX + 26 + (rightW - 44) / 2}" y="${summaryBoxY + 36}" width="${(rightW - 44) / 2}" height="38" rx="8" fill="${analysis.malkuthPathCards.length > 0 ? "rgba(16,185,129,0.1)" : "rgba(16,26,50,0.75)"}" stroke="${analysis.malkuthPathCards.length > 0 ? "rgba(110,231,183,0.42)" : "rgba(148,163,184,0.22)"}" />
    <text x="${rightX + 36 + (rightW - 44) / 2}" y="${summaryBoxY + 51}" fill="#94a3b8" font-size="10" font-family="${fontFamily}">情況 B｜10 王國大牌路徑端點</text>
    <text x="${rightX + 36 + (rightW - 44) / 2}" y="${summaryBoxY + 67}" fill="#f8fafc" font-size="11" font-weight="700" font-family="${fontFamily}">${escXml(truncateText(`路徑端點涉及 ${malkuthBText}`, 24))}</text>

    ${insightLinesSvg}

    <text x="${rightX + 18}" y="${summaryBoxY + summaryBoxH - 10}" fill="#64748b" font-size="9.8" font-family="${fontFamily}">治理聲明：僅為結構象徵觀察，不代表心理強度、轉化程度或事件發生機率（原始正逆位保留於 RNTC）。</text>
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
