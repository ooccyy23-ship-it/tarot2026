import { SEPHIRAH_KNOWLEDGE_BY_ID } from "../data/thothKabbalahKnowledge";
import {
  SEPHIRAH_BY_ID,
  SEPHIROTH_LIST,
  THOTH_PATHS,
  type SephirahId,
  type ThothPathSpec,
} from "../data/thothKabbalahMap";
import type { TreeOfLifeMappedCard } from "./parseTreeOfLifeInput";

export type LayoutRect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type TreeNodeLayout = {
  sephirahId: SephirahId;
  cx: number;
  cy: number;
  r: number;
  hasCards: boolean;
  isEndpoint: boolean;
  cardsOnNode: TreeOfLifeMappedCard[];
  shortKeyword: string;
  kwRect: LayoutRect;
};

export type PlacedCardCallout = {
  card: TreeOfLifeMappedCard;
  sephirahId: SephirahId;
  text: string;
  rect: LayoutRect;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
};

export type PlacedPathCallout = {
  path: ThothPathSpec;
  cards: TreeOfLifeMappedCard[];
  text: string;
  rect: LayoutRect;
  anchorX: number;
  anchorY: number;
  targetX: number;
  targetY: number;
  needsLeader: boolean;
};

export type TreeOfLifeLayout = {
  nodes: TreeNodeLayout[];
  nodeCoordsById: Record<SephirahId, { cx: number; cy: number }>;
  activePaths: Array<{ path: ThothPathSpec; cards: TreeOfLifeMappedCard[] }>;
  cardCallouts: PlacedCardCallout[];
  pathCallouts: PlacedPathCallout[];
  allLabelRects: Array<{ id: string; zone: "A" | "B" | "C"; rect: LayoutRect }>;
};

export const TREE_STAGE_VIEWBOX = {
  minX: -76,
  minY: 0,
  width: 712,
  height: 758,
} as const;

const SVG_BOUNDS = {
  minX: -70,
  maxX: 630,
  minY: 38,
  maxY: 748,
};

export const TREE_LABEL_MIN_GAP = 8;

/**
 * Display projection from fixed Sephiroth topology to spacious visual canvas
 * (keeps thothKabbalahMap.ts untouched while giving larger orbs & readable typography room).
 */
function projectNodeCoord(sephId: SephirahId): { cx: number; cy: number } {
  const base = SEPHIRAH_BY_ID[sephId];
  const cx = Math.round(280 + (base.cx - 280) * 1.06);
  const cy = Math.round(74 + (base.cy - 68) * 1.135);
  return { cx, cy };
}

type CandidateRect = LayoutRect & {
  priorityPenalty: number;
  anchorX?: number;
  anchorY?: number;
};

type Segment = { x1: number; y1: number; x2: number; y2: number };

export function measurePillWidth(text: string, fontSize = 12.5): number {
  let px = 0;
  for (const ch of text) {
    if (/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch)) px += fontSize * 1.04;
    else if (/[♛·↔]/.test(ch)) px += fontSize * 0.95;
    else px += fontSize * 0.62;
  }
  return Math.ceil(px + 22);
}

function rectsOverlap(a: LayoutRect, b: LayoutRect, gap = TREE_LABEL_MIN_GAP): boolean {
  return !(
    a.x + a.w + gap <= b.x ||
    b.x + b.w + gap <= a.x ||
    a.y + a.h + gap <= b.y ||
    b.y + b.h + gap <= a.y
  );
}

function insideBounds(r: LayoutRect): boolean {
  return (
    r.x >= SVG_BOUNDS.minX &&
    r.x + r.w <= SVG_BOUNDS.maxX &&
    r.y >= SVG_BOUNDS.minY &&
    r.y + r.h <= SVG_BOUNDS.maxY
  );
}

function pointToSegmentDist(px: number, py: number, s: Segment): number {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const lenSq = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - s.x1) * dx + (py - s.y1) * dy) / lenSq));
  return Math.hypot(px - (s.x1 + t * dx), py - (s.y1 + t * dy));
}

function pickBestCandidate(
  candidates: CandidateRect[],
  occupied: LayoutRect[],
  activeSegments: Segment[],
  anchorX: number,
  anchorY: number,
): CandidateRect | null {
  let best: CandidateRect | null = null;
  let bestScore = Infinity;

  for (const cand of candidates) {
    if (!insideBounds(cand)) continue;
    let collides = false;
    for (const occ of occupied) {
      if (rectsOverlap(cand, occ, TREE_LABEL_MIN_GAP)) {
        collides = true;
        break;
      }
    }
    if (collides) continue;

    const cx = cand.x + cand.w / 2;
    const cy = cand.y + cand.h / 2;
    const dist = Math.hypot(cx - anchorX, cy - anchorY);
    let linePenalty = 0;
    for (const seg of activeSegments) {
      const d = pointToSegmentDist(cx, cy, seg);
      if (d < 18) linePenalty += (18 - d) * 4;
    }
    const score = dist + linePenalty + cand.priorityPenalty;
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

function getLeaderTargetOnRect(ax: number, ay: number, rect: LayoutRect): { x: number; y: number } {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  if (Math.abs(ax - cx) > Math.abs(ay - cy)) {
    return {
      x: ax < cx ? rect.x : rect.x + rect.w,
      y: Math.max(rect.y + 5, Math.min(rect.y + rect.h - 5, ay)),
    };
  }
  return {
    x: Math.max(rect.x + 10, Math.min(rect.x + rect.w - 10, ax)),
    y: ay < cy ? rect.y : rect.y + rect.h,
  };
}

/**
 * Deterministic 3-zone label placement & 2D bounding-box collision avoidance
 * with enlarged readable typography (13.5px orb / 11px keyword / 12.5px callout pills).
 */
export function computeTreeOfLifeLayout(
  cards: TreeOfLifeMappedCard[],
  courtMode: "node" | "side" = "node",
): TreeOfLifeLayout {
  const activePathsMap = new Map<number, TreeOfLifeMappedCard[]>();
  const nodeCardsMap = new Map<SephirahId, TreeOfLifeMappedCard[]>();
  const endpointSet = new Set<SephirahId>();

  for (const card of cards) {
    if (card.kind === "major" && card.path) {
      const list = activePathsMap.get(card.path.pathNumber) ?? [];
      list.push(card);
      activePathsMap.set(card.path.pathNumber, list);
      endpointSet.add(card.path.from);
      endpointSet.add(card.path.to);
    } else if (card.sephirahId) {
      const list = nodeCardsMap.get(card.sephirahId) ?? [];
      list.push(card);
      nodeCardsMap.set(card.sephirahId, list);
    }
  }

  const nodeCoordsById = Object.fromEntries(
    SEPHIROTH_LIST.map((seph) => [seph.id, projectNodeCoord(seph.id)]),
  ) as Record<SephirahId, { cx: number; cy: number }>;

  const activePaths = [...activePathsMap.entries()].map(([pNum, list]) => ({
    path: THOTH_PATHS.find((p) => p.pathNumber === pNum)!,
    cards: list,
  }));

  const activeSegments: Segment[] = activePaths.map(({ path }) => {
    const a = nodeCoordsById[path.from];
    const b = nodeCoordsById[path.to];
    return { x1: a.cx, y1: a.cy, x2: b.cx, y2: b.cy };
  });

  const occupied: LayoutRect[] = [];
  const allLabelRects: Array<{ id: string; zone: "A" | "B" | "C"; rect: LayoutRect }> = [];

  // 1) Zone A: 10 Enlarged Sephiroth Orbs + Fixed Short Keywords (11px)
  const nodes: TreeNodeLayout[] = SEPHIROTH_LIST.map((seph) => {
    const { cx, cy } = nodeCoordsById[seph.id];
    const cardsOnNode = nodeCardsMap.get(seph.id) ?? [];
    const hasCards = cardsOnNode.length > 0;
    const isEndpoint = endpointSet.has(seph.id);
    const r = hasCards ? 30 : isEndpoint ? 28 : 26;
    const shortKeyword = SEPHIRAH_KNOWLEDGE_BY_ID[seph.id].shortKeyword;
    const kwW = measurePillWidth(shortKeyword, 10.8) - 4;
    const kwH = 20;
    const kwRect: LayoutRect = {
      x: cx - kwW / 2,
      y: cy + r + 5,
      w: kwW,
      h: kwH,
    };

    occupied.push({ x: cx - r, y: cy - r, w: r * 2, h: r * 2 });
    occupied.push(kwRect);
    allLabelRects.push({ id: `kw-${seph.id}`, zone: "A", rect: kwRect });

    return {
      sephirahId: seph.id,
      cx,
      cy,
      r,
      hasCards,
      isEndpoint,
      cardsOnNode,
      shortKeyword,
      kwRect,
    };
  });

  const nodeById = new Map<SephirahId, TreeNodeLayout>(nodes.map((n) => [n.sephirahId, n]));

  // 2) Zone B: Court & Minor Card Callouts (12.5px pills + dashed leader lines)
  const cardCallouts: PlacedCardCallout[] = [];
  for (const [sephId, list] of nodeCardsMap.entries()) {
    const seph = SEPHIRAH_BY_ID[sephId];
    const node = nodeById.get(sephId)!;
    const sorted = [...list].sort((a, b) => (a.kind === "court" ? -1 : 1) - (b.kind === "court" ? -1 : 1));

    sorted.forEach((card, idx) => {
      const prefix = card.kind === "court" ? "♛ " : "";
      const text = `${prefix}${String(card.position).padStart(2, "0")} ${card.thothShortZh}`;
      const w = Math.max(106, measurePillWidth(text, 12.5));
      const h = 28;

      const prefSides: Array<1 | -1> =
        courtMode === "side" && card.kind === "court"
          ? [1, -1]
          : seph.pillar === "severity"
            ? [-1, 1]
            : seph.pillar === "mercy"
              ? [1, -1]
              : [1, -1];

      const candidates: CandidateRect[] = [];
      const yOffsets = [0, -36, 36, -72, 72, -108, 108];

      if (courtMode === "side" && card.kind === "court") {
        for (const yo of yOffsets) {
          candidates.push({
            x: SVG_BOUNDS.maxX - w - 2,
            y: node.cy - h / 2 + yo,
            w,
            h,
            priorityPenalty: Math.abs(yo) * 0.4,
          });
        }
      }

      for (const side of prefSides) {
        const dists = [node.r + 24, node.r + 44, node.r + 68];
        for (const d of dists) {
          for (const yo of yOffsets) {
            const x = side === 1 ? node.cx + d : node.cx - d - w;
            const y = node.cy - h / 2 + yo + (idx > 0 ? idx * 4 : 0);
            candidates.push({
              x,
              y,
              w,
              h,
              priorityPenalty: side === prefSides[0] ? 0 : 18,
            });
          }
        }
      }

      for (const side of prefSides) {
        for (const yo of [0, -36, 36, -72, 72, -108, 108]) {
          const x = side === 1 ? SVG_BOUNDS.maxX - w - 2 : SVG_BOUNDS.minX + 2;
          const y = node.cy - h / 2 + yo;
          candidates.push({ x, y, w, h, priorityPenalty: 60 });
        }
      }

      const chosen = pickBestCandidate(candidates, occupied, activeSegments, node.cx, node.cy) ?? {
        x: node.cx + node.r + 24,
        y: node.cy - h / 2 + idx * 36,
        w,
        h,
        priorityPenalty: 999,
      };

      const rect: LayoutRect = { x: chosen.x, y: chosen.y, w: chosen.w, h: chosen.h };
      occupied.push(rect);
      allLabelRects.push({ id: `card-${card.position}`, zone: "B", rect });

      const target = getLeaderTargetOnRect(node.cx, node.cy, rect);
      const ang = Math.atan2(target.y - node.cy, target.x - node.cx);
      const startX = node.cx + Math.cos(ang) * (node.r + 2);
      const startY = node.cy + Math.sin(ang) * (node.r + 2);

      cardCallouts.push({
        card,
        sephirahId: sephId,
        text,
        rect,
        startX,
        startY,
        endX: target.x,
        endY: target.y,
      });
    });
  }

  // 3) Zone C: Major Arcana Path Callouts (12.5px pills + short leader lines)
  const pathCallouts: PlacedPathCallout[] = [];
  for (const { path, cards: pCards } of activePaths) {
    const a = nodeCoordsById[path.from];
    const b = nodeCoordsById[path.to];
    const dx = b.cx - a.cx;
    const dy = b.cy - a.cy;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    const labelCore = pCards
      .map((c) => `${String(c.position).padStart(2, "0")} ${c.thothShortZh}`)
      .join(" / ");
    const text = `${labelCore} · P${path.pathNumber}`;
    const w = Math.max(110, measurePillWidth(text, 12.5));
    const h = 28;

    const candidates: CandidateRect[] = [];
    const tSteps = [0.5, 0.38, 0.62, 0.32, 0.68];
    const nOffsets = [26, -26, 44, -44, 64, -64, 86, -86, 110, -110];
    for (const t of tSteps) {
      const ax = a.cx + dx * t;
      const ay = a.cy + dy * t;
      for (const no of nOffsets) {
        const cx = ax + nx * no;
        const cy = ay + ny * no;
        candidates.push({
          x: cx - w / 2,
          y: cy - h / 2,
          w,
          h,
          anchorX: ax,
          anchorY: ay,
          priorityPenalty: Math.abs(t - 0.5) * 30 + Math.abs(no) * 0.4,
        });
      }
    }

    const midX = (a.cx + b.cx) / 2;
    const midY = (a.cy + b.cy) / 2;
    const preferRight = midX >= 280;
    for (const side of preferRight ? [1, -1] : [-1, 1]) {
      for (const yo of [0, -36, 36, -72, 72]) {
        const x = side === 1 ? SVG_BOUNDS.maxX - w - 2 : SVG_BOUNDS.minX + 2;
        const y = midY - h / 2 + yo;
        candidates.push({
          x,
          y,
          w,
          h,
          anchorX: midX,
          anchorY: midY,
          priorityPenalty: 95,
        });
      }
    }

    const chosen = pickBestCandidate(candidates, occupied, activeSegments, midX, midY) ?? {
      x: midX - w / 2,
      y: midY - h / 2 - 32,
      w,
      h,
      anchorX: midX,
      anchorY: midY,
      priorityPenalty: 999,
    };

    const rect: LayoutRect = { x: chosen.x, y: chosen.y, w: chosen.w, h: chosen.h };
    const anchorX = chosen.anchorX ?? midX;
    const anchorY = chosen.anchorY ?? midY;
    occupied.push(rect);
    allLabelRects.push({ id: `path-${path.pathNumber}`, zone: "C", rect });

    const target = getLeaderTargetOnRect(anchorX, anchorY, rect);
    const needsLeader = Math.hypot(target.x - anchorX, target.y - anchorY) > 6;

    pathCallouts.push({
      path,
      cards: pCards,
      text,
      rect,
      anchorX,
      anchorY,
      targetX: target.x,
      targetY: target.y,
      needsLeader,
    });
  }

  return {
    nodes,
    nodeCoordsById,
    activePaths,
    cardCallouts,
    pathCallouts,
    allLabelRects,
  };
}

/**
 * Verifies zero bounding-box overlaps across all placed labels (Zones A, B, C).
 */
export function countLayoutCollisions(
  layout: TreeOfLifeLayout,
  minGap = 0,
): { overlapCount: number; minGapFound: number } {
  let overlapCount = 0;
  let minGapFound = Infinity;
  const list = layout.allLabelRects;
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const a = list[i].rect;
      const b = list[j].rect;
      const gx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
      const gy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
      const sep = Math.max(gx, gy);
      if (sep < minGap) overlapCount += 1;
      if (sep < minGapFound) minGapFound = sep;
    }
  }
  return { overlapCount, minGapFound };
}
