import { useMemo, useState, type KeyboardEvent } from "react";
import { tarotCardCatalog } from "../../../data/tarotCardCatalog";
import { loadGeminiApiKey, loadGeminiModel, saveGeminiApiKey } from "../../timeAnalysis/logic/geminiTimeAnalysis";
import {
  buildNetworkGeminiCacheKey,
  calculateTopPairRandomBaseline,
  loadCachedNetworkInterpretation,
  requestGeminiNetworkInterpretation,
  saveCachedNetworkInterpretation,
  type NetworkGeminiInput,
  type NetworkGeminiPillars,
} from "../logic/geminiCooccurrenceNetwork";
import {
  buildTarotCooccurrenceEdges,
  calculateTarotCooccurrenceMatrix,
} from "../logic/tarotRecordCooccurrence";
import type { ParsedTarotRecord, TarotSuit } from "../types/tarotRecord";
import { TarotCooccurrenceGroupDetails, type TarotSelectedPair } from "./TarotCooccurrenceGroupDetails";

const WIDTH = 860;
const HEIGHT = 560;
const CENTER_X = WIDTH / 2;
const CENTER_Y = HEIGHT / 2;
const RING_RADIUS = 198;

const suitColors: Record<TarotSuit, string> = {
  major: "#b896f2",
  wands: "#e89c5e",
  cups: "#6ea8e5",
  swords: "#67c2c4",
  pentacles: "#94c078",
};

const suitLabels: Record<TarotSuit, string> = {
  major: "大阿爾克那",
  wands: "權杖",
  cups: "聖杯",
  swords: "寶劍",
  pentacles: "星幣",
};

const cardSuit = new Map(tarotCardCatalog.map((card) => [card.name, card.suit]));

type NetworkNode = {
  cardName: string;
  groupCount: number;
  x: number;
  y: number;
  radius: number;
  color: string;
  rank: number;
};

function buildNetworkNodes(cards: ReturnType<typeof calculateTarotCooccurrenceMatrix>["cards"]): NetworkNode[] {
  const maxCount = Math.max(...cards.map((card) => card.groupCount), 1);
  const total = Math.max(cards.length, 1);
  return cards.map((card, index) => {
    const ratio = card.groupCount / maxCount;
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / total;
    const suit = cardSuit.get(card.cardName) ?? "major";
    return {
      ...card,
      x: CENTER_X + Math.cos(angle) * RING_RADIUS,
      y: CENTER_Y + Math.sin(angle) * RING_RADIUS,
      radius: index === 0 ? 40 : Math.round(31 + ratio * 6),
      color: suitColors[suit],
      rank: index + 1,
    };
  });
}

function computeChordCurve(
  source: NetworkNode,
  target: NetworkNode,
): { path: string; cx: number; cy: number } {
  const mx = (source.x + target.x) / 2;
  const my = (source.y + target.y) / 2;
  const distFromCenter = Math.hypot(mx - CENTER_X, my - CENTER_Y);

  let cx: number;
  let cy: number;
  if (distFromCenter < 10) {
    // Opposite nodes across diameter: apply a gentle perpendicular bend so chords never collapse onto center.
    const dx = target.x - source.x;
    const dy = target.y - source.y;
    const len = Math.max(Math.hypot(dx, dy), 1);
    cx = CENTER_X + (-dy / len) * 26;
    cy = CENTER_Y + (dx / len) * 26;
  } else {
    const pull = 0.64;
    cx = mx + (CENTER_X - mx) * pull;
    cy = my + (CENTER_Y - my) * pull;
  }

  return {
    path: `M ${source.x.toFixed(1)} ${source.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${target.x.toFixed(1)} ${target.y.toFixed(1)}`,
    cx,
    cy,
  };
}

function pointOnQuadratic(
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  t: number,
): { x: number; y: number } {
  const oneMinusT = 1 - t;
  return {
    x: oneMinusT * oneMinusT * x1 + 2 * oneMinusT * t * cx + t * t * x2,
    y: oneMinusT * oneMinusT * y1 + 2 * oneMinusT * t * cy + t * t * y2,
  };
}

export function TarotCooccurrenceNetworkSection({
  records,
  minimumCount,
  onMinimumCountChange,
}: {
  records: ParsedTarotRecord[];
  minimumCount: number;
  onMinimumCountChange: (value: number) => void;
}) {
  const matrix = useMemo(() => calculateTarotCooccurrenceMatrix(records, 8), [records]);
  const [selectedPair, setSelectedPair] = useState<TarotSelectedPair | null>(null);
  const [lockedFocusCard, setLockedFocusCard] = useState<string | null>(null);
  const [hoveredCard, setHoveredCard] = useState<string | null>(null);
  const [showAllCounts, setShowAllCounts] = useState(false);
  const [geminiStates, setGeminiStates] = useState<Record<string, {
    open: boolean;
    loading: boolean;
    pillars: NetworkGeminiPillars | null;
    fromCache: boolean;
    error: string;
    needApiKey: boolean;
  }>>({});
  const [apiKeyDraft, setApiKeyDraft] = useState("");

  const nodes = useMemo(() => buildNetworkNodes(matrix.cards), [matrix.cards]);
  const edges = useMemo(() => buildTarotCooccurrenceEdges(matrix, minimumCount), [matrix, minimumCount]);
  const thresholdOptions = useMemo(() => [...new Set([1, 2, 3, 5, minimumCount, matrix.maxCount])]
    .filter((value) => value === 1 || (value > 0 && value <= matrix.maxCount))
    .sort((left, right) => left - right), [matrix.maxCount, minimumCount]);

  const activeFocusCard = lockedFocusCard ?? hoveredCard;
  const randomBaseline = useMemo(
    () => calculateTopPairRandomBaseline(matrix.cards, matrix.totalGroups),
    [matrix.cards, matrix.totalGroups],
  );

  const networkGeminiInput = useMemo<NetworkGeminiInput>(() => {
    const mode = lockedFocusCard ? "focus" : "global";
    const relevantEdges = edges
      .map((edge) => ({
        firstCardName: matrix.cards[edge.sourceIndex]?.cardName ?? "",
        secondCardName: matrix.cards[edge.targetIndex]?.cardName ?? "",
        count: edge.count,
      }))
      .filter((edge) => {
        if (!edge.firstCardName || !edge.secondCardName) return false;
        if (!lockedFocusCard) return true;
        return edge.firstCardName === lockedFocusCard || edge.secondCardName === lockedFocusCard;
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    return {
      mode,
      focusCardName: lockedFocusCard ?? undefined,
      totalGroups: matrix.totalGroups,
      minimumCount,
      topCards: matrix.cards,
      topEdges: relevantEdges,
      randomBaseline,
    };
  }, [edges, lockedFocusCard, matrix.cards, matrix.totalGroups, minimumCount, randomBaseline]);

  const networkCacheKey = useMemo(() => buildNetworkGeminiCacheKey(networkGeminiInput), [networkGeminiInput]);
  const currentGemini = geminiStates[networkCacheKey];
  const hasNetworkCache = Boolean(currentGemini?.pillars || loadCachedNetworkInterpretation(networkCacheKey));

  const runNetworkGemini = async (options?: { apiKeyOverride?: string; forceRefresh?: boolean }) => {
    const key = networkCacheKey;
    const forceRefresh = options?.forceRefresh ?? false;

    if (!forceRefresh) {
      const cached = loadCachedNetworkInterpretation(key);
      if (cached) {
        setGeminiStates((prev) => ({
          ...prev,
          [key]: {
            open: true,
            loading: false,
            pillars: cached.pillars,
            fromCache: true,
            error: "",
            needApiKey: false,
          },
        }));
        return;
      }
    }

    const effectiveKey = (options?.apiKeyOverride ?? loadGeminiApiKey()).trim();
    if (!effectiveKey) {
      setGeminiStates((prev) => ({
        ...prev,
        [key]: {
          open: true,
          loading: false,
          pillars: prev[key]?.pillars ?? null,
          fromCache: false,
          error: "",
          needApiKey: true,
        },
      }));
      return;
    }

    if (options?.apiKeyOverride?.trim()) {
      saveGeminiApiKey(effectiveKey);
      setApiKeyDraft("");
    }

    setGeminiStates((prev) => ({
      ...prev,
      [key]: {
        open: true,
        loading: true,
        pillars: prev[key]?.pillars ?? null,
        fromCache: false,
        error: "",
        needApiKey: false,
      },
    }));

    try {
      const pillars = await requestGeminiNetworkInterpretation(
        networkGeminiInput,
        effectiveKey,
        loadGeminiModel(),
      );
      saveCachedNetworkInterpretation(key, pillars);
      setGeminiStates((prev) => ({
        ...prev,
        [key]: {
          open: true,
          loading: false,
          pillars,
          fromCache: false,
          error: "",
          needApiKey: false,
        },
      }));
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Gemini 星圖解讀呼叫失敗，請稍後再試。";
      setGeminiStates((prev) => ({
        ...prev,
        [key]: {
          open: true,
          loading: false,
          pillars: prev[key]?.pillars ?? null,
          fromCache: false,
          error: message,
          needApiKey: false,
        },
      }));
    }
  };

  const handleToggleNetworkGemini = () => {
    if (currentGemini?.open) {
      setGeminiStates((prev) => ({
        ...prev,
        [networkCacheKey]: { ...currentGemini, open: false },
      }));
      return;
    }
    if (currentGemini?.pillars) {
      setGeminiStates((prev) => ({
        ...prev,
        [networkCacheKey]: { ...currentGemini, open: true },
      }));
      return;
    }
    void runNetworkGemini();
  };

  const geminiButtonLabel = currentGemini?.loading
    ? "星圖解讀中…"
    : lockedFocusCard
      ? currentGemini?.open
        ? `✦ 收合「${lockedFocusCard}」解讀`
        : `✦ 解讀「${lockedFocusCard}」星軌`
      : currentGemini?.open
        ? "✦ 收合星圖解讀"
        : hasNetworkCache
          ? "✦ 查看星圖解讀"
          : "✦ Gemini 星圖解讀";

  const strongThreshold = useMemo(() => {
    if (edges.length === 0) return 1;
    const sortedCounts = [...edges].map((edge) => edge.count).sort((a, b) => b - a);
    const fourthCount = sortedCounts[Math.min(3, sortedCounts.length - 1)] ?? 1;
    return Math.max(fourthCount, Math.min(3, matrix.maxCount));
  }, [edges, matrix.maxCount]);

  const connectedToFocus = useMemo(() => {
    if (!activeFocusCard) return new Set<string>();
    const set = new Set<string>([activeFocusCard]);
    for (const edge of edges) {
      const sourceName = matrix.cards[edge.sourceIndex]?.cardName;
      const targetName = matrix.cards[edge.targetIndex]?.cardName;
      if (sourceName === activeFocusCard && targetName) set.add(targetName);
      if (targetName === activeFocusCard && sourceName) set.add(sourceName);
    }
    return set;
  }, [activeFocusCard, edges, matrix.cards]);

  const focusedEdgeCount = useMemo(() => {
    if (!activeFocusCard) return 0;
    return edges.filter((edge) => {
      const sourceName = matrix.cards[edge.sourceIndex]?.cardName;
      const targetName = matrix.cards[edge.targetIndex]?.cardName;
      return sourceName === activeFocusCard || targetName === activeFocusCard;
    }).length;
  }, [activeFocusCard, edges, matrix.cards]);

  const selectPair = (sourceIndex: number, targetIndex: number) => {
    setSelectedPair({
      firstCardName: matrix.cards[sourceIndex].cardName,
      secondCardName: matrix.cards[targetIndex].cardName,
    });
  };

  const handleEdgeKeyDown = (event: KeyboardEvent<SVGGElement>, sourceIndex: number, targetIndex: number) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    selectPair(sourceIndex, targetIndex);
  };

  const toggleNodeFocus = (cardName: string) => {
    setLockedFocusCard((current) => (current === cardName ? null : cardName));
  };

  const handleNodeKeyDown = (event: KeyboardEvent<SVGGElement>, cardName: string) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    toggleNodeFocus(cardName);
  };

  return (
    <section className="panel records-network-panel" aria-labelledby="records-network-title">
      <div className="section-heading records-network-heading">
        <div>
          <p className="eyebrow">Constellation Network</p>
          <h2 id="records-network-title">牌卡共現星環網絡圖</h2>
          <p>8 張高頻牌沿星環排列；點擊任一顆星可鎖定單星焦點，點擊弧線可看牌對解讀與原始題組。</p>
        </div>
        <div className="records-network-controls">
          {nodes.length >= 2 ? (
            <button
              className={`records-cluster-ai-btn records-network-ai-btn${currentGemini?.open ? " is-active" : ""}`}
              type="button"
              disabled={currentGemini?.loading}
              aria-expanded={Boolean(currentGemini?.open)}
              onClick={handleToggleNetworkGemini}
            >
              {geminiButtonLabel}
            </button>
          ) : null}
          <button
            className="ghost-button compact-button"
            type="button"
            aria-pressed={showAllCounts}
            onClick={() => setShowAllCounts((current) => !current)}
          >
            {showAllCounts ? "僅強線數字" : "全部數字"}
          </button>
          <label className="records-network-threshold">
            <span>門檻</span>
            <select
              aria-label="最低共現次數"
              value={minimumCount}
              onChange={(event) => { onMinimumCountChange(Number(event.target.value)); setSelectedPair(null); }}
            >
              {thresholdOptions.map((value) => <option value={value} key={value}>{value} 次以上</option>)}
            </select>
          </label>
        </div>
      </div>

      {nodes.length < 2 ? (
        <div className="records-placeholder"><strong>資料不足，尚無法建立共現網絡</strong><p>至少需要一組包含兩張不同牌卡的紀錄。</p></div>
      ) : (
        <>
          {currentGemini?.open ? (
            <div className="records-network-gemini-card" aria-live="polite">
              <div className="records-network-gemini-head">
                <div className="records-network-gemini-title">
                  <strong>
                    {lockedFocusCard
                      ? `✦ Gemini 單星樞紐解讀：「${lockedFocusCard}」關聯星軌`
                      : `✦ Gemini 星環全局解讀（Top ${nodes.length} · ${matrix.totalGroups} 組）`}
                  </strong>
                  <span className="records-cluster-s0-tag">S0 象徵描述</span>
                  <span className="records-network-baseline-tag">隨機基準 ≈ {randomBaseline.toFixed(1)} 次</span>
                </div>
                <div className="records-cluster-gemini-mini-actions">
                  {!currentGemini.loading && !currentGemini.needApiKey ? (
                    <button
                      type="button"
                      className="records-cluster-mini-link"
                      onClick={() => void runNetworkGemini({ forceRefresh: true })}
                    >
                      ↻ 重新解讀
                    </button>
                  ) : null}
                  {!currentGemini.needApiKey ? (
                    <button
                      type="button"
                      className="records-cluster-mini-link"
                      onClick={() => setGeminiStates((prev) => ({
                        ...prev,
                        [networkCacheKey]: { ...currentGemini, needApiKey: true, error: "" },
                      }))}
                    >
                      金鑰
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="records-cluster-mini-link"
                    onClick={() => setGeminiStates((prev) => ({
                      ...prev,
                      [networkCacheKey]: { ...currentGemini, open: false },
                    }))}
                  >
                    收合
                  </button>
                </div>
              </div>

              {currentGemini.needApiKey ? (
                <div className="records-cluster-key-box">
                  <p>請先填入您的 Gemini API Key（與時間分析／無題觀測／聚類解讀共用，僅存於本機瀏覽器）：</p>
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
                      onClick={() => void runNetworkGemini({ apiKeyOverride: apiKeyDraft, forceRefresh: true })}
                    >
                      儲存並解讀
                    </button>
                  </div>
                </div>
              ) : currentGemini.loading ? (
                <p className="records-cluster-gemini-loading">
                  {lockedFocusCard
                    ? `正在結合「${lockedFocusCard}」的 N 模型構念與相鄰星軌呼叫 Gemini…`
                    : "正在結合 Top 8 N 模型構念、最粗星軌與隨機期望基準呼叫 Gemini…"}
                </p>
              ) : currentGemini.error ? (
                <p className="status-message error records-cluster-gemini-error" role="alert">{currentGemini.error}</p>
              ) : currentGemini.pillars ? (
                <div className="records-network-pillars-grid">
                  <article className="records-network-pillar">
                    <span>{lockedFocusCard ? "① 樞紐核心定位" : "① 主角與元素重心"}</span>
                    <p>{currentGemini.pillars.focusAndElements}</p>
                  </article>
                  <article className="records-network-pillar">
                    <span>{lockedFocusCard ? "② 主要相鄰搭檔" : "② 核心星軌張力"}</span>
                    <p>{currentGemini.pillars.coreTensions}</p>
                  </article>
                  <article className="records-network-pillar">
                    <span>{lockedFocusCard ? "③ 進一步核對建議" : "③ 樣本判讀提醒"}</span>
                    <p>{currentGemini.pillars.sampleReminder}</p>
                  </article>
                </div>
              ) : null}

              <div className="records-network-gemini-foot">
                <span>
                  {lockedFocusCard
                    ? `聚焦「${lockedFocusCard}」相鄰 ${networkGeminiInput.topEdges.length} 條星軌`
                    : `已帶入 Top ${nodes.length} N 模型構念與最粗 ${networkGeminiInput.topEdges.length} 條星軌`}
                  {currentGemini.fromCache ? " · 本機已快取" : ""}
                </span>
                <span>遵循 C 模型 V01–V09 護欄（僅描述象徵結構）</span>
              </div>
            </div>
          ) : null}

          <div className="records-network-canvas-scroll">
            <svg
              className="records-network-canvas records-constellation-canvas"
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              role="img"
              aria-labelledby="records-network-svg-title records-network-svg-description"
              onClick={(event) => {
                if (event.target === event.currentTarget) setLockedFocusCard(null);
              }}
            >
              <title id="records-network-svg-title">Top 8 牌卡共現星環網絡圖</title>
              <desc id="records-network-svg-description">Top 8 牌卡依頻率沿圓環排列，以貝茲弧線呈現共現強度，點擊節點可聚焦單張牌卡關係。</desc>

              <defs>
                <radialGradient id="constellation-node-fill" cx="35%" cy="30%" r="70%">
                  <stop offset="0%" stopColor="#233052" />
                  <stop offset="100%" stopColor="#101628" />
                </radialGradient>
                <radialGradient id="constellation-bg-glow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#dbb977" stopOpacity="0.09" />
                  <stop offset="65%" stopColor="#2b3d6e" stopOpacity="0.06" />
                  <stop offset="100%" stopColor="#0c111e" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Subtle Astrolabe Background Guides */}
              <circle cx={CENTER_X} cy={CENTER_Y} r={RING_RADIUS + 42} fill="url(#constellation-bg-glow)" pointerEvents="none" />
              <circle className="constellation-orbit-ring" cx={CENTER_X} cy={CENTER_Y} r={RING_RADIUS} fill="none" pointerEvents="none" />
              <circle className="constellation-inner-ring" cx={CENTER_X} cy={CENTER_Y} r={74} fill="none" pointerEvents="none" />
              <text className="constellation-center-star" x={CENTER_X} y={CENTER_Y + 6} textAnchor="middle" pointerEvents="none">✦</text>

              {/* Edges — weak edges rendered first, strong/focused edges on top */}
              {[...edges]
                .sort((a, b) => a.count - b.count)
                .map((edge) => {
                  const source = nodes[edge.sourceIndex];
                  const target = nodes[edge.targetIndex];
                  const ratio = edge.count / Math.max(matrix.maxCount, 1);
                  const isStrong = edge.count >= strongThreshold;
                  const isSelected = selectedPair !== null && (
                    (selectedPair.firstCardName === source.cardName && selectedPair.secondCardName === target.cardName)
                    || (selectedPair.firstCardName === target.cardName && selectedPair.secondCardName === source.cardName)
                  );
                  const touchesFocus = activeFocusCard !== null
                    && (source.cardName === activeFocusCard || target.cardName === activeFocusCard);
                  const isDimmed = activeFocusCard !== null && !touchesFocus && !isSelected;

                  const { path, cx, cy } = computeChordCurve(source, target);
                  const labelT = touchesFocus
                    ? (source.cardName === activeFocusCard ? 0.68 : 0.32)
                    : 0.5;
                  const labelPoint = pointOnQuadratic(source.x, source.y, cx, cy, target.x, target.y, labelT);
                  const showLabel = isSelected || touchesFocus || showAllCounts || (!activeFocusCard && isStrong);

                  const strokeWidth = isSelected
                    ? 4.2
                    : touchesFocus
                      ? 1.8 + ratio * 3.4
                      : isStrong
                        ? 1.8 + ratio * 3.2
                        : 1.1 + ratio * 0.9;
                  const opacity = isDimmed
                    ? 0.08
                    : isSelected
                      ? 0.98
                      : touchesFocus
                        ? 0.68 + ratio * 0.3
                        : isStrong
                          ? 0.55 + ratio * 0.38
                          : 0.16 + ratio * 0.18;

                  return (
                    <g
                      className={`records-network-edge ${isStrong ? "is-strong" : "is-subtle"} ${touchesFocus ? "is-focused" : ""} ${isSelected ? "is-selected" : ""} ${isDimmed ? "is-dimmed" : ""}`}
                      key={`${source.cardName}-${target.cardName}`}
                      role="button"
                      tabIndex={0}
                      aria-label={`${source.cardName}與${target.cardName}共現${edge.count}次，查看原始題組`}
                      onClick={() => selectPair(edge.sourceIndex, edge.targetIndex)}
                      onKeyDown={(event) => handleEdgeKeyDown(event, edge.sourceIndex, edge.targetIndex)}
                    >
                      <title>{source.cardName} × {target.cardName}：{edge.count} 次（點擊查看原始題組）</title>
                      <path className="records-network-edge-line" d={path} fill="none" style={{ strokeWidth, opacity }} />
                      <path className="records-network-edge-hit" d={path} fill="none" />
                      {showLabel ? (
                        <g className="records-network-edge-pill" transform={`translate(${labelPoint.x.toFixed(1)} ${labelPoint.y.toFixed(1)})`}>
                          <rect x="-12" y="-10" width="24" height="20" rx="10" />
                          <text className="records-network-edge-label" x="0" y="4" textAnchor="middle">{edge.count}</text>
                        </g>
                      ) : null}
                    </g>
                  );
                })}

              {/* Constellation Nodes */}
              {nodes.map((node, index) => {
                const isFocused = activeFocusCard === node.cardName;
                const isConnected = activeFocusCard === null || connectedToFocus.has(node.cardName);
                const isTopRank = index === 0;
                return (
                  <g
                    className={`records-network-node constellation-node ${isTopRank ? "is-center" : ""} ${isFocused ? "is-focused" : ""} ${!isConnected ? "is-dimmed" : ""}`}
                    key={node.cardName}
                    transform={`translate(${node.x.toFixed(1)} ${node.y.toFixed(1)})`}
                    role="button"
                    tabIndex={0}
                    aria-pressed={lockedFocusCard === node.cardName}
                    aria-label={`${node.cardName}，出現在 ${node.groupCount} 組，點擊聚焦關聯連線`}
                    onMouseEnter={() => setHoveredCard(node.cardName)}
                    onMouseLeave={() => setHoveredCard((current) => (current === node.cardName ? null : current))}
                    onClick={(event) => {
                      event.stopPropagation();
                      toggleNodeFocus(node.cardName);
                    }}
                    onKeyDown={(event) => handleNodeKeyDown(event, node.cardName)}
                  >
                    {isTopRank || isFocused ? (
                      <circle className="constellation-node-halo" r={node.radius + 6} fill="none" stroke={isFocused ? "#f0d49b" : node.color} />
                    ) : null}
                    <circle r={node.radius} fill="url(#constellation-node-fill)" stroke={node.color} strokeWidth={isFocused ? 2.8 : 2} />
                    <circle r={node.radius - 5} fill="none" stroke={node.color} strokeOpacity="0.28" strokeWidth="1" />
                    <text textAnchor="middle">
                      <tspan className="constellation-node-name" x="0" y="-2">{node.cardName}</tspan>
                      <tspan className="records-network-node-count" x="0" y="15">{node.groupCount} 組</tspan>
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="records-network-footer">
            <div className="records-network-suit-legend" aria-label="節點花色圖例">
              {(Object.keys(suitLabels) as TarotSuit[]).map((suit) => <span key={suit}><i style={{ background: suitColors[suit] }} />{suitLabels[suit]}</span>)}
            </div>
            <div className="records-network-footer-meta">
              {activeFocusCard ? (
                <span className="constellation-focus-chip">
                  聚焦：<strong>{activeFocusCard}</strong>（{focusedEdgeCount} 條連線）
                  {lockedFocusCard ? (
                    <button type="button" onClick={() => setLockedFocusCard(null)}>清除</button>
                  ) : null}
                </span>
              ) : (
                <small>共 {edges.length} 條連線 · 點擊節點聚焦單牌，點擊弧線查看牌對解讀與原始題組</small>
              )}
            </div>
          </div>
        </>
      )}

      {selectedPair ? <TarotCooccurrenceGroupDetails pair={selectedPair} records={records} onClose={() => setSelectedPair(null)} /> : null}
    </section>
  );
}
