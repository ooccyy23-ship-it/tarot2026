export type SephirahId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export type KabbalahPillar = "severity" | "middle" | "mercy";
export type KabbalahLevel = "supernal" | "ethical" | "astral_material";
export type ThothSuitKey = "major" | "wands" | "cups" | "swords" | "pentacles";
export type ThothCardKind = "major" | "minor" | "court";

export type SephirahSpec = {
  id: SephirahId;
  zhName: string;
  hebrewEn: string;
  pillar: KabbalahPillar;
  level: KabbalahLevel;
  meaning: string;
  cx: number;
  cy: number;
};

export type ThothPathSpec = {
  pathNumber: number;
  from: SephirahId;
  to: SephirahId;
  hebrewLetter: string;
  astrology: string;
  roman: string;
  thothZh: string;
  thothEn: string;
  waiteZh: string;
  aliases: string[];
};

export type ThothMinorTitle = {
  thothKeywordZh: string;
  thothKeywordEn: string;
};

export const SEPHIROTH_LIST: ReadonlyArray<SephirahSpec> = [
  { id: 1, zhName: "王冠", hebrewEn: "Kether", pillar: "middle", level: "supernal", meaning: "純粹源頭、初始動念", cx: 280, cy: 68 },
  { id: 2, zhName: "智慧", hebrewEn: "Chokmah", pillar: "mercy", level: "supernal", meaning: "原初動能、向外創發", cx: 434, cy: 138 },
  { id: 3, zhName: "理解", hebrewEn: "Binah", pillar: "severity", level: "supernal", meaning: "成形界線、承載與結構", cx: 126, cy: 138 },
  { id: 4, zhName: "慈悲", hebrewEn: "Chesed", pillar: "mercy", level: "ethical", meaning: "擴展、滋養、穩定建立", cx: 434, cy: 262 },
  { id: 5, zhName: "嚴厲", hebrewEn: "Geburah", pillar: "severity", level: "ethical", meaning: "修剪、壓力、紀律與張力", cx: 126, cy: 262 },
  { id: 6, zhName: "美麗", hebrewEn: "Tiphareth", pillar: "middle", level: "ethical", meaning: "核心覺察、整合與平衡", cx: 280, cy: 328 },
  { id: 7, zhName: "勝利", hebrewEn: "Netzach", pillar: "mercy", level: "astral_material", meaning: "情感驅力、渴望與關係互動", cx: 434, cy: 432 },
  { id: 8, zhName: "光輝", hebrewEn: "Hod", pillar: "severity", level: "astral_material", meaning: "理性分析、語言與規則", cx: 126, cy: 432 },
  { id: 9, zhName: "基礎", hebrewEn: "Yesod", pillar: "middle", level: "astral_material", meaning: "潛意識匯流、直覺與過渡", cx: 280, cy: 498 },
  { id: 10, zhName: "王國", hebrewEn: "Malkuth", pillar: "middle", level: "astral_material", meaning: "現實世界、具體落地結果", cx: 280, cy: 602 },
];

export const SEPHIRAH_BY_ID: Record<SephirahId, SephirahSpec> = Object.fromEntries(
  SEPHIROTH_LIST.map((item) => [item.id, item]),
) as Record<SephirahId, SephirahSpec>;

/**
 * 托特塔羅（Aleister Crowley / Book of Thoth）標準 22 條路徑對應：
 * - Path 15 (Heh): XVII 星星（The Star）
 * - Path 19 (Teth): XI 慾望（Lust，對應偉特「力量」）
 * - Path 22 (Lamed): VIII 調節（Adjustment，對應偉特「正義」）
 * - Path 28 (Tzaddi): IV 皇帝（The Emperor）
 */
export const THOTH_PATHS: ReadonlyArray<ThothPathSpec> = [
  { pathNumber: 11, from: 1, to: 2, hebrewLetter: "Aleph", astrology: "風", roman: "0", thothZh: "愚者", thothEn: "The Fool", waiteZh: "愚者", aliases: ["愚人"] },
  { pathNumber: 12, from: 1, to: 3, hebrewLetter: "Beth", astrology: "水星", roman: "I", thothZh: "魔術師", thothEn: "The Magus", waiteZh: "魔術師", aliases: ["法師", "魔法師"] },
  { pathNumber: 13, from: 1, to: 6, hebrewLetter: "Gimel", astrology: "月亮", roman: "II", thothZh: "女祭司", thothEn: "The Priestess", waiteZh: "女教皇", aliases: ["女教皇", "高階女祭司"] },
  { pathNumber: 14, from: 2, to: 3, hebrewLetter: "Daleth", astrology: "金星", roman: "III", thothZh: "皇后", thothEn: "The Empress", waiteZh: "皇后", aliases: ["女皇"] },
  { pathNumber: 15, from: 2, to: 6, hebrewLetter: "Heh", astrology: "水瓶座", roman: "XVII", thothZh: "星星", thothEn: "The Star", waiteZh: "星星", aliases: ["星辰"] },
  { pathNumber: 16, from: 2, to: 4, hebrewLetter: "Vau", astrology: "金牛座", roman: "V", thothZh: "教皇", thothEn: "The Hierophant", waiteZh: "教皇", aliases: ["教宗"] },
  { pathNumber: 17, from: 3, to: 6, hebrewLetter: "Zain", astrology: "雙子座", roman: "VI", thothZh: "戀人", thothEn: "The Lovers", waiteZh: "戀人", aliases: ["愛人"] },
  { pathNumber: 18, from: 3, to: 5, hebrewLetter: "Cheth", astrology: "巨蟹座", roman: "VII", thothZh: "戰車", thothEn: "The Chariot", waiteZh: "戰車", aliases: [] },
  { pathNumber: 19, from: 4, to: 5, hebrewLetter: "Teth", astrology: "獅子座", roman: "XI", thothZh: "慾望", thothEn: "Lust", waiteZh: "力量", aliases: ["力量", "欲望"] },
  { pathNumber: 20, from: 4, to: 6, hebrewLetter: "Yod", astrology: "處女座", roman: "IX", thothZh: "隱者", thothEn: "The Hermit", waiteZh: "隱者", aliases: ["隱士"] },
  { pathNumber: 21, from: 4, to: 7, hebrewLetter: "Kaph", astrology: "木星", roman: "X", thothZh: "命運", thothEn: "Fortune", waiteZh: "命運之輪", aliases: ["命運之輪", "幸運之輪"] },
  { pathNumber: 22, from: 5, to: 6, hebrewLetter: "Lamed", astrology: "天秤座", roman: "VIII", thothZh: "調節", thothEn: "Adjustment", waiteZh: "正義", aliases: ["正義", "調整"] },
  { pathNumber: 23, from: 5, to: 8, hebrewLetter: "Mem", astrology: "水", roman: "XII", thothZh: "吊人", thothEn: "The Hanged Man", waiteZh: "吊人", aliases: ["倒吊人"] },
  { pathNumber: 24, from: 6, to: 7, hebrewLetter: "Nun", astrology: "天蠍座", roman: "XIII", thothZh: "死神", thothEn: "Death", waiteZh: "死神", aliases: ["死亡"] },
  { pathNumber: 25, from: 6, to: 9, hebrewLetter: "Samekh", astrology: "射手座", roman: "XIV", thothZh: "藝術", thothEn: "Art", waiteZh: "節制", aliases: ["節制"] },
  { pathNumber: 26, from: 6, to: 8, hebrewLetter: "Ayin", astrology: "摩羯座", roman: "XV", thothZh: "惡魔", thothEn: "The Devil", waiteZh: "惡魔", aliases: ["魔鬼"] },
  { pathNumber: 27, from: 7, to: 8, hebrewLetter: "Peh", astrology: "火星", roman: "XVI", thothZh: "塔", thothEn: "The Tower", waiteZh: "高塔", aliases: ["高塔"] },
  { pathNumber: 28, from: 7, to: 9, hebrewLetter: "Tzaddi", astrology: "牡羊座", roman: "IV", thothZh: "皇帝", thothEn: "The Emperor", waiteZh: "皇帝", aliases: ["國王"] },
  { pathNumber: 29, from: 7, to: 10, hebrewLetter: "Qoph", astrology: "雙魚座", roman: "XVIII", thothZh: "月亮", thothEn: "The Moon", waiteZh: "月亮", aliases: [] },
  { pathNumber: 30, from: 8, to: 9, hebrewLetter: "Resh", astrology: "太陽", roman: "XIX", thothZh: "太陽", thothEn: "The Sun", waiteZh: "太陽", aliases: [] },
  { pathNumber: 31, from: 8, to: 10, hebrewLetter: "Shin", astrology: "火／靈", roman: "XX", thothZh: "新紀元", thothEn: "The Aeon", waiteZh: "審判", aliases: ["審判", "永恆", "時代"] },
  { pathNumber: 32, from: 9, to: 10, hebrewLetter: "Tau", astrology: "土星／土", roman: "XXI", thothZh: "宇宙", thothEn: "The Universe", waiteZh: "世界", aliases: ["世界"] },
];

export const THOTH_SUIT_META: Record<
  Exclude<ThothSuitKey, "major">,
  {
    thothZh: string;
    thothEn: string;
    elementZh: string;
    worldZh: string;
    color: string;
  }
> = {
  wands: { thothZh: "權杖", thothEn: "Wands", elementZh: "火元素", worldZh: "原初火界 Atziluth", color: "#ff7a59" },
  cups: { thothZh: "聖杯", thothEn: "Cups", elementZh: "水元素", worldZh: "創造水界 Briah", color: "#60a5fa" },
  swords: { thothZh: "寶劍", thothEn: "Swords", elementZh: "風元素", worldZh: "形成風界 Yetzirah", color: "#cbd5e1" },
  pentacles: { thothZh: "圓盤", thothEn: "Disks", elementZh: "土元素", worldZh: "物質土界 Assiah", color: "#4ade80" },
};

export const THOTH_MINOR_TITLES: Record<Exclude<ThothSuitKey, "major">, Record<SephirahId, ThothMinorTitle>> = {
  wands: {
    1: { thothKeywordZh: "火之根源", thothKeywordEn: "Root of Fire" },
    2: { thothKeywordZh: "支配", thothKeywordEn: "Dominion" },
    3: { thothKeywordZh: "美德", thothKeywordEn: "Virtue" },
    4: { thothKeywordZh: "完成", thothKeywordEn: "Completion" },
    5: { thothKeywordZh: "衝突", thothKeywordEn: "Strife" },
    6: { thothKeywordZh: "勝利", thothKeywordEn: "Victory" },
    7: { thothKeywordZh: "勇氣", thothKeywordEn: "Valour" },
    8: { thothKeywordZh: "迅速", thothKeywordEn: "Swiftness" },
    9: { thothKeywordZh: "力量", thothKeywordEn: "Strength" },
    10: { thothKeywordZh: "壓迫", thothKeywordEn: "Oppression" },
  },
  cups: {
    1: { thothKeywordZh: "水之根源", thothKeywordEn: "Root of Water" },
    2: { thothKeywordZh: "愛", thothKeywordEn: "Love" },
    3: { thothKeywordZh: "豐盛", thothKeywordEn: "Abundance" },
    4: { thothKeywordZh: "奢華", thothKeywordEn: "Luxury" },
    5: { thothKeywordZh: "失望", thothKeywordEn: "Disappointment" },
    6: { thothKeywordZh: "歡愉", thothKeywordEn: "Pleasure" },
    7: { thothKeywordZh: "放縱", thothKeywordEn: "Debauch" },
    8: { thothKeywordZh: "懈怠", thothKeywordEn: "Indolence" },
    9: { thothKeywordZh: "幸福", thothKeywordEn: "Happiness" },
    10: { thothKeywordZh: "飽足", thothKeywordEn: "Satiety" },
  },
  swords: {
    1: { thothKeywordZh: "風之根源", thothKeywordEn: "Root of Air" },
    2: { thothKeywordZh: "和平", thothKeywordEn: "Peace" },
    3: { thothKeywordZh: "悲傷", thothKeywordEn: "Sorrow" },
    4: { thothKeywordZh: "休戰", thothKeywordEn: "Truce" },
    5: { thothKeywordZh: "失敗", thothKeywordEn: "Defeat" },
    6: { thothKeywordZh: "科學", thothKeywordEn: "Science" },
    7: { thothKeywordZh: "徒勞", thothKeywordEn: "Futility" },
    8: { thothKeywordZh: "干涉", thothKeywordEn: "Interference" },
    9: { thothKeywordZh: "殘酷", thothKeywordEn: "Cruelty" },
    10: { thothKeywordZh: "毀滅", thothKeywordEn: "Ruin" },
  },
  pentacles: {
    1: { thothKeywordZh: "土之根源", thothKeywordEn: "Root of Earth" },
    2: { thothKeywordZh: "變化", thothKeywordEn: "Change" },
    3: { thothKeywordZh: "工作", thothKeywordEn: "Works" },
    4: { thothKeywordZh: "權力", thothKeywordEn: "Power" },
    5: { thothKeywordZh: "憂慮", thothKeywordEn: "Worry" },
    6: { thothKeywordZh: "成功", thothKeywordEn: "Success" },
    7: { thothKeywordZh: "失敗", thothKeywordEn: "Failure" },
    8: { thothKeywordZh: "謹慎", thothKeywordEn: "Prudence" },
    9: { thothKeywordZh: "收穫", thothKeywordEn: "Gain" },
    10: { thothKeywordZh: "財富", thothKeywordEn: "Wealth" },
  },
};

export type ThothCourtRank = "knight" | "queen" | "prince" | "princess";

export const THOTH_COURT_RANK_META: Record<
  ThothCourtRank,
  {
    thothZh: string;
    thothEn: string;
    subElementZh: string;
    sephirahId: SephirahId;
  }
> = {
  knight: { thothZh: "騎士", thothEn: "Knight", subElementZh: "火之面向", sephirahId: 2 },
  queen: { thothZh: "皇后", thothEn: "Queen", subElementZh: "水之面向", sephirahId: 3 },
  prince: { thothZh: "王子", thothEn: "Prince", subElementZh: "風之面向", sephirahId: 6 },
  princess: { thothZh: "公主", thothEn: "Princess", subElementZh: "土之面向", sephirahId: 10 },
};

const COURT_COMBO_LABEL: Record<ThothCourtRank, Record<Exclude<ThothSuitKey, "major">, string>> = {
  knight: { wands: "火中之火", cups: "水中之火", swords: "風中之火", pentacles: "土中之火" },
  queen: { wands: "火中之水", cups: "水中之水", swords: "風中之水", pentacles: "土中之水" },
  prince: { wands: "火中之風", cups: "水中之風", swords: "風中之風", pentacles: "土中之風" },
  princess: { wands: "火中之土", cups: "水中之土", swords: "風中之土", pentacles: "土中之土" },
};

export function getCourtElementCombo(
  rank: ThothCourtRank,
  suit: Exclude<ThothSuitKey, "major">,
): string {
  return COURT_COMBO_LABEL[rank][suit];
}
