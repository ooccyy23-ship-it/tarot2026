import { SEPHIRAH_KNOWLEDGE_BY_ID } from "../data/thothKabbalahKnowledge";
import {
  getCourtElementCombo,
  SEPHIRAH_BY_ID,
  THOTH_COURT_RANK_META,
  THOTH_MINOR_TITLES,
  THOTH_PATHS,
  THOTH_SUIT_META,
  type KabbalahLevel,
  type KabbalahPillar,
  type SephirahId,
  type ThothCardKind,
  type ThothCourtRank,
  type ThothPathSpec,
  type ThothSuitKey,
} from "../data/thothKabbalahMap";

export type TreeOfLifeMappedCard = {
  position: number;
  rawCardName: string;
  translatedFromWaite: boolean;
  kind: ThothCardKind;
  suit: ThothSuitKey;
  /** 正式托特中文牌名（例：XI 慾望、權杖 3 · 美德、圓盤公主） */
  thothNameZh: string;
  /** 圖上精簡短標（例：慾望、權杖3、圓盤公主） */
  thothShortZh: string;
  /** 正式托特英文牌名 */
  thothNameEn: string;
  /** 副標說明（例：路徑 28 · Tzaddi · 牡羊座 / 宮廷牌・土中之土 / 數字牌 3・火元素） */
  metaSubtitle: string;
  /** 樹上座標簡標（例：7 勝利 ↔ 9 基礎 / 3 理解） */
  coordinateLabel: string;
  sephirahId?: SephirahId;
  courtRank?: ThothCourtRank;
  courtElementCombo?: string;
  path?: ThothPathSpec;
};

export type TreeOfLifePathLayerSummary = {
  supernal: number;
  ethical: number;
  astral_material: number;
  cross: number;
};

export type TreeOfLifeCrossLayerPathItem = {
  card: TreeOfLifeMappedCard;
  fromLevel: KabbalahLevel;
  toLevel: KabbalahLevel;
};

export type TreeOfLifeAnalysis = {
  title: string;
  dateTimeLabel: string;
  groupId: string;
  detectedSourceSystem: "thoth" | "waite";
  cards: TreeOfLifeMappedCard[];
  /** A. 質點直接落牌三柱分布（僅數字牌＋宮廷牌，不計大牌端點） */
  pillarCounts: Record<KabbalahPillar, number>;
  pillarPositions: Record<KabbalahPillar, number[]>;
  /** A. 質點直接落牌高中下層分布（僅數字牌＋宮廷牌，不計大牌端點） */
  directNodeCount: number;
  directLevelCounts: Record<KabbalahLevel, number>;
  directLevelCards: Record<KabbalahLevel, TreeOfLifeMappedCard[]>;
  /** B. 大牌路徑層次分布（每張大牌計一次） */
  majorPathCount: number;
  pathLayerCounts: TreeOfLifePathLayerSummary;
  crossLayerPaths: TreeOfLifeCrossLayerPathItem[];
  /** C. 質點路徑端點涉及情形（不計入直接落牌數） */
  majorTouchedSephiroth: SephirahId[];
  endpointPathCounts: Array<{ sephirahId: SephirahId; count: number }>;
  hasConnectedMajorPaths: boolean;
  /** 舊欄位相容：同 directLevelCounts */
  levelCounts: Record<KabbalahLevel, number>;
  activeEndpointSephiroth: SephirahId[];
  /** M05：10 王國分列情況 A（直接落牌）與情況 B（大牌路徑端點） */
  malkuthDirectCards: TreeOfLifeMappedCard[];
  malkuthPathCards: TreeOfLifeMappedCard[];
  reachesMalkuth: boolean;
  insights: string[];
  unmatchedLines: string[];
};

const THOTH_SOURCE_HINT_PATTERN = /圓盤|王子|公主|慾望|欲望|調節|藝術|新紀元|宇宙|Disks|Princess|Prince|Adjustment|Lust|Aeon|Universe/i;

const SUIT_ALIAS_MAP: Array<{ pattern: string; suit: Exclude<ThothSuitKey, "major"> }> = [
  { pattern: "權杖", suit: "wands" },
  { pattern: "聖杯", suit: "cups" },
  { pattern: "寶劍", suit: "swords" },
  { pattern: "圓盤", suit: "pentacles" },
  { pattern: "星幣", suit: "pentacles" },
  { pattern: "錢幣", suit: "pentacles" },
  { pattern: "金幣", suit: "pentacles" },
];

const NUMBER_TOKEN_MAP: Record<string, SephirahId> = {
  "1": 1, "01": 1, "一": 1, "王牌": 1, "Ace": 1, "ACE": 1, "ace": 1,
  "2": 2, "02": 2, "二": 2,
  "3": 3, "03": 3, "三": 3,
  "4": 4, "04": 4, "四": 4,
  "5": 5, "05": 5, "五": 5,
  "6": 6, "06": 6, "六": 6,
  "7": 7, "07": 7, "七": 7,
  "8": 8, "08": 8, "八": 8,
  "9": 9, "09": 9, "九": 9,
  "10": 10, "十": 10,
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildMajorLookup(): Array<{ token: string; path: ThothPathSpec }> {
  const entries: Array<{ token: string; path: ThothPathSpec }> = [];
  for (const path of THOTH_PATHS) {
    const tokens = new Set<string>([path.thothZh, path.waiteZh, ...path.aliases]);
    for (const token of tokens) {
      if (token) entries.push({ token, path });
    }
  }
  return entries.sort((a, b) => b.token.length - a.token.length);
}

const MAJOR_LOOKUP = buildMajorLookup();

function buildCardRegexes(): { exact: RegExp; suffix: RegExp } {
  const suitGroup = SUIT_ALIAS_MAP.map((s) => s.pattern).join("|");
  const minorPattern = `(?:${suitGroup})\\s*(?:10|[1-9]|王牌|Ace|[一二三四五六七八九十]|國王|皇后|騎士|王子|公主|侍者|隨從)`;
  const majorTokens = MAJOR_LOOKUP.map((m) => escapeRegExp(m.token)).join("|");
  const core = `(${minorPattern}|${majorTokens})`;
  return {
    exact: new RegExp(`^${core}$`, "i"),
    suffix: new RegExp(`${core}$`, "i"),
  };
}

const CARD_REGEXES = buildCardRegexes();

function mapCardTokenToThoth(
  rawToken: string,
  position: number,
  sourceSystem: "thoth" | "waite",
): TreeOfLifeMappedCard | null {
  const cleaned = rawToken.trim().replace(/\s+/g, "");

  // 1) Minor / Court card check
  for (const { pattern, suit } of SUIT_ALIAS_MAP) {
    if (!cleaned.startsWith(pattern)) continue;
    const rest = cleaned.slice(pattern.length);
    const suitMeta = THOTH_SUIT_META[suit];
    const suitWasWaite = pattern !== suitMeta.thothZh;

    // Court ranks
    let courtRank: ThothCourtRank | null = null;
    let rankWasWaite = false;
    if (rest === "國王") {
      courtRank = "knight";
      rankWasWaite = true;
    } else if (rest === "皇后") {
      courtRank = "queen";
    } else if (rest === "王子") {
      courtRank = "prince";
    } else if (rest === "公主") {
      courtRank = "princess";
    } else if (rest === "侍者" || rest === "隨從") {
      courtRank = "princess";
      rankWasWaite = true;
    } else if (rest === "騎士") {
      if (sourceSystem === "thoth") {
        courtRank = "knight";
      } else {
        courtRank = "prince";
        rankWasWaite = true;
      }
    }

    if (courtRank) {
      const rankMeta = THOTH_COURT_RANK_META[courtRank];
      const seph = SEPHIRAH_BY_ID[rankMeta.sephirahId];
      const combo = getCourtElementCombo(courtRank, suit);
      const thothShortZh = `${suitMeta.thothZh}${rankMeta.thothZh}`;
      return {
        position,
        rawCardName: cleaned,
        translatedFromWaite: suitWasWaite || rankWasWaite,
        kind: "court",
        suit,
        thothNameZh: thothShortZh,
        thothShortZh,
        thothNameEn: `${rankMeta.thothEn} of ${suitMeta.thothEn}`,
        metaSubtitle: `宮廷牌・${combo}`,
        coordinateLabel: `${seph.id} ${seph.zhName}（${seph.hebrewEn}）`,
        sephirahId: seph.id,
        courtRank,
        courtElementCombo: combo,
      };
    }

    // Numbered minor 1..10
    const num = NUMBER_TOKEN_MAP[rest];
    if (num) {
      const seph = SEPHIRAH_BY_ID[num];
      const minorTitle = THOTH_MINOR_TITLES[suit][num];
      const thothShortZh = `${suitMeta.thothZh}${num}`;
      return {
        position,
        rawCardName: cleaned,
        translatedFromWaite: suitWasWaite,
        kind: "minor",
        suit,
        thothNameZh: `${suitMeta.thothZh} ${num} · ${minorTitle.thothKeywordZh}`,
        thothShortZh,
        thothNameEn: `${num === 1 ? "Ace" : num} of ${suitMeta.thothEn}`,
        metaSubtitle: `數字牌 ${num}・${suitMeta.elementZh}`,
        coordinateLabel: `${seph.id} ${seph.zhName}（${seph.hebrewEn}）`,
        sephirahId: seph.id,
      };
    }
  }

  // 2) Major Arcana check
  for (const { token, path } of MAJOR_LOOKUP) {
    if (cleaned === token) {
      const fromSeph = SEPHIRAH_BY_ID[path.from];
      const toSeph = SEPHIRAH_BY_ID[path.to];
      return {
        position,
        rawCardName: cleaned,
        translatedFromWaite: cleaned !== path.thothZh,
        kind: "major",
        suit: "major",
        thothNameZh: `${path.roman} ${path.thothZh}`,
        thothShortZh: path.thothZh,
        thothNameEn: path.thothEn,
        metaSubtitle: `路徑 ${path.pathNumber} · ${path.hebrewLetter} · ${path.astrology}`,
        coordinateLabel: `${fromSeph.id} ${fromSeph.zhName} ↔ ${toSeph.id} ${toSeph.zhName}`,
        path,
      };
    }
  }

  return null;
}

function extractCardFromLine(line: string): string | null {
  const cleaned = line
    .replace(/[（(]\s*(?:正位|逆位)\s*[）)]/g, "")
    .replace(/(?:正位|逆位)\s*$/g, "")
    .trim();
  if (!cleaned) return null;

  // Prefer the segment after `→` (supports `→ 力量（逆位）` and `01. 題目？ → 權杖3`)
  const arrowParts = cleaned.split(/[→➔➜]/);
  if (arrowParts.length > 1) {
    const tail = arrowParts[arrowParts.length - 1].trim();
    const match = CARD_REGEXES.suffix.exec(tail);
    if (match) return match[1];
    return null;
  }

  // Question lines ending with `?` / `？` never carry a card at the end
  if (/[？?]$/.test(cleaned)) return null;

  const pipeParts = cleaned.split(/[｜|]/);
  if (pipeParts.length > 1) {
    const tail = pipeParts[pipeParts.length - 1].trim();
    const match = CARD_REGEXES.suffix.exec(tail);
    if (match) return match[1];
  }

  // Standalone or numbered card line (e.g. `01. 聖杯皇后` or `權杖3`)
  const strippedPrefix = cleaned
    .replace(/^(?:第\s*[1-5一二三四五]\s*[題牌]|0?[1-9]\s*[.、．)]|[①②③④⑤])\s*/, "")
    .trim();
  const exactMatch = CARD_REGEXES.exact.exec(strippedPrefix);
  if (exactMatch) return exactMatch[1];

  return null;
}

export function parseTreeOfLifeInput(rawText: string): TreeOfLifeAnalysis {
  const normalized = rawText.trim().replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n").map((line) => line.trim()).filter(Boolean);
  const detectedSourceSystem: "thoth" | "waite" = THOTH_SOURCE_HINT_PATTERN.test(normalized)
    ? "thoth"
    : "waite";

  let title = "未命名題組觀測";
  let dateTimeLabel = "";
  let groupId = "";
  const cards: TreeOfLifeMappedCard[] = [];
  const unmatchedLines: string[] = [];

  const stripInlineMetaFromTitle = (raw: string): string =>
    raw.replace(/\s*[｜|]?\s*(?:日期時間|編號)\s*[:：].*$/, "").trim();

  for (const line of lines) {
    const idMatch = line.match(/\b((?:GRP|OBS|ARC)-\d{8}-\d{4}[A-Za-z0-9_-]*)\b/);
    if (idMatch && !groupId) {
      groupId = idMatch[1];
    }
    const inlineDateMatch = line.match(/日期時間\s*[:：]\s*(\d{4}[/-]\d{1,2}[/-]\d{1,2}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?)/);
    if (inlineDateMatch && !dateTimeLabel) {
      dateTimeLabel = inlineDateMatch[1].trim();
    }
    if (line.startsWith("【題組】")) {
      title = stripInlineMetaFromTitle(line.replace(/^【題組】\s*/, "")) || title;
      continue;
    }
    if (line.startsWith("【無題觀測】")) {
      title = stripInlineMetaFromTitle(line.replace(/^【無題觀測】\s*/, "")) || title;
      continue;
    }
    if (/^日期時間\s*[:：]/.test(line)) {
      dateTimeLabel = line.replace(/^日期時間\s*[:：]\s*/, "").split(/[｜|]/)[0].trim();
      continue;
    }
    if (/^(?:研究面向|編號|備註)\s*[:：]/.test(line)) {
      continue;
    }
    if (/^\d{4}[/-]\d{1,2}[/-]\d{1,2}\s+\d{1,2}:\d{2}$/.test(line)) {
      if (!dateTimeLabel) dateTimeLabel = line;
      continue;
    }

    const token = extractCardFromLine(line);
    if (token) {
      const mapped = mapCardTokenToThoth(token, cards.length + 1, detectedSourceSystem);
      if (mapped) {
        cards.push(mapped);
        continue;
      }
    }

    if (
      title === "未命名題組觀測"
      && !/^(?:0?[1-9]\s*[.、．]|[①②③④⑤]|→|第\s*[1-5一二三四五]\s*[題牌])/.test(line)
      && line.length >= 4
    ) {
      title = stripInlineMetaFromTitle(
        line.replace(/^[【[]?(?:題組|觀測主題)[】\]]?\s*[:：｜|]?\s*/, ""),
      ) || title;
    } else if (/^→/.test(line)) {
      unmatchedLines.push(line);
    }
  }

  const pillarCounts: Record<KabbalahPillar, number> = { severity: 0, middle: 0, mercy: 0 };
  const pillarPositions: Record<KabbalahPillar, number[]> = { severity: [], middle: [], mercy: [] };
  const directLevelCounts: Record<KabbalahLevel, number> = { supernal: 0, ethical: 0, astral_material: 0 };
  const directLevelCards: Record<KabbalahLevel, TreeOfLifeMappedCard[]> = {
    supernal: [],
    ethical: [],
    astral_material: [],
  };
  const pathLayerCounts: TreeOfLifePathLayerSummary = {
    supernal: 0,
    ethical: 0,
    astral_material: 0,
    cross: 0,
  };
  const crossLayerPaths: TreeOfLifeCrossLayerPathItem[] = [];
  const endpointCountMap = new Map<SephirahId, number>();
  const sephirahCardMap = new Map<SephirahId, TreeOfLifeMappedCard[]>();
  const malkuthDirectCards: TreeOfLifeMappedCard[] = [];
  const malkuthPathCards: TreeOfLifeMappedCard[] = [];
  let directNodeCount = 0;
  let majorPathCount = 0;

  for (const card of cards) {
    if (card.sephirahId) {
      directNodeCount += 1;
      const seph = SEPHIRAH_BY_ID[card.sephirahId];
      pillarCounts[seph.pillar] += 1;
      pillarPositions[seph.pillar].push(card.position);
      directLevelCounts[seph.level] += 1;
      directLevelCards[seph.level].push(card);
      const list = sephirahCardMap.get(card.sephirahId) ?? [];
      list.push(card);
      sephirahCardMap.set(card.sephirahId, list);
      if (card.sephirahId === 10) {
        malkuthDirectCards.push(card);
      }
    } else if (card.path) {
      majorPathCount += 1;
      const fromSeph = SEPHIRAH_BY_ID[card.path.from];
      const toSeph = SEPHIRAH_BY_ID[card.path.to];
      endpointCountMap.set(card.path.from, (endpointCountMap.get(card.path.from) ?? 0) + 1);
      endpointCountMap.set(card.path.to, (endpointCountMap.get(card.path.to) ?? 0) + 1);
      if (fromSeph.level === toSeph.level) {
        pathLayerCounts[fromSeph.level] += 1;
      } else {
        pathLayerCounts.cross += 1;
        crossLayerPaths.push({
          card,
          fromLevel: fromSeph.level,
          toLevel: toSeph.level,
        });
      }
      if (card.path.from === 10 || card.path.to === 10) {
        malkuthPathCards.push(card);
      }
    }
  }

  const endpointPathCounts = [...endpointCountMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([sephirahId, count]) => ({ sephirahId, count }));
  const majorTouchedSephiroth = endpointPathCounts.map((item) => item.sephirahId);
  const hasConnectedMajorPaths = endpointPathCounts.some((item) => item.count >= 2);

  const reachesMalkuth = malkuthDirectCards.length > 0 || malkuthPathCards.length > 0;

  // M05: Neutral, non-causal structural summaries
  const insights: string[] = [];
  if (cards.length > 0) {
    if (reachesMalkuth) {
      insights.push(
        "本牌組涉及 10 王國（Malkuth），象徵焦點包含物質世界、現實生活與具體實踐（不代表實際行動或事件已發生）。",
      );
    } else {
      insights.push(
        "本牌組未直接落牌亦未透過大牌路徑涉及 10 王國（Malkuth），象徵焦點分布於理念、核心整合或過渡層次。",
      );
    }

    const repeated = [...sephirahCardMap.entries()].filter(([, list]) => list.length >= 2);
    for (const [sephId, list] of repeated) {
      const seph = SEPHIRAH_BY_ID[sephId];
      const kw = SEPHIRAH_KNOWLEDGE_BY_ID[sephId].shortKeyword;
      const labels = list.map((c) => `${String(c.position).padStart(2, "0")} ${c.thothShortZh}`).join("、");
      insights.push(
        `多張直接落牌同位於「${seph.id} ${seph.zhName}（${seph.hebrewEn}）」：${labels}，象徵主題聚焦於「${kw}」。`,
      );
    }

    const majors = cards.filter((c) => c.kind === "major" && c.path);
    if (majors.length > 0) {
      const pathSummary = majors
        .map((c) => `${String(c.position).padStart(2, "0")} ${c.thothShortZh} P${c.path!.pathNumber}（${c.path!.from}↔${c.path!.to}）`)
        .join("、");
      insights.push(
        `大牌路徑共 ${majors.length} 條：${pathSummary}，代表相關質點間的象徵性關聯，不代表固定轉換方向或因果順序。`,
      );
    }
  }

  return {
    title,
    dateTimeLabel,
    groupId,
    detectedSourceSystem,
    cards,
    pillarCounts,
    pillarPositions,
    directNodeCount,
    directLevelCounts,
    directLevelCards,
    majorPathCount,
    pathLayerCounts,
    crossLayerPaths,
    majorTouchedSephiroth,
    endpointPathCounts,
    hasConnectedMajorPaths,
    levelCounts: directLevelCounts,
    activeEndpointSephiroth: majorTouchedSephiroth,
    malkuthDirectCards,
    malkuthPathCards,
    reachesMalkuth,
    insights,
    unmatchedLines,
  };
}
