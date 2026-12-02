import { useEffect, useMemo, useState } from "react";
import { loadGeminiApiKey, loadGeminiModel, saveGeminiApiKey } from "../../timeAnalysis/logic/geminiTimeAnalysis";
import {
  buildCooccurrencePairCacheKey,
  getNModelPrimaryConstruct,
  loadCachedCooccurrencePairInterpretation,
  requestGeminiCooccurrencePairInterpretation,
  saveCachedCooccurrencePairInterpretation,
  summarizePairOrientationStats,
} from "../logic/geminiCooccurrencePair";
import { findTarotCooccurrenceGroups } from "../logic/tarotRecordCooccurrence";
import { formatDateForDisplay } from "../parser/observationDateTime";
import type { ParsedTarotRecord } from "../types/tarotRecord";

export type TarotSelectedPair = {
  firstCardName: string;
  secondCardName: string;
};

export function TarotCooccurrenceGroupDetails({
  pair,
  records,
  onClose,
}: {
  pair: TarotSelectedPair;
  records: ParsedTarotRecord[];
  onClose: () => void;
}) {
  const groups = useMemo(
    () => findTarotCooccurrenceGroups(records, pair.firstCardName, pair.secondCardName),
    [pair.firstCardName, pair.secondCardName, records],
  );

  const orientationStats = useMemo(
    () => summarizePairOrientationStats(records, pair.firstCardName, pair.secondCardName),
    [pair.firstCardName, pair.secondCardName, records],
  );

  const cacheKey = useMemo(
    () => buildCooccurrencePairCacheKey(pair.firstCardName, pair.secondCardName, orientationStats),
    [orientationStats, pair.firstCardName, pair.secondCardName],
  );

  const firstConstruct = getNModelPrimaryConstruct(pair.firstCardName);
  const secondConstruct = getNModelPrimaryConstruct(pair.secondCardName);

  const [aiOpen, setAiOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiText, setAiText] = useState("");
  const [aiFromCache, setAiFromCache] = useState(false);
  const [aiError, setAiError] = useState("");
  const [needApiKey, setNeedApiKey] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState("");

  // Automatically restore cached interpretation whenever switching clicked chords/pairs
  useEffect(() => {
    const cached = loadCachedCooccurrencePairInterpretation(cacheKey);
    if (cached) {
      setAiOpen(true);
      setAiText(cached.text);
      setAiFromCache(true);
      setAiError("");
      setNeedApiKey(false);
    } else {
      setAiOpen(false);
      setAiText("");
      setAiFromCache(false);
      setAiError("");
      setNeedApiKey(false);
    }
    setAiLoading(false);
  }, [cacheKey]);

  const runPairGemini = async (options?: { apiKeyOverride?: string; forceRefresh?: boolean }) => {
    const forceRefresh = options?.forceRefresh ?? false;
    if (!forceRefresh) {
      const cached = loadCachedCooccurrencePairInterpretation(cacheKey);
      if (cached) {
        setAiOpen(true);
        setAiText(cached.text);
        setAiFromCache(true);
        setAiError("");
        setNeedApiKey(false);
        return;
      }
    }

    const effectiveKey = (options?.apiKeyOverride ?? loadGeminiApiKey()).trim();
    if (!effectiveKey) {
      setAiOpen(true);
      setNeedApiKey(true);
      setAiError("");
      return;
    }

    if (options?.apiKeyOverride?.trim()) {
      saveGeminiApiKey(effectiveKey);
      setApiKeyDraft("");
    }

    setAiOpen(true);
    setNeedApiKey(false);
    setAiLoading(true);
    setAiError("");
    setAiFromCache(false);

    try {
      const text = await requestGeminiCooccurrencePairInterpretation(
        {
          firstCardName: pair.firstCardName,
          secondCardName: pair.secondCardName,
          cooccurrenceCount: groups.length,
          clusterCards: [pair.firstCardName, pair.secondCardName],
          orientationStats,
        },
        effectiveKey,
        loadGeminiModel(),
      );
      if (!text) throw new Error("Gemini 回傳內容為空，請稍後再試。");
      saveCachedCooccurrencePairInterpretation(cacheKey, text);
      setAiText(text);
    } catch (reason) {
      setAiError(reason instanceof Error ? reason.message : "Gemini 牌對解讀呼叫失敗，請稍後再試。");
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <section className="records-cooccurrence-details" aria-live="polite">
      <header>
        <div>
          <p className="eyebrow">共同出現的原始題組</p>
          <h3>{pair.firstCardName} × {pair.secondCardName}</h3>
          <p>共出現在 {groups.length} 組五牌紀錄中。</p>
          {firstConstruct || secondConstruct ? (
            <div className="records-cluster-nmodel-anchor" aria-label="N 模型核心構念">
              {firstConstruct ? <span className="records-cluster-nmodel-chip">{pair.firstCardName}：{firstConstruct}</span> : null}
              {firstConstruct && secondConstruct ? <b className="records-cluster-nmodel-x" aria-hidden="true">×</b> : null}
              {secondConstruct ? <span className="records-cluster-nmodel-chip">{pair.secondCardName}：{secondConstruct}</span> : null}
            </div>
          ) : null}
        </div>
        <div className="records-cooccurrence-details-actions">
          <button
            className={`records-cluster-ai-btn${aiOpen ? " is-active" : ""}`}
            type="button"
            disabled={aiLoading}
            onClick={() => {
              if (aiOpen && aiText) {
                setAiOpen(false);
              } else {
                void runPairGemini();
              }
            }}
          >
            {aiLoading ? "解讀中…" : aiOpen && aiText ? "✦ 收合牌對解讀" : "✦ Gemini 解讀這對牌"}
          </button>
          <button className="ghost-button compact-button" type="button" onClick={onClose}>關閉</button>
        </div>
      </header>

      {aiOpen ? (
        <div className="records-cluster-gemini-drawer records-pair-detail-gemini">
          <div className="records-cluster-gemini-head">
            <span className="records-cluster-gemini-label">
              <span>✦ Gemini 牌對象徵解讀</span>
              <em className="records-cluster-s0-tag">S0 象徵描述</em>
            </span>
            <div className="records-cluster-gemini-mini-actions">
              {!aiLoading && !needApiKey ? (
                <button
                  type="button"
                  className="records-cluster-mini-link"
                  onClick={() => void runPairGemini({ forceRefresh: true })}
                >
                  ↻ 重新解讀
                </button>
              ) : null}
              {!needApiKey ? (
                <button
                  type="button"
                  className="records-cluster-mini-link"
                  onClick={() => { setNeedApiKey(true); setAiError(""); }}
                >
                  金鑰
                </button>
              ) : null}
              <button
                type="button"
                className="records-cluster-mini-link"
                onClick={() => setAiOpen(false)}
              >
                收合
              </button>
            </div>
          </div>

          {needApiKey ? (
            <div className="records-cluster-key-box">
              <p>請先填入您的 Gemini API Key（與時間分析／無題觀測／聚類共用，僅存於本機）：</p>
              <div className="records-cluster-key-row">
                <input
                  type="password"
                  placeholder="貼上 Gemini API Key…"
                  value={apiKeyDraft}
                  onChange={(event) => setApiKeyDraft(event.target.value)}
                />
                <button
                  type="button"
                  className="secondary-button compact-button"
                  disabled={!apiKeyDraft.trim()}
                  onClick={() => void runPairGemini({ apiKeyOverride: apiKeyDraft, forceRefresh: true })}
                >
                  儲存並解讀
                </button>
              </div>
            </div>
          ) : aiLoading ? (
            <p className="records-cluster-gemini-loading">正在結合 N 模型構念與本次正逆位樣本呼叫 Gemini…</p>
          ) : aiError ? (
            <p className="status-message error records-cluster-gemini-error" role="alert">{aiError}</p>
          ) : (
            <p className="records-cluster-gemini-text">{aiText}</p>
          )}

          <div className="records-cluster-gemini-meta">
            <span>
              本次樣本正逆位：{pair.firstCardName}（
              <b className="is-up">正 {orientationStats.firstUpright}</b>
              {" / "}
              <b className="is-rev">逆 {orientationStats.firstReversed}</b>
              ）· {pair.secondCardName}（
              <b className="is-up">正 {orientationStats.secondUpright}</b>
              {" / "}
              <b className="is-rev">逆 {orientationStats.secondReversed}</b>
              ）
            </span>
            {aiFromCache ? <span>· 與聚類頁共用快取</span> : null}
          </div>
        </div>
      ) : null}

      <div className="records-cooccurrence-group-list">
        {groups.map((group) => {
          const firstRecord = group.records[0];
          const isOpenObs = firstRecord?.recordType === "open_observation";
          const rawTitle = group.groupTitle.trim();
          const displayTitle = rawTitle || (isOpenObs ? (firstRecord?.observationCode ?? "無題隨機觀測") : "無題隨機觀測");

          return (
            <article key={group.groupId}>
              <div className="records-cooccurrence-group-meta">
                <strong title={displayTitle}>{displayTitle}</strong>
                <span>{formatDateForDisplay(group.observationDate)}　{group.observationTime}</span>
              </div>
              <div className="records-cooccurrence-card-list">
                {group.records.map((record) => {
                  const isMatched = record.normalizedCardName === pair.firstCardName
                    || record.normalizedCardName === pair.secondCardName;
                  return (
                    <span
                      key={record.id}
                      className={isMatched ? "is-matched" : ""}
                      title={`${record.questionOrder}. ${record.cardName}${record.orientationLabel}`}
                    >
                      <b>{record.questionOrder}. {record.cardName}</b>
                      <em className={`records-cooccurrence-ori-tag is-${record.orientation}`}>
                        {record.orientation === "upright" ? "正" : "逆"}
                      </em>
                    </span>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
