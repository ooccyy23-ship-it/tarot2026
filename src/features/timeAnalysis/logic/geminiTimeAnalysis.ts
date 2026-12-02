import type {
  TimeAnalysisRecord,
  TimeAnalysisSource,
  TimeSymbolTag,
} from "../types/timeAnalysis";

export const GEMINI_API_KEY_STORAGE_KEY = "tarot2026:gemini-api-key:v1";
export const GEMINI_MODEL_STORAGE_KEY = "tarot2026:gemini-model:v1";
export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

export const GEMINI_MODEL_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "gemini-2.5-flash", label: "gemini-2.5-flash（快速、穩定推薦）" },
  { value: "gemini-3-flash-preview", label: "gemini-3-flash-preview（新一代 Flash）" },
  { value: "gemini-3.5-flash-lite", label: "gemini-3.5-flash-lite（輕量高速）" },
  { value: "gemini-3.1-pro-preview", label: "gemini-3.1-pro-preview（深度分析）" },
];

export const DEPRECATED_GEMINI_MODELS = new Set([
  "gemini-2.5-pro",
  "gemini-2.0-pro",
  "gemini-1.5-pro",
  "gemini-1.5-flash",
  "gemini-pro",
]);

const GEMINI_FALLBACK_MODELS = [
  "gemini-2.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3-flash-preview",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
];

const VALID_SYMBOL_TAGS = new Set<TimeSymbolTag>([
  "action_communication",
  "emotion",
  "life_arrangement",
  "commitment",
  "obstacle_ending",
]);

function getLocalStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadGeminiApiKey(
  storage: Pick<Storage, "getItem"> | null = getLocalStorage(),
): string {
  return storage?.getItem(GEMINI_API_KEY_STORAGE_KEY)?.trim() ?? "";
}

export function saveGeminiApiKey(
  apiKey: string,
  storage: Pick<Storage, "setItem" | "removeItem"> | null = getLocalStorage(),
): void {
  const trimmed = apiKey.trim();
  if (!trimmed) storage?.removeItem(GEMINI_API_KEY_STORAGE_KEY);
  else storage?.setItem(GEMINI_API_KEY_STORAGE_KEY, trimmed);
}

export function loadGeminiModel(
  storage: Pick<Storage, "getItem"> | null = getLocalStorage(),
): string {
  const saved = storage?.getItem(GEMINI_MODEL_STORAGE_KEY)?.trim() ?? "";
  if (!saved || DEPRECATED_GEMINI_MODELS.has(saved)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return saved;
}

export function saveGeminiModel(
  model: string,
  storage: Pick<Storage, "setItem"> | null = getLocalStorage(),
): void {
  storage?.setItem(GEMINI_MODEL_STORAGE_KEY, model.trim() || DEFAULT_GEMINI_MODEL);
}

export function buildGeminiTimeAnalysisPrompt(record: TimeAnalysisRecord): string {
  const windowLines = record.windows.map((item) => {
    const range = item.startDate && item.endDate
      ? `${item.startDate.replace(/-/g, "/")}－${item.endDate.replace(/-/g, "/")}`
      : "無固定日曆窗口（條件牌位）";
    return `牌位 ${item.order}｜時段：${range}｜問題：${item.questionText}｜牌卡：${item.normalizedCardName}${item.orientationLabel}`;
  });

  const reserveNote = record.reserveCards.length > 0
    ? `備用牌（嚴格不納入分析、不得作為佐證）：${record.reserveCards.map((c) => `${c.order}.${c.normalizedCardName}${c.orientationLabel}`).join("、")}`
    : "無備用牌";

  return [
    "請嚴格依照《塔羅時間窗口觀測模型 T 模型 V1.0》規範，針對以下時間觀測主牌產出客觀的結構化象徵分析（繁體中文）：",
    "",
    "【嚴格規則】",
    "1. 只分析下方主牌，嚴禁分析備用牌或將備用牌作為佐證。",
    "2. 牌義只描述該時段的象徵主題，不得宣稱某時段客觀事件機率較高，不得換算固定日期或指定特定行動者。",
    "3. 正位須同時提醒其陰影與風險；逆位須同時檢視阻礙與可能轉機；禁止把逆位當成時間延後、正位當成時間提前。",
    "4. 每張主牌需從以下 5 個代碼挑選 1～3 個 symbolTags：",
    '   "action_communication"（行動／溝通）、"emotion"（情感）、"life_arrangement"（生活安排）、"commitment"（承諾）、"obstacle_ending"（阻礙／結束）。',
    "",
    `【觀測標題】${record.title}`,
    `【抽牌時間】${record.observationDate} ${record.observationTime}`,
    "【主牌清單】",
    ...windowLines,
    `【${reserveNote}】`,
    "",
    "請只回傳以下 JSON 格式（不要加多餘前言）：",
    "{",
    '  "overallSummary": "80～140字整組客觀總結（強調象徵敘事，不作事件機率預測）",',
    '  "windows": [',
    "    {",
    '      "order": 1,',
    '      "symbolTags": ["action_communication"],',
    '      "symbolicTheme": "30～60字象徵主題解讀",',
    '      "balanceReminder": "25～50字正逆位平衡提醒（正位提風險、逆位提轉機）",',
    '      "nonInference": "25～50字不可推論與替代解釋"',
    "    }",
    "  ]",
    "}",
  ].join("\n");
}

function extractJsonBlock(rawText: string): string | null {
  const trimmed = rawText.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenced?.[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return null;
}

export function applyGeminiTimeAnalysisResponse(
  record: TimeAnalysisRecord,
  rawResponse: string,
  source: Extract<TimeAnalysisSource, "gemini_api" | "gemini_paste">,
  now = new Date(),
): TimeAnalysisRecord {
  const trimmed = rawResponse.trim();
  if (!trimmed) throw new Error("分析內容為空，無法導入。");

  const jsonCandidate = extractJsonBlock(trimmed);
  if (jsonCandidate) {
    try {
      const parsed = JSON.parse(jsonCandidate) as {
        overallSummary?: unknown;
        windows?: Array<{
          order?: unknown;
          symbolTags?: unknown;
          symbolicTheme?: unknown;
          balanceReminder?: unknown;
          nonInference?: unknown;
        }>;
      };

      const incomingWindows = Array.isArray(parsed.windows) ? parsed.windows : [];
      const byOrder = new Map(
        incomingWindows
          .filter((item) => typeof item?.order === "number")
          .map((item) => [Number(item.order), item]),
      );

      const nextWindows = record.windows.map((windowItem, index) => {
        const incoming = byOrder.get(windowItem.order) ?? incomingWindows[index];
        if (!incoming) return windowItem;
        const parsedTags = Array.isArray(incoming.symbolTags)
          ? incoming.symbolTags.filter(
              (tag): tag is TimeSymbolTag => typeof tag === "string" && VALID_SYMBOL_TAGS.has(tag as TimeSymbolTag),
            )
          : [];
        return {
          ...windowItem,
          symbolTags: parsedTags.length > 0 ? [...new Set(parsedTags)] : windowItem.symbolTags,
          symbolicTheme: typeof incoming.symbolicTheme === "string" && incoming.symbolicTheme.trim()
            ? incoming.symbolicTheme.trim()
            : windowItem.symbolicTheme,
          balanceReminder: typeof incoming.balanceReminder === "string" && incoming.balanceReminder.trim()
            ? incoming.balanceReminder.trim()
            : windowItem.balanceReminder,
          nonInference: typeof incoming.nonInference === "string" && incoming.nonInference.trim()
            ? incoming.nonInference.trim()
            : windowItem.nonInference,
        };
      });

      const overallSummary = typeof parsed.overallSummary === "string" && parsed.overallSummary.trim()
        ? parsed.overallSummary.trim()
        : record.overallSummary;

      return {
        ...record,
        windows: nextWindows,
        overallSummary,
        analysisSource: source,
        updatedAt: now.toISOString(),
      };
    } catch {
      // Fall through to plain-text import below so custom Gem replies still work seamlessly.
    }
  }

  return {
    ...record,
    overallSummary: trimmed,
    analysisSource: source,
    updatedAt: now.toISOString(),
  };
}

async function discoverAvailableGeminiModels(apiKey: string): Promise<string[]> {
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
    );
    if (!response.ok) return [];
    const data = (await response.json()) as {
      models?: Array<{
        name?: string;
        supportedGenerationMethods?: string[];
      }>;
    };
    const candidates = (data.models ?? [])
      .filter((item) => {
        const name = item.name?.replace(/^models\//, "") ?? "";
        const methods = item.supportedGenerationMethods ?? [];
        if (!name.startsWith("gemini-")) return false;
        if (!methods.includes("generateContent")) return false;
        if (/(embedding|image|tts|audio|live|vision|aqa|robotics|computer-use)/i.test(name)) return false;
        return !DEPRECATED_GEMINI_MODELS.has(name);
      })
      .map((item) => item.name!.replace(/^models\//, ""));

    // Prefer flash models first (faster & higher free-tier quota), newest versions first.
    return candidates.sort((a, b) => {
      const aFlash = /flash/i.test(a) ? 0 : 1;
      const bFlash = /flash/i.test(b) ? 0 : 1;
      if (aFlash !== bFlash) return aFlash - bFlash;
      return b.localeCompare(a, "en", { numeric: true });
    });
  } catch {
    return [];
  }
}

export async function callGeminiGenerateContent(params: {
  prompt: string;
  apiKey: string;
  model?: string;
  temperature?: number;
  responseMimeType?: string;
}): Promise<{ text: string; model: string }> {
  const trimmedKey = params.apiKey.trim();
  if (!trimmedKey) throw new Error("請先填入你的 Gemini API Key。");

  const requestedModel = params.model?.trim() || DEFAULT_GEMINI_MODEL;
  const initialCandidates = [
    ...(DEPRECATED_GEMINI_MODELS.has(requestedModel) ? [] : [requestedModel]),
    ...GEMINI_FALLBACK_MODELS,
  ].filter((value, index, arr) => Boolean(value) && arr.indexOf(value) === index);

  const tried = new Set<string>();
  let queue = [...initialCandidates];
  let discoveredTried = false;
  let lastNotFoundMessage = "";
  let lastTransientStatus = 0;
  let primaryWasRetired = DEPRECATED_GEMINI_MODELS.has(requestedModel);

  const generationConfig: Record<string, unknown> = {
    temperature: params.temperature ?? 0.4,
  };
  if (params.responseMimeType) {
    generationConfig.responseMimeType = params.responseMimeType;
  }

  while (queue.length > 0) {
    const candidate = queue.shift()!;
    if (tried.has(candidate)) continue;
    tried.add(candidate);

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidate)}:generateContent?key=${encodeURIComponent(trimmedKey)}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: params.prompt }],
          },
        ],
        generationConfig,
      }),
    });

    if (response.status === 404) {
      if (candidate === requestedModel) primaryWasRetired = true;
      lastNotFoundMessage = await response.text().catch(() => "");
      if (queue.length === 0 && !discoveredTried) {
        discoveredTried = true;
        const discovered = await discoverAvailableGeminiModels(trimmedKey);
        queue = discovered.filter((name) => !tried.has(name)).slice(0, 4);
      }
      continue;
    }

    if (response.status === 503 || response.status === 500 || response.status === 502 || response.status === 504 || response.status === 429) {
      lastTransientStatus = response.status;
      if (queue.length === 0 && !discoveredTried) {
        discoveredTried = true;
        const discovered = await discoverAvailableGeminiModels(trimmedKey);
        queue = discovered.filter((name) => !tried.has(name)).slice(0, 3);
      }
      continue;
    }

    if (!response.ok) {
      const errorBody = await response.text().catch(() => "");
      if (response.status === 400 || response.status === 401 || response.status === 403) {
        throw new Error("Gemini API Key 無效或未授權，請確認 Google AI Studio 金鑰設定。");
      }
      throw new Error(`Gemini 呼叫失敗（HTTP ${response.status}）${errorBody ? `：${errorBody.slice(0, 120)}` : ""}`);
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("\n").trim() ?? "";
    if (!text) throw new Error("Gemini 未回傳分析文字，請稍後重試。");

    // Only permanently migrate saved model if the requested model was retired/404 (not on temporary 503/429 spikes).
    if (candidate !== requestedModel && primaryWasRetired) {
      saveGeminiModel(candidate);
    }

    return { text, model: candidate };
  }

  if (lastTransientStatus === 429) {
    throw new Error("Gemini API 暫時達到免費額度或頻率上限（HTTP 429），已自動嘗試備援模型仍受限，請稍候片刻再試。");
  }
  if (lastTransientStatus >= 500) {
    throw new Error(`Gemini 伺服器目前流量尖峰（HTTP ${lastTransientStatus}），已自動嘗試備援模型仍暫時繁忙，請稍候幾秒再重試。`);
  }

  throw new Error(
    `目前所選 Gemini 模型已停用或無法存取（HTTP 404），請至「時間分析 → Gemini 設定」更換可用模型。${lastNotFoundMessage ? `（${lastNotFoundMessage.slice(0, 100)}）` : ""}`,
  );
}

export async function requestGeminiTimeAnalysis(
  record: TimeAnalysisRecord,
  apiKey: string,
  model = DEFAULT_GEMINI_MODEL,
): Promise<TimeAnalysisRecord> {
  const { text } = await callGeminiGenerateContent({
    prompt: buildGeminiTimeAnalysisPrompt(record),
    apiKey,
    model,
    temperature: 0.4,
    responseMimeType: "application/json",
  });
  return applyGeminiTimeAnalysisResponse(record, text, "gemini_api");
}
