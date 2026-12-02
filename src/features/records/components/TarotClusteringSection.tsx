import { useMemo, useState } from "react";
import { loadGeminiApiKey, loadGeminiModel, saveGeminiApiKey } from "../../timeAnalysis/logic/geminiTimeAnalysis";
import {
  buildCooccurrencePairCacheKey,
  getNModelPrimaryConstruct,
  loadCachedCooccurrencePairInterpretation,
  requestGeminiCooccurrencePairInterpretation,
  saveCachedCooccurrencePairInterpretation,
  summarizePairOrientationStats,
  type PairOrientationStats,
} from "../logic/geminiCooccurrencePair";
import { calculateTarotCardClusters } from "../logic/tarotRecordClustering";
import type { ParsedTarotRecord } from "../types/tarotRecord";
import { TarotCooccurrenceGroupDetails, type TarotSelectedPair } from "./TarotCooccurrenceGroupDetails";

const clusterColors = ["#8b5bb7", "#738f45", "#3f82c4", "#d9792b", "#47979a", "#c4628f"];

type PairInterpretationState = {
  open: boolean;
  loading: boolean;
  text: string;
  fromCache: boolean;
  error: string;
  needApiKey: boolean;
};

export function TarotClusteringSection({ records }: { records: ParsedTarotRecord[] }) {
  const [minimumCount, setMinimumCount] = useState(1);
  const [selectedPair, setSelectedPair] = useState<TarotSelectedPair | null>(null);
  const [pairStates, setPairStates] = useState<Record<string, PairInterpretationState>>({});
  const [apiKeyDrafts, setApiKeyDrafts] = useState<Record<string, string>>({});

  const result = useMemo(() => calculateTarotCardClusters(records, minimumCount), [minimumCount, records]);
  const thresholdOptions = useMemo(() => [...new Set([1, 2, 3, 5, result.maxPairCount])]
    .filter((value) => value === 1 || (value > 0 && value <= result.maxPairCount))
    .sort((left, right) => left - right), [result.maxPairCount]);
  const groupedCardCount = result.clusters.reduce((total, cluster) => total + cluster.cards.length, 0);

  const runGeminiForPair = async (params: {
    cacheKey: string;
    firstCardName: string;
    secondCardName: string;
    cooccurrenceCount: number;
    clusterCards: string[];
    orientationStats: PairOrientationStats;
    apiKeyOverride?: string;
    forceRefresh?: boolean;
  }) => {
    const {
      cacheKey,
      firstCardName,
      secondCardName,
      cooccurrenceCount,
      clusterCards,
      orientationStats,
      apiKeyOverride,
      forceRefresh = false,
    } = params;

    if (!forceRefresh) {
      const cached = loadCachedCooccurrencePairInterpretation(cacheKey);
      if (cached) {
        setPairStates((prev) => ({
          ...prev,
          [cacheKey]: {
            open: true,
            loading: false,
            text: cached.text,
            fromCache: true,
            error: "",
            needApiKey: false,
          },
        }));
        return;
      }
    }

    const effectiveKey = (apiKeyOverride ?? loadGeminiApiKey()).trim();
    if (!effectiveKey) {
      setPairStates((prev) => ({
        ...prev,
        [cacheKey]: {
          open: true,
          loading: false,
          text: prev[cacheKey]?.text ?? "",
          fromCache: false,
          error: "",
          needApiKey: true,
        },
      }));
      return;
    }

    if (apiKeyOverride?.trim()) {
      saveGeminiApiKey(effectiveKey);
      setApiKeyDrafts((prev) => ({ ...prev, [cacheKey]: "" }));
    }

    setPairStates((prev) => ({
      ...prev,
      [cacheKey]: {
        open: true,
        loading: true,
        text: prev[cacheKey]?.text ?? "",
        fromCache: false,
        error: "",
        needApiKey: false,
      },
    }));

    try {
      const text = await requestGeminiCooccurrencePairInterpretation(
        {
          firstCardName,
          secondCardName,
          cooccurrenceCount,
          clusterCards,
          orientationStats,
        },
        effectiveKey,
        loadGeminiModel(),
      );
      if (!text) {
        throw new Error("Gemini 回傳內容為空，請稍後再試。");
      }
      saveCachedCooccurrencePairInterpretation(cacheKey, text);
      setPairStates((prev) => ({
        ...prev,
        [cacheKey]: {
          open: true,
          loading: false,
          text,
          fromCache: false,
          error: "",
          needApiKey: false,
        },
      }));
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Gemini 解讀呼叫失敗，請確認金鑰或網路狀態。";
      setPairStates((prev) => ({
        ...prev,
        [cacheKey]: {
          open: true,
          loading: false,
          text: prev[cacheKey]?.text ?? "",
          fromCache: false,
          error: message,
          needApiKey: false,
        },
      }));
    }
  };

  const handleTogglePairGemini = (params: {
    cacheKey: string;
    firstCardName: string;
    secondCardName: string;
    cooccurrenceCount: number;
    clusterCards: string[];
    orientationStats: PairOrientationStats;
  }) => {
    const current = pairStates[params.cacheKey];
    if (current?.open) {
      setPairStates((prev) => ({
        ...prev,
        [params.cacheKey]: { ...current, open: false },
      }));
      return;
    }
    if (current?.text) {
      setPairStates((prev) => ({
        ...prev,
        [params.cacheKey]: { ...current, open: true },
      }));
      return;
    }
    void runGeminiForPair(params);
  };

  const handleCloseDrawer = (cacheKey: string) => {
    setPairStates((prev) => {
      const current = prev[cacheKey];
      if (!current) return prev;
      return { ...prev, [cacheKey]: { ...current, open: false } };
    });
  };

  const handlePromptApiKey = (cacheKey: string) => {
    setPairStates((prev) => {
      const current = prev[cacheKey] ?? {
        open: true,
        loading: false,
        text: "",
        fromCache: false,
        error: "",
        needApiKey: true,
      };
      return {
        ...prev,
        [cacheKey]: { ...current, open: true, needApiKey: true, error: "" },
      };
    });
  };

  return (
    <section className="panel records-clustering-panel" aria-labelledby="records-clustering-title">
      <div className="section-heading records-clustering-heading">
        <div>
          <p className="eyebrow">Clustering</p>
          <h2 id="records-clustering-title">牌卡聚類分析</h2>
          <p>依牌卡在同一五牌題組中的共現連結自動分群，並提供 N 模型構念錨點與 Gemini S0 象徵解讀。</p>
        </div>
        <label className="records-network-threshold">
          <span>最低共現次數</span>
          <select value={minimumCount} onChange={(event) => { setMinimumCount(Number(event.target.value)); setSelectedPair(null); }}>
            {thresholdOptions.map((value) => <option value={value} key={value}>{value} 次以上</option>)}
          </select>
        </label>
      </div>

      <div className="records-clustering-note">
        <strong>如何閱讀</strong>
        <p>同一牌群表示這些牌在目前紀錄中形成較緊密的共現結構，不代表固定牌義、因果關係或心理診斷。樣本增加後，分群可能改變。</p>
      </div>

      <div className="records-clustering-summary" aria-label="聚類分析摘要">
        <span><strong>{result.clusters.length}</strong> 個牌群</span>
        <span><strong>{groupedCardCount}</strong> 張已成群牌卡</span>
        <span><strong>{result.totalGroups}</strong> 組五牌樣本</span>
      </div>

      {result.clusters.length === 0 ? (
        <div className="records-placeholder">
          <strong>目前尚未形成可辨識的牌群</strong>
          <p>{result.totalCards < 2 ? "至少需要一組包含兩張不同牌卡的紀錄。" : "可降低最低共現次數，或累積更多抽牌紀錄後再查看。"}</p>
        </div>
      ) : (
        <div className="records-cluster-grid">
          {result.clusters.map((cluster, index) => {
            const color = clusterColors[index % clusterColors.length];
            const pair = cluster.strongestPair;
            const orientationStats = pair
              ? summarizePairOrientationStats(records, pair.firstCardName, pair.secondCardName)
              : null;
            const cacheKey = pair && orientationStats
              ? buildCooccurrencePairCacheKey(pair.firstCardName, pair.secondCardName, orientationStats)
              : "";
            const pairState = cacheKey ? pairStates[cacheKey] : undefined;
            const hasCached = cacheKey ? Boolean(pairState?.text || loadCachedCooccurrencePairInterpretation(cacheKey)) : false;
            const firstConstruct = pair ? getNModelPrimaryConstruct(pair.firstCardName) : "";
            const secondConstruct = pair ? getNModelPrimaryConstruct(pair.secondCardName) : "";
            const clusterCardNames = cluster.cards.map((card) => card.cardName);

            return (
              <article className="records-cluster-card" key={cluster.id} style={{ borderTopColor: color }}>
                <header>
                  <div>
                    <p className="records-cluster-label" style={{ color }}>牌群 {cluster.id}</p>
                    <strong>{cluster.cards.length} 張牌</strong>
                  </div>
                  <span>群內共現 {cluster.internalWeight} 次</span>
                </header>
                <div className="records-cluster-card-list">
                  {cluster.cards.map((card) => (
                    <span key={card.cardName}>
                      <strong>{card.cardName}</strong>
                      <small>{card.groupCount} 組</small>
                    </span>
                  ))}
                </div>
                {pair && orientationStats ? (
                  <div className={`records-cluster-strongest${pairState?.open ? " is-ai-open" : ""}`}>
                    <div className="records-cluster-strongest-top">
                      <div className="records-cluster-strongest-info">
                        <small>最強共現牌對</small>
                        <div className="records-cluster-strongest-title-row">
                          <strong>{pair.firstCardName} × {pair.secondCardName}</strong>
                          <span>共同出現 {pair.count} 次</span>
                        </div>
                        {firstConstruct || secondConstruct ? (
                          <div className="records-cluster-nmodel-anchor" aria-label="N 模型核心構念">
                            {firstConstruct ? <span className="records-cluster-nmodel-chip">{pair.firstCardName}：{firstConstruct}</span> : null}
                            {firstConstruct && secondConstruct ? <b className="records-cluster-nmodel-x" aria-hidden="true">×</b> : null}
                            {secondConstruct ? <span className="records-cluster-nmodel-chip">{pair.secondCardName}：{secondConstruct}</span> : null}
                          </div>
                        ) : null}
                      </div>
                      <div className="records-cluster-strongest-actions">
                        <button
                          className={`records-cluster-ai-btn${pairState?.open ? " is-active" : ""}`}
                          type="button"
                          disabled={pairState?.loading}
                          aria-expanded={Boolean(pairState?.open)}
                          onClick={() => handleTogglePairGemini({
                            cacheKey,
                            firstCardName: pair.firstCardName,
                            secondCardName: pair.secondCardName,
                            cooccurrenceCount: pair.count,
                            clusterCards: clusterCardNames,
                            orientationStats,
                          })}
                        >
                          {pairState?.loading
                            ? "解讀中…"
                            : pairState?.open
                              ? "✦ 收合解讀"
                              : hasCached
                                ? "✦ 查看解讀"
                                : "✦ Gemini 解讀"}
                        </button>
                        <button
                          className="ghost-button compact-button"
                          type="button"
                          onClick={() => setSelectedPair(pair)}
                        >
                          查看原始題組
                        </button>
                      </div>
                    </div>

                    {pairState?.open ? (
                      <div className="records-cluster-gemini-drawer" aria-live="polite">
                        <div className="records-cluster-gemini-head">
                          <span className="records-cluster-gemini-label">
                            <span>✦ Gemini 共現象徵解讀</span>
                            <em className="records-cluster-s0-tag">S0 象徵描述</em>
                          </span>
                          <div className="records-cluster-gemini-mini-actions">
                            {!pairState.loading && !pairState.needApiKey ? (
                              <button
                                type="button"
                                className="records-cluster-mini-link"
                                onClick={() => void runGeminiForPair({
                                  cacheKey,
                                  firstCardName: pair.firstCardName,
                                  secondCardName: pair.secondCardName,
                                  cooccurrenceCount: pair.count,
                                  clusterCards: clusterCardNames,
                                  orientationStats,
                                  forceRefresh: true,
                                })}
                              >
                                ↻ 重新解讀
                              </button>
                            ) : null}
                            {!pairState.needApiKey ? (
                              <button
                                type="button"
                                className="records-cluster-mini-link"
                                onClick={() => handlePromptApiKey(cacheKey)}
                              >
                                金鑰
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="records-cluster-mini-link"
                              onClick={() => handleCloseDrawer(cacheKey)}
                            >
                              收合
                            </button>
                          </div>
                        </div>

                        {pairState.needApiKey ? (
                          <div className="records-cluster-key-box">
                            <p>請先填入您的 Gemini API Key（與時間分析／無題觀測共用，僅存於本機瀏覽器）：</p>
                            <div className="records-cluster-key-row">
                              <input
                                type="password"
                                placeholder="貼上 Gemini API Key…"
                                value={apiKeyDrafts[cacheKey] ?? ""}
                                onChange={(event) => setApiKeyDrafts((prev) => ({ ...prev, [cacheKey]: event.target.value }))}
                              />
                              <button
                                type="button"
                                className="secondary-button compact-button"
                                disabled={!(apiKeyDrafts[cacheKey] ?? "").trim()}
                                onClick={() => void runGeminiForPair({
                                  cacheKey,
                                  firstCardName: pair.firstCardName,
                                  secondCardName: pair.secondCardName,
                                  cooccurrenceCount: pair.count,
                                  clusterCards: clusterCardNames,
                                  orientationStats,
                                  apiKeyOverride: apiKeyDrafts[cacheKey],
                                  forceRefresh: true,
                                })}
                              >
                                儲存並解讀
                              </button>
                            </div>
                          </div>
                        ) : pairState.loading ? (
                          <p className="records-cluster-gemini-loading">正在結合 N 模型構念與本次正逆位樣本呼叫 Gemini…</p>
                        ) : pairState.error ? (
                          <p className="status-message error records-cluster-gemini-error" role="alert">{pairState.error}</p>
                        ) : (
                          <p className="records-cluster-gemini-text">{pairState.text}</p>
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
                          {pairState.fromCache ? <span>· 本機已快取</span> : null}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {result.ungroupedCards.length > 0 ? (
        <details className="records-cluster-ungrouped">
          <summary>未達成群條件的牌卡（{result.ungroupedCards.length}）</summary>
          <div>{result.ungroupedCards.map((card) => <span key={card.cardName}>{card.cardName} · {card.groupCount} 組</span>)}</div>
        </details>
      ) : null}

      {selectedPair ? <TarotCooccurrenceGroupDetails pair={selectedPair} records={records} onClose={() => setSelectedPair(null)} /> : null}
    </section>
  );
}
