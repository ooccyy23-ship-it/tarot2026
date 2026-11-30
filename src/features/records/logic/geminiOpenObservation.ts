import { DEFAULT_GEMINI_MODEL } from "../../timeAnalysis/logic/geminiTimeAnalysis";

export const OPEN_OBSERVATION_NOTE_MIN_CHARS = 80;
export const OPEN_OBSERVATION_NOTE_MAX_CHARS = 100;

export type OpenObservationGeminiCard = {
  position: number;
  cardName: string;
  orientationLabel: "正位" | "逆位";
};

export type OpenObservationGeminiInput = {
  observationDate: string;
  drawTime: string;
  weekdayLabel: string;
  cards: OpenObservationGeminiCard[];
};

export function buildGeminiOpenObservationPrompt(input: OpenObservationGeminiInput): string {
  const cardLines = input.cards.map(
    (card) => `位置 ${String(card.position).padStart(2, "0")}：${card.cardName}${card.orientationLabel}`,
  );

  return [
    "請針對以下「無題隨機觀測」五張塔羅牌，產出一段客觀的繁體中文觀測備註摘要：",
    "",
    "【嚴格規則】",
    "1. 無題觀測沒有預設問題或指定人物，請僅就五張牌的元素重心、正逆位張力、內在心理與外在行動結構做客觀統整。",
    "2. 維持研究觀察口吻，去宿命論：不預言必然事件、不腦補未給定對象；正位須兼顧平衡與風險，逆位須兼顧阻礙與調整空間。",
    `3. 字數必須嚴格控制在 ${OPEN_OBSERVATION_NOTE_MIN_CHARS}～${OPEN_OBSERVATION_NOTE_MAX_CHARS} 字之間（含全形標點符號）。`,
    "4. 只輸出一段純文字，不要加標題、前言、項目符號、引號或字數統計。",
    "",
    `【觀測時間】${input.observationDate} ${input.drawTime}（${input.weekdayLabel}）`,
    "【五張牌面】",
    ...cardLines,
  ].join("\n");
}

export function normalizeGeminiOpenObservationNote(rawText: string): string {
  let cleaned = rawText.trim();
  const fenced = /```(?:text|markdown)?\s*([\s\S]*?)```/i.exec(cleaned);
  if (fenced?.[1]) cleaned = fenced[1].trim();

  cleaned = cleaned
    .replace(/^(?:【[^】]+】|觀測備註|無題觀測摘要|摘要|解讀)[:：\s]*/u, "")
    .replace(/\s*[（(]\s*(?:約|共)?\s*\d+\s*字\s*[）)]\s*$/u, "")
    .replace(/^["「『]+|["」』]+$/gu, "")
    .replace(/\r?\n+/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned;
}

export function countOpenObservationNoteChars(text: string): number {
  return Array.from(text.trim()).length;
}

export function isWithinOpenObservationLength(text: string): boolean {
  const len = countOpenObservationNoteChars(text);
  return len >= OPEN_OBSERVATION_NOTE_MIN_CHARS && len <= OPEN_OBSERVATION_NOTE_MAX_CHARS;
}

async function callGeminiText(
  prompt: string,
  apiKey: string,
  model: string,
): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        temperature: 0.4,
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
  if (!text) throw new Error("Gemini 未回傳解讀文字，請稍後重試。");
  return normalizeGeminiOpenObservationNote(text);
}

export async function requestGeminiOpenObservationNote(
  input: OpenObservationGeminiInput,
  apiKey: string,
  model = DEFAULT_GEMINI_MODEL,
): Promise<string> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) throw new Error("請先填入你的 Gemini API Key。");

  const firstDraft = await callGeminiText(buildGeminiOpenObservationPrompt(input), trimmedKey, model);
  if (isWithinOpenObservationLength(firstDraft)) {
    return firstDraft;
  }

  // One automatic length-refinement pass so replies reliably stay within 80–100 chars.
  const firstLen = countOpenObservationNoteChars(firstDraft);
  const direction = firstLen < OPEN_OBSERVATION_NOTE_MIN_CHARS ? "適度補充細節" : "精簡濃縮";
  const refinePrompt = [
    `請將以下無題塔羅觀測摘要${direction}為繁體中文單段純文字，字數必須嚴格落在 ${OPEN_OBSERVATION_NOTE_MIN_CHARS}～${OPEN_OBSERVATION_NOTE_MAX_CHARS} 字之間（含標點符號，目前為 ${firstLen} 字）。`,
    "不要加標題、引號、前言或字數標註，保留客觀去宿命論口吻。",
    "",
    `原摘要：${firstDraft}`,
  ].join("\n");

  try {
    const refined = await callGeminiText(refinePrompt, trimmedKey, model);
    if (refined) return refined;
  } catch {
    // Fall back to first draft if the refinement call hits rate limit or transient error.
  }
  return firstDraft;
}
