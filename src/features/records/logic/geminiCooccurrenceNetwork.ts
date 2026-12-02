import { callGeminiGenerateContent, DEFAULT_GEMINI_MODEL } from "../../timeAnalysis/logic/geminiTimeAnalysis";
import { getNModelPrimaryConstruct } from "./geminiCooccurrencePair";
import type { TarotCooccurrenceCard } from "./tarotRecordCooccurrence";

const NETWORK_GEMINI_CACHE_STORAGE_KEY = "tarot2026:cooccurrence-network-gemini-cache:v1";
const MAX_CACHED_NETWORKS = 60;

export type NetworkEdgeSummary = {
  firstCardName: string;
  secondCardName: string;
  count: number;
};

export type NetworkGeminiInput = {
  mode: "global" | "focus";
  focusCardName?: string;
  totalGroups: number;
  minimumCount: number;
  topCards: TarotCooccurrenceCard[];
  topEdges: NetworkEdgeSummary[];
  randomBaseline: number;
};

export type NetworkGeminiPillars = {
  focusAndElements: string;
  coreTensions: string;
  sampleReminder: string;
};

export type CachedNetworkInterpretation = {
  pillars: NetworkGeminiPillars;
  savedAt: string;
};

/**
 * Estimates expected random co-occurrence count for a typical pair among the Top-K cards
 * in `totalGroups` 5-card draws without replacement from a 78-card deck.
 */
export function calculateTopPairRandomBaseline(
  cards: TarotCooccurrenceCard[],
  totalGroups: number,
): number {
  if (totalGroups <= 0 || cards.length < 2) return 0;
  const avgFreq = cards.reduce((sum, item) => sum + item.groupCount, 0) / cards.length;
  // Conditional overlap factor when drawing 5 cards without replacement from 78: (4/77) / (5/78) = 312/385
  const expected = ((avgFreq * avgFreq) / totalGroups) * (312 / 385);
  return Math.round(expected * 10) / 10;
}

export function buildNetworkGeminiCacheKey(input: NetworkGeminiInput): string {
  const cardSig = input.topCards.map((c) => `${c.cardName}:${c.groupCount}`).join(",");
  const edgeSig = input.topEdges
    .slice(0, 6)
    .map((e) => `${e.firstCardName}-${e.secondCardName}:${e.count}`)
    .join(",");
  const scope = input.mode === "focus" && input.focusCardName ? `focus:${input.focusCardName}` : "global";
  return `${scope}|n=${input.totalGroups}|min=${input.minimumCount}|${cardSig}|${edgeSig}`;
}

export function buildGeminiNetworkPrompt(input: NetworkGeminiInput): string {
  const cardLines = input.topCards.map((card, index) => {
    const construct = getNModelPrimaryConstruct(card.cardName) || "無對應構念";
    return `${index + 1}. ${card.cardName}（${card.groupCount} 組｜構念：${construct}）`;
  });

  const edgeLines = input.topEdges.length > 0
    ? input.topEdges.slice(0, 6).map((edge) => `- ${edge.firstCardName} × ${edge.secondCardName}：共同出現 ${edge.count} 次`)
    : ["（目前門檻下無顯著強連線）"];

  const isFocus = input.mode === "focus" && Boolean(input.focusCardName);
  const focusHeader = isFocus
    ? `本次聚焦單星樞紐：「${input.focusCardName}」（請以「${input.focusCardName}」為中心，分析它與相鄰搭檔組成的星軌結構）。`
    : "本次分析整張 Top 8 牌卡共現星環網絡圖的全局結構。";

  const fieldSpec = isFocus
    ? [
        '- "focusAndElements": 45～70 字，說明「' + input.focusCardName + '」作為樞紐牌的核心定位與其 N 模型構念角色。',
        '- "coreTensions": 45～70 字，說明它與最粗 2～3 條相鄰搭檔之間形成的象徵張力或互補結構。',
        '- "sampleReminder": 40～65 字，結合樣本規模與隨機基準提供客觀核對提醒（S0 護欄）。',
      ]
    : [
        '- "focusAndElements": 45～70 字，說明這 8 張高頻主角牌的花色重心與主要 N 模型構念分布。',
        '- "coreTensions": 45～70 字，說明最粗 2～3 條金色星軌串起的核心象徵互動或張力。',
        '- "sampleReminder": 40～65 字，依總組數與隨機基準（約 ' + input.randomBaseline.toFixed(1) + ' 次）提醒哪些屬溫和浮動、不可推論外部機率。',
      ];

  return [
    "請以繁體中文針對以下塔羅共現星環網絡圖產出嚴謹的 S0 象徵結構解讀，並嚴格輸出 JSON 格式：",
    focusHeader,
    "",
    "【嚴格遵循 C 模型 S0 語義護欄】",
    "1. 僅做 S0 象徵結構與樣本觀察描述，嚴禁預言外部事件結果（V03）、嚴禁推定第三方心理或行動者（V01/V02）、嚴禁把共現次數解讀為發生機率（V05）、嚴禁將象徵當現實證據（V08）。",
    "2. 請務必參考系統計算的「隨機期望基準」，若連線次數接近基準請誠實指出屬溫和波動，切勿過度誇大。",
    "3. 僅回傳單一 JSON 物件，包含以下三個字串欄位（不要加額外說明文字）：",
    ...fieldSpec,
    "",
    `【樣本規模】共 ${input.totalGroups} 組五牌紀錄（目前顯示門檻：${input.minimumCount} 次以上；Top 8 隨機重疊基準 ≈ ${input.randomBaseline.toFixed(1)} 次）`,
    "【Top 8 高頻牌與 N 模型構念】",
    ...cardLines,
    isFocus ? `【「${input.focusCardName}」主要關聯星軌】` : "【主要金色星軌（由強到弱）】",
    ...edgeLines,
  ].join("\n");
}

function extractJsonString(rawText: string): string | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(rawText);
  if (fenced?.[1]) return fenced[1].trim();
  const start = rawText.indexOf("{");
  const end = rawText.lastIndexOf("}");
  if (start >= 0 && end > start) return rawText.slice(start, end + 1);
  return null;
}

export function parseGeminiNetworkResponse(rawText: string): NetworkGeminiPillars {
  const trimmed = rawText.trim();
  const jsonCandidate = extractJsonString(trimmed);
  if (jsonCandidate) {
    try {
      const parsed = JSON.parse(jsonCandidate) as Partial<NetworkGeminiPillars>;
      const focusAndElements = typeof parsed.focusAndElements === "string" ? parsed.focusAndElements.trim() : "";
      const coreTensions = typeof parsed.coreTensions === "string" ? parsed.coreTensions.trim() : "";
      const sampleReminder = typeof parsed.sampleReminder === "string" ? parsed.sampleReminder.trim() : "";
      if (focusAndElements || coreTensions || sampleReminder) {
        return {
          focusAndElements: focusAndElements || "本期高頻牌呈現多元構念並存的象徵結構。",
          coreTensions: coreTensions || "主要星軌呈現多組構念交替呼應，建議點擊個別金線對照原始題組。",
          sampleReminder: sampleReminder || "本解讀為 S0 象徵結構描述，僅供研究對照，不代表外部事件機率。",
        };
      }
    } catch {
      // Fall back to plain-text splitting below
    }
  }

  const cleaned = trimmed
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[a-z]*\s*/gi, "").replace(/```/g, ""))
    .replace(/\s+/g, " ")
    .trim();

  return {
    focusAndElements: cleaned || "目前暫無足夠星圖結構摘要。",
    coreTensions: "可點擊圖上任一條金色弧線，對照該牌對的詳細 S0 象徵解讀與原始題組。",
    sampleReminder: "本解讀遵循 C 模型 S0 護欄，僅描述象徵結構，不推定外部事件結果或機率。",
  };
}

export async function requestGeminiNetworkInterpretation(
  input: NetworkGeminiInput,
  apiKey: string,
  model = DEFAULT_GEMINI_MODEL,
): Promise<NetworkGeminiPillars> {
  const result = await callGeminiGenerateContent({
    prompt: buildGeminiNetworkPrompt(input),
    apiKey,
    model,
    temperature: 0.35,
    responseMimeType: "application/json",
  });
  return parseGeminiNetworkResponse(result.text);
}

function readNetworkCacheMap(): Record<string, CachedNetworkInterpretation> {
  try {
    const raw = window.localStorage.getItem(NETWORK_GEMINI_CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as Record<string, CachedNetworkInterpretation>;
  } catch {
    return {};
  }
}

export function loadCachedNetworkInterpretation(cacheKey: string): CachedNetworkInterpretation | null {
  const map = readNetworkCacheMap();
  const entry = map[cacheKey];
  if (!entry || !entry.pillars || typeof entry.pillars.focusAndElements !== "string") return null;
  return entry;
}

export function saveCachedNetworkInterpretation(
  cacheKey: string,
  pillars: NetworkGeminiPillars,
): CachedNetworkInterpretation {
  const entry: CachedNetworkInterpretation = {
    pillars,
    savedAt: new Date().toISOString(),
  };
  try {
    const map = readNetworkCacheMap();
    map[cacheKey] = entry;
    const entries = Object.entries(map);
    if (entries.length > MAX_CACHED_NETWORKS) {
      entries.sort((a, b) => (b[1].savedAt || "").localeCompare(a[1].savedAt || ""));
      window.localStorage.setItem(
        NETWORK_GEMINI_CACHE_STORAGE_KEY,
        JSON.stringify(Object.fromEntries(entries.slice(0, MAX_CACHED_NETWORKS))),
      );
    } else {
      window.localStorage.setItem(NETWORK_GEMINI_CACHE_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
  return entry;
}
