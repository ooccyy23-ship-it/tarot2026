import { N_MODEL_CONSTRUCT_BY_NAME } from "../../trends/data/nModelConstructDictionary";
import { callGeminiGenerateContent, DEFAULT_GEMINI_MODEL } from "../../timeAnalysis/logic/geminiTimeAnalysis";
import type { ParsedTarotRecord } from "../types/tarotRecord";

const COOCCURRENCE_PAIR_CACHE_STORAGE_KEY = "tarot2026:cooccurrence-pair-gemini-cache:v1";
const MAX_CACHED_PAIRS = 80;

export type PairOrientationStats = {
  cooccurrenceGroupCount: number;
  firstUpright: number;
  firstReversed: number;
  secondUpright: number;
  secondReversed: number;
};

export type CooccurrencePairGeminiInput = {
  firstCardName: string;
  secondCardName: string;
  cooccurrenceCount: number;
  clusterCards: string[];
  orientationStats: PairOrientationStats;
};

export type CachedPairInterpretation = {
  text: string;
  savedAt: string;
};

export function getNModelPrimaryConstruct(cardName: string): string {
  return N_MODEL_CONSTRUCT_BY_NAME[cardName]?.primaryConstruct ?? "";
}

export function summarizePairOrientationStats(
  records: ParsedTarotRecord[],
  firstCardName: string,
  secondCardName: string,
): PairOrientationStats {
  const byGroup = new Map<string, ParsedTarotRecord[]>();
  for (const record of records) {
    const list = byGroup.get(record.groupId) ?? [];
    list.push(record);
    byGroup.set(record.groupId, list);
  }

  let cooccurrenceGroupCount = 0;
  let firstUpright = 0;
  let firstReversed = 0;
  let secondUpright = 0;
  let secondReversed = 0;

  for (const groupRecords of byGroup.values()) {
    const firstMatches = groupRecords.filter((item) => item.normalizedCardName === firstCardName || item.cardName === firstCardName);
    const secondMatches = groupRecords.filter((item) => item.normalizedCardName === secondCardName || item.cardName === secondCardName);
    if (firstMatches.length === 0 || secondMatches.length === 0) continue;

    cooccurrenceGroupCount += 1;
    for (const item of firstMatches) {
      if (item.orientation === "upright") firstUpright += 1;
      else firstReversed += 1;
    }
    for (const item of secondMatches) {
      if (item.orientation === "upright") secondUpright += 1;
      else secondReversed += 1;
    }
  }

  return {
    cooccurrenceGroupCount,
    firstUpright,
    firstReversed,
    secondUpright,
    secondReversed,
  };
}

export function buildCooccurrencePairCacheKey(
  firstCardName: string,
  secondCardName: string,
  stats: PairOrientationStats,
): string {
  const pairA = { name: firstCardName, up: stats.firstUpright, rev: stats.firstReversed };
  const pairB = { name: secondCardName, up: stats.secondUpright, rev: stats.secondReversed };
  const [left, right] = pairA.name.localeCompare(pairB.name, "zh-Hant") <= 0 ? [pairA, pairB] : [pairB, pairA];
  return `${left.name}(${left.up}/${left.rev})x${right.name}(${right.up}/${right.rev})#${stats.cooccurrenceGroupCount}`;
}

export function buildGeminiCooccurrencePairPrompt(input: CooccurrencePairGeminiInput): string {
  const firstConstruct = getNModelPrimaryConstruct(input.firstCardName) || "無對應構念";
  const secondConstruct = getNModelPrimaryConstruct(input.secondCardName) || "無對應構念";
  const peerCards = input.clusterCards
    .filter((name) => name !== input.firstCardName && name !== input.secondCardName)
    .slice(0, 6);

  const { firstUpright, firstReversed, secondUpright, secondReversed } = input.orientationStats;

  return [
    "請以繁體中文針對以下塔羅共現分析中的「最強共現牌對」，產出一段精簡客觀的 S0 象徵結構解讀：",
    "",
    "【嚴格遵循 C 模型 S0 語義護欄】",
    "1. 僅描述兩張牌並現時的象徵張力、結構互動與自我觀測焦點（S0 象徵描述）。",
    "2. 嚴禁預言外部事件結果（V03）、嚴禁推定第三方心理或未確認行動者（V01/V02）、嚴禁把共現次數當成發生機率（V05）、嚴禁將象徵當作現實證據（V08）。",
    "3. 請結合兩張牌的 N 模型核心構念與本次樣本的正逆位分布，說明這對牌同組出現時通常反映什麼樣的內外張力或調整重心。",
    "4. 字數控制在 75～110 字之間，只輸出一段純文字（2 句為佳），不要加標題、前言、條列符號、引號或字數標註。",
    "",
    `【共現牌對】${input.firstCardName} × ${input.secondCardName}（共同出現 ${input.cooccurrenceCount} 次）`,
    `【N 模型核心構念】${input.firstCardName}：${firstConstruct}；${input.secondCardName}：${secondConstruct}`,
    `【本次樣本正逆位】${input.firstCardName}（正 ${firstUpright}、逆 ${firstReversed}）；${input.secondCardName}（正 ${secondUpright}、逆 ${secondReversed}）`,
    peerCards.length > 0 ? `【同牌群其他牌卡】${peerCards.join("、")}` : "",
  ].filter(Boolean).join("\n");
}

export function normalizeGeminiCooccurrencePairText(rawText: string): string {
  let cleaned = rawText.trim();
  const fenced = /```(?:text|markdown)?\s*([\s\S]*?)```/i.exec(cleaned);
  if (fenced?.[1]) cleaned = fenced[1].trim();

  cleaned = cleaned
    .replace(/^(?:【[^】]+】|共現解讀|象徵解讀|S0\s*象徵描述|解讀)[:：\s]*/u, "")
    .replace(/\s*[（(]\s*(?:約|共)?\s*\d+\s*字\s*[）)]\s*$/u, "")
    .replace(/^["「『]+|["」』]+$/gu, "")
    .replace(/\r?\n+/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned;
}

export async function requestGeminiCooccurrencePairInterpretation(
  input: CooccurrencePairGeminiInput,
  apiKey: string,
  model = DEFAULT_GEMINI_MODEL,
): Promise<string> {
  const result = await callGeminiGenerateContent({
    prompt: buildGeminiCooccurrencePairPrompt(input),
    apiKey,
    model,
    temperature: 0.35,
  });
  return normalizeGeminiCooccurrencePairText(result.text);
}

function readCacheMap(): Record<string, CachedPairInterpretation> {
  try {
    const raw = window.localStorage.getItem(COOCCURRENCE_PAIR_CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as Record<string, CachedPairInterpretation>;
  } catch {
    return {};
  }
}

export function loadCachedCooccurrencePairInterpretation(cacheKey: string): CachedPairInterpretation | null {
  const map = readCacheMap();
  const entry = map[cacheKey];
  if (!entry || typeof entry.text !== "string" || !entry.text.trim()) return null;
  return entry;
}

export function saveCachedCooccurrencePairInterpretation(cacheKey: string, text: string): CachedPairInterpretation {
  const entry: CachedPairInterpretation = {
    text,
    savedAt: new Date().toISOString(),
  };
  try {
    const map = readCacheMap();
    map[cacheKey] = entry;
    const entries = Object.entries(map);
    if (entries.length > MAX_CACHED_PAIRS) {
      entries.sort((a, b) => (b[1].savedAt || "").localeCompare(a[1].savedAt || ""));
      const trimmed = Object.fromEntries(entries.slice(0, MAX_CACHED_PAIRS));
      window.localStorage.setItem(COOCCURRENCE_PAIR_CACHE_STORAGE_KEY, JSON.stringify(trimmed));
    } else {
      window.localStorage.setItem(COOCCURRENCE_PAIR_CACHE_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore localStorage quota or private-mode errors
  }
  return entry;
}
