import type {
  TimeAnalysisRecord,
  TimeAnalysisSource,
  TimeSymbolTag,
} from "../types/timeAnalysis";

export const GEMINI_API_KEY_STORAGE_KEY = "tarot2026:gemini-api-key:v1";
export const GEMINI_MODEL_STORAGE_KEY = "tarot2026:gemini-model:v1";
export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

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
  return storage?.getItem(GEMINI_MODEL_STORAGE_KEY)?.trim() || DEFAULT_GEMINI_MODEL;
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

export async function requestGeminiTimeAnalysis(
  record: TimeAnalysisRecord,
  apiKey: string,
  model = DEFAULT_GEMINI_MODEL,
): Promise<TimeAnalysisRecord> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) throw new Error("請先填入你的 Gemini API Key。");

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(trimmedKey)}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: buildGeminiTimeAnalysisPrompt(record) }],
        },
      ],
      generationConfig: {
        temperature: 0.4,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw new Error("Gemini API Key 無效或未授權，請確認 Google AI Studio 金鑰設定。");
    }
    if (response.status === 429) {
      throw new Error("Gemini API 暫時達到頻率或免費額度上限，請稍後再試。");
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

  return applyGeminiTimeAnalysisResponse(record, text, "gemini_api");
}
