import type { TarotArcanaType, TarotSuit } from "../features/records/types/tarotRecord";

export type TarotCardCatalogEntry = {
  order: number;
  name: string;
  arcanaType: TarotArcanaType;
  suit: TarotSuit;
  rank: string;
};

const majorNames = [
  "愚者", "魔術師", "女祭司", "皇后", "皇帝", "教皇", "戀人", "戰車", "力量", "隱者", "命運之輪",
  "正義", "吊人", "死神", "節制", "惡魔", "高塔", "星星", "月亮", "太陽", "審判", "世界",
] as const;

const minorSuits = [
  { label: "權杖", suit: "wands" },
  { label: "聖杯", suit: "cups" },
  { label: "寶劍", suit: "swords" },
  { label: "星幣", suit: "pentacles" },
] as const;

const minorRanks = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "侍者", "騎士", "皇后", "國王"] as const;

export const tarotCardCatalog: TarotCardCatalogEntry[] = [
  ...majorNames.map((name, index) => ({
    order: index,
    name,
    arcanaType: "major" as const,
    suit: "major" as const,
    rank: name,
  })),
  ...minorSuits.flatMap((suitEntry, suitIndex) => minorRanks.map((rank, rankIndex) => ({
    order: 22 + suitIndex * minorRanks.length + rankIndex,
    name: `${suitEntry.label}${rank}`,
    arcanaType: "minor" as const,
    suit: suitEntry.suit,
    rank,
  }))),
];

export const tarotCardNames = tarotCardCatalog.map((card) => card.name);

const chineseNumerals: Record<string, string> = {
  一: "1", 二: "2", 三: "3", 四: "4", 五: "5", 六: "6", 七: "7", 八: "8", 九: "9", 十: "10",
};

function normalizeCharacters(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(/錢幣|金幣/g, "星幣")
    .replace(/^法王$/, "教皇")
    .replace(/^女教皇$/, "女祭司")
    .replace(/^審判者$/, "審判")
    .replace(/^隱士$/, "隱者");
}

export function normalizeTarotCardName(input: string): string | null {
  let normalized = normalizeCharacters(input);
  normalized = normalized.replace(/^(聖杯|寶劍|權杖|星幣)(?:王牌|ACE|A)$/i, (_, suit: string) => `${suit}1`);
  normalized = normalized.replace(/^(聖杯|寶劍|權杖|星幣)(一|二|三|四|五|六|七|八|九|十)$/, (_, suit: string, numeral: string) => (
    `${suit}${chineseNumerals[numeral]}`
  ));
  return tarotCardNames.includes(normalized) ? normalized : null;
}

export function getTarotCardMetadata(input: string): TarotCardCatalogEntry | null {
  const normalized = normalizeTarotCardName(input);
  if (!normalized) return null;
  return tarotCardCatalog.find((card) => card.name === normalized) ?? null;
}

export type TarotCardEnglishDisplay = {
  topLabel: string;
  englishName: string;
  elementSub: string;
};

const MAJOR_ENGLISH_NAMES = [
  "The Fool",
  "The Magician",
  "The High Priestess",
  "The Empress",
  "The Emperor",
  "The Hierophant",
  "The Lovers",
  "The Chariot",
  "Strength",
  "The Hermit",
  "Wheel of Fortune",
  "Justice",
  "The Hanged Man",
  "Death",
  "Temperance",
  "The Devil",
  "The Tower",
  "The Star",
  "The Moon",
  "The Sun",
  "Judgement",
  "The World",
] as const;

const MAJOR_ROMAN = [
  "0", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X",
  "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX", "XXI",
] as const;

const MINOR_RANK_ENGLISH: Record<string, { word: string; short: string }> = {
  "1": { word: "Ace", short: "ACE" },
  "2": { word: "Two", short: "II" },
  "3": { word: "Three", short: "III" },
  "4": { word: "Four", short: "IV" },
  "5": { word: "Five", short: "V" },
  "6": { word: "Six", short: "VI" },
  "7": { word: "Seven", short: "VII" },
  "8": { word: "Eight", short: "VIII" },
  "9": { word: "Nine", short: "IX" },
  "10": { word: "Ten", short: "X" },
  "侍者": { word: "Page", short: "PAGE" },
  "騎士": { word: "Knight", short: "KNIGHT" },
  "皇后": { word: "Queen", short: "QUEEN" },
  "國王": { word: "King", short: "KING" },
};

const MINOR_SUIT_ENGLISH: Record<Exclude<TarotSuit, "major">, { name: string; upper: string; element: string }> = {
  wands: { name: "Wands", upper: "WANDS", element: "FIRE · MINOR" },
  cups: { name: "Cups", upper: "CUPS", element: "WATER · MINOR" },
  swords: { name: "Swords", upper: "SWORDS", element: "AIR · MINOR" },
  pentacles: { name: "Pentacles", upper: "PENTACLES", element: "EARTH · MINOR" },
};

export function getTarotCardEnglishDisplay(cardName: string): TarotCardEnglishDisplay {
  const meta = getTarotCardMetadata(cardName);
  if (!meta) {
    return {
      topLabel: "TAROT",
      englishName: cardName,
      elementSub: "ARCANA",
    };
  }
  if (meta.suit === "major") {
    const roman = MAJOR_ROMAN[meta.order] ?? String(meta.order);
    return {
      topLabel: `${roman} · MAJOR`,
      englishName: MAJOR_ENGLISH_NAMES[meta.order] ?? meta.name,
      elementSub: "MAJOR ARCANA",
    };
  }
  const rankInfo = MINOR_RANK_ENGLISH[meta.rank] ?? { word: meta.rank, short: meta.rank };
  const suitInfo = MINOR_SUIT_ENGLISH[meta.suit];
  return {
    topLabel: `${rankInfo.short} · ${suitInfo.upper}`,
    englishName: `${rankInfo.word} of ${suitInfo.name}`,
    elementSub: suitInfo.element,
  };
}

export const tarotCardInputAliases = (() => {
  const aliases = new Set<string>(tarotCardNames);
  const numeralEntries = Object.entries(chineseNumerals);
  for (const { label } of minorSuits) {
    aliases.add(`${label}王牌`);
    aliases.add(`${label}Ace`);
    aliases.add(`${label}A`);
    aliases.add(`${label}Ａ`);
    for (const [numeral, value] of numeralEntries) {
      aliases.add(`${label}${numeral}`);
      aliases.add(`${label}${value.replace(/[0-9]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) + 65248))}`);
      if (label === "星幣") {
        aliases.add(`錢幣${numeral}`);
        aliases.add(`金幣${numeral}`);
        aliases.add(`錢幣${value}`);
        aliases.add(`金幣${value}`);
      }
    }
    for (const rank of ["侍者", "騎士", "皇后", "國王"]) {
      if (label === "星幣") {
        aliases.add(`錢幣${rank}`);
        aliases.add(`金幣${rank}`);
      }
    }
  }
  aliases.add("法王");
  aliases.add("女教皇");
  aliases.add("審判者");
  aliases.add("隱士");
  return [...aliases].sort((a, b) => b.length - a.length);
})();
