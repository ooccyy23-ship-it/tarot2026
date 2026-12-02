import { afterEach, describe, expect, it, vi } from "vitest";
import { parseTimeAnalysisText } from "./parseTimeAnalysis";
import {
  DEFAULT_GEMINI_MODEL,
  GEMINI_MODEL_STORAGE_KEY,
  applyGeminiTimeAnalysisResponse,
  buildGeminiTimeAnalysisPrompt,
  callGeminiGenerateContent,
  loadGeminiModel,
} from "./geminiTimeAnalysis";

const SAMPLE = `一、T模型｜近期新緣時間觀測 
1.2026/11/21－12/20｜ 這段期間是否存在值得觀察的新對象相遇、認識或情感互動條件？月亮逆位 
2.2026/12/21－2027/01/20｜ 這段期間是否存在讓我對小峰以外的男性產生心動、願意進一步了解的條件？權杖3正位 
3.2027/01/21－02/20｜ 這段期間是否存在與新對象形成雙向互動、持續發展的條件？聖杯騎士正位 
4.備用牌：權杖2逆位 
5.備用牌：星幣6正位   

2026/11/20 23:44`;

describe("geminiTimeAnalysis", () => {
  it("builds a T-v1.0 compliant prompt that isolates reserve cards", () => {
    const record = parseTimeAnalysisText(SAMPLE).record!;
    const prompt = buildGeminiTimeAnalysisPrompt(record);
    expect(prompt).toContain("T 模型 V1.0");
    expect(prompt).toContain("嚴禁分析備用牌");
    expect(prompt).toContain("月亮逆位");
    expect(prompt).toContain("4.權杖2逆位");
  });

  it("parses fenced JSON response and updates each window cleanly", () => {
    const record = parseTimeAnalysisText(SAMPLE).record!;
    const reply = [
      "```json",
      JSON.stringify({
        overallSummary: "三段窗口呈現由釐清迷霧、向外張望到情感推進的象徵序列，但不代表客觀機率排序。",
        windows: [
          {
            order: 1,
            symbolTags: ["obstacle_ending", "emotion"],
            symbolicTheme: "情緒迷霧逐步釐清，重點在分辨真實訊號與主觀投射。",
            balanceReminder: "逆位提醒阻礙的同時，也存在看清事實的轉機。",
            nonInference: "不能推論此期必然沒有對象，亦不可解讀為時間延後。",
          },
        ],
      }),
      "```",
    ].join("\n");

    const updated = applyGeminiTimeAnalysisResponse(record, reply, "gemini_paste");
    expect(updated.analysisSource).toBe("gemini_paste");
    expect(updated.overallSummary).toContain("象徵序列");
    expect(updated.windows[0].symbolTags).toEqual(["obstacle_ending", "emotion"]);
    expect(updated.windows[0].symbolicTheme).toContain("情緒迷霧");
    expect(updated.windows[1].normalizedCardName).toBe("權杖3");
  });

  it("falls back to overallSummary when pasting plain-text Gemini output", () => {
    const record = parseTimeAnalysisText(SAMPLE).record!;
    const updated = applyGeminiTimeAnalysisResponse(record, "這是從專屬 Gem 複製貼回的客觀文字總結。", "gemini_paste");
    expect(updated.overallSummary).toBe("這是從專屬 Gem 複製貼回的客觀文字總結。");
    expect(updated.analysisSource).toBe("gemini_paste");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("auto-migrates retired gemini-2.5-pro in localStorage to default active model", () => {
    const fakeStorage = {
      getItem: (key: string) => (key === GEMINI_MODEL_STORAGE_KEY ? "gemini-2.5-pro" : null),
    };
    expect(loadGeminiModel(fakeStorage)).toBe(DEFAULT_GEMINI_MODEL);
  });

  it("falls back automatically when a Gemini model returns HTTP 404", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response('{"error":{"code":404,"message":"not found"}}', { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "自動備援模型回覆成功" }] } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const result = await callGeminiGenerateContent({
      prompt: "test prompt",
      apiKey: "AIza-test",
      model: "gemini-2.5-flash",
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.text).toBe("自動備援模型回覆成功");
    expect(result.model).toBe("gemini-3.5-flash-lite");
  });

  it("falls back automatically when a Gemini model returns HTTP 503 high demand", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response('{"error":{"code":503,"message":"This model is currently experiencing high demand."}}', { status: 503 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "503 自動切換備援模型成功" }] } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const result = await callGeminiGenerateContent({
      prompt: "test 503 fallback",
      apiKey: "AIza-test",
      model: "gemini-2.5-flash",
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.text).toBe("503 自動切換備援模型成功");
    expect(result.model).toBe("gemini-3.5-flash-lite");
  });
});
