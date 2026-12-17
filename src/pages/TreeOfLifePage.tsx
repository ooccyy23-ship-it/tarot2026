import { useMemo, useRef, useState } from "react";
import {
  SEPHIRAH_BY_ID,
  SEPHIROTH_LIST,
  THOTH_PATHS,
  THOTH_SUIT_META,
  type SephirahId,
  type ThothSuitKey,
} from "../features/treeOfLife/data/thothKabbalahMap";
import treeOfLifeBgUrl from "../assets/tree-of-life-bg.jpg";
import {
  TREE_BACKDROP_BOUNDS,
  TREE_BACKDROP_DEFS_SVG,
} from "../features/treeOfLife/data/treeOfLifeBackdropSvg";
import {
  downloadTreeOfLifePng,
  type CourtDisplayMode,
} from "../features/treeOfLife/logic/exportTreeOfLifePng";
import {
  parseTreeOfLifeInput,
  type TreeOfLifeMappedCard,
} from "../features/treeOfLife/logic/parseTreeOfLifeInput";

const SAMPLE_GROUP_TEXT = `【題組】愛情與人生幸福的價值整合研究
日期時間：2026/12/14 18:41｜編號：GRP-20261214-1841

01. （STATE）｜在我的人生幸福價值排序中，伴侶關係目前具有什麼樣的象徵性位置？
   → 聖杯皇后
02. （STATE）｜除了伴侶給予的愛與陪伴，我自身生活中能夠提供幸福感的資源？
   → 隱者
03. （OBSTACLE）｜當伴侶關係的期待與其他人生目標發生競合時，哪些內在因素影響資源分配？
   → 權杖3
04. （CONDITION）｜我需要具備什麼樣的內在條件，才能建立適合自己的優先順序？
   → 皇帝
05. （VERIFY）｜哪些可持續記錄的生活決策，有助於辨識我是否按幸福價值排序生活？
   → 太陽`;

const SUIT_COLOR: Record<ThothSuitKey, string> = {
  major: "#fde68a",
  wands: "#ff7a59",
  cups: "#60a5fa",
  swords: "#cbd5e1",
  pentacles: "#4ade80",
};

export function TreeOfLifePage() {
  const [rawInput, setRawInput] = useState("");
  const [courtMode, setCourtMode] = useState<CourtDisplayMode>("node");
  const [inputExpanded, setInputExpanded] = useState(true);
  const [savingPng, setSavingPng] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const analysis = useMemo(
    () => (rawInput.trim() ? parseTreeOfLifeInput(rawInput) : null),
    [rawInput],
  );

  const hasCards = Boolean(analysis && analysis.cards.length > 0);

  const handlePasteClipboard = async () => {
    setError("");
    setNotice("");
    try {
      if (!navigator.clipboard?.readText) {
        setError("目前瀏覽器不支援一鍵讀取剪貼簿，請於下方輸入框按 Ctrl+V 貼上。");
        setInputExpanded(true);
        textareaRef.current?.focus();
        return;
      }
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setError("剪貼簿目前沒有文字內容。");
        return;
      }
      setRawInput(clip);
      const parsed = parseTreeOfLifeInput(clip);
      if (parsed.cards.length > 0) {
        setInputExpanded(false);
        setNotice(`已辨識 ${parsed.cards.length} 張牌並轉換為托特生命之樹地圖。`);
      } else {
        setInputExpanded(true);
        setError("未在貼上文字中辨識到有效塔羅牌名，請確認格式後重試。");
      }
    } catch {
      setError("瀏覽器未授權直接讀取剪貼簿，請於下方輸入框按 Ctrl+V 貼上。");
      setInputExpanded(true);
      textareaRef.current?.focus();
    }
  };

  const handleLoadSample = () => {
    setError("");
    setRawInput(SAMPLE_GROUP_TEXT);
    setInputExpanded(false);
    setNotice("已載入示範 5 牌題組（可點擊「📋 貼上剪貼簿」換成你的題組）。");
  };

  const handleExportPng = async () => {
    if (!analysis || analysis.cards.length === 0 || savingPng) return;
    setSavingPng(true);
    setError("");
    try {
      await downloadTreeOfLifePng(analysis, courtMode);
      setNotice("已下載高解析生命之樹完整研究圖卡（PNG）。");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "匯出圖片失敗，請稍後再試。");
    } finally {
      setSavingPng(false);
    }
  };

  // Precompute SVG placement maps
  const svgMaps = useMemo(() => {
    const activePathsByNum = new Map<number, TreeOfLifeMappedCard[]>();
    const nodeCardsBySeph = new Map<SephirahId, TreeOfLifeMappedCard[]>();
    const sideCourtCards: TreeOfLifeMappedCard[] = [];
    const activeEndpoints = new Set<SephirahId>(analysis?.activeEndpointSephiroth ?? []);

    if (analysis) {
      for (const card of analysis.cards) {
        if (card.kind === "major" && card.path) {
          const list = activePathsByNum.get(card.path.pathNumber) ?? [];
          list.push(card);
          activePathsByNum.set(card.path.pathNumber, list);
        } else if (card.sephirahId) {
          if (card.kind === "court" && courtMode === "side") {
            sideCourtCards.push(card);
            activeEndpoints.add(card.sephirahId);
          } else {
            const list = nodeCardsBySeph.get(card.sephirahId) ?? [];
            list.push(card);
            nodeCardsBySeph.set(card.sephirahId, list);
          }
        }
      }
    }
    return { activePathsByNum, nodeCardsBySeph, sideCourtCards, activeEndpoints };
  }, [analysis, courtMode]);

  const nodeTotal = Math.max(
    1,
    (analysis?.pillarCounts.severity ?? 0)
      + (analysis?.pillarCounts.middle ?? 0)
      + (analysis?.pillarCounts.mercy ?? 0),
  );
  const fmtPosList = (positions: number[]) =>
    positions.length > 0 ? `（${positions.map((n) => String(n).padStart(2, "0")).join("、")}）` : "";

  return (
    <main className="content-page records-page tree-page">
      <div className="tree-topbar">
        <div>
          <h1>卡巴拉生命之樹</h1>
          <p className="tree-topbar-sub">
            貼上偉特或托特題組文字即可自動轉譯為托特塔羅（Crowley 標準），即時呈現 10 質點 × 22 路徑結構圖並另存完整圖卡。
          </p>
        </div>
        <div className="tree-topbar-controls">
          <div className="tree-mode-seg" role="group" aria-label="宮廷牌呈現模式">
            <button
              type="button"
              className={courtMode === "node" ? "is-active" : ""}
              onClick={() => setCourtMode("node")}
            >
              宮廷牌：質點落點
            </button>
            <button
              type="button"
              className={courtMode === "side" ? "is-active" : ""}
              onClick={() => setCourtMode("side")}
            >
              宮廷牌：側欄虛線連線
            </button>
          </div>
          <button
            type="button"
            className="tree-save-png-btn"
            disabled={!hasCards || savingPng}
            onClick={() => void handleExportPng()}
          >
            {savingPng ? "產生圖卡中…" : "⬇ 另存完整圖卡 (PNG)"}
          </button>
        </div>
      </div>

      {error ? <p className="status-message error" role="alert">{error}</p> : null}
      {notice ? <p className="status-message success" role="status">{notice}</p> : null}

      <section className="panel tree-input-panel" aria-label="貼上題組文字">
        <div className="tree-input-head">
          <div className="tree-input-status">
            {hasCards && analysis ? (
              <>
                <span className="tree-status-pill is-ok">✓ 已辨識 {analysis.cards.length} 張牌</span>
                <span className="tree-status-note">
                  {analysis.detectedSourceSystem === "waite"
                    ? "已自動將偉特牌名轉譯為托特塔羅標準名稱"
                    : "已採用托特塔羅標準對應"}
                </span>
              </>
            ) : (
              <span className="tree-status-note">支援直接貼上抽牌資料庫「複製｜托特」或「複製｜偉特」文字，或逐行輸入牌名</span>
            )}
          </div>
          <div className="tree-input-actions">
            <button type="button" className="import-paste-btn" onClick={() => void handlePasteClipboard()}>
              📋 貼上剪貼簿
            </button>
            <button type="button" className="ghost-button compact-button" onClick={handleLoadSample}>
              載入範例
            </button>
            {hasCards ? (
              <button
                type="button"
                className="ghost-button compact-button"
                onClick={() => setInputExpanded((v) => !v)}
              >
                {inputExpanded ? "收合文字框" : "編輯原文"}
              </button>
            ) : null}
            {rawInput.trim() ? (
              <button
                type="button"
                className="ghost-button compact-button"
                onClick={() => {
                  setRawInput("");
                  setNotice("");
                  setError("");
                  setInputExpanded(true);
                }}
              >
                清空
              </button>
            ) : null}
          </div>
        </div>

        {inputExpanded || !hasCards ? (
          <textarea
            ref={textareaRef}
            className="tree-input-textarea"
            value={rawInput}
            placeholder="請貼上題組文字（例如從抽牌資料庫點「複製｜托特」或「複製｜偉特」後直接貼上）……"
            onChange={(event) => {
              setRawInput(event.target.value);
              setError("");
              setNotice("");
            }}
          />
        ) : null}
      </section>

      {hasCards && analysis ? (
        <section className="tree-research-card" aria-label="生命之樹完整研究圖卡">
          <div className="tree-research-head">
            <div>
              <p className="tree-research-eyebrow">✦ TREE OF LIFE · CROWLEY THOTH MAPPING</p>
              <h2>{analysis.title}</h2>
              <p className="tree-research-meta">
                {analysis.dateTimeLabel ? `${analysis.dateTimeLabel} · ` : ""}
                {analysis.groupId ? `${analysis.groupId} · ` : ""}
                托特標準（VIII 調節 / XI 慾望 / IV 皇帝 P28 / XVII 星星 P15）·{" "}
                {courtMode === "node" ? "宮廷牌：質點落點" : "宮廷牌：側欄虛線連線"}
              </p>
            </div>
          </div>

          <div className="tree-research-grid">
            {/* LEFT: SVG TREE OF LIFE */}
            <div className="tree-svg-stage">
              <svg
                className="tree-svg"
                viewBox={courtMode === "side" && svgMaps.sideCourtCards.length > 0 ? "0 0 635 660" : "0 0 560 660"}
                xmlns="http://www.w3.org/2000/svg"
                role="img"
                aria-label="卡巴拉生命之樹互動結構圖"
              >
                <defs dangerouslySetInnerHTML={{ __html: TREE_BACKDROP_DEFS_SVG }} />

                {/* Custom Midnight Botanical Tree of Life Backdrop */}
                <g clipPath="url(#tolBgClip)">
                  <rect
                    x={TREE_BACKDROP_BOUNDS.x}
                    y={TREE_BACKDROP_BOUNDS.y}
                    width={TREE_BACKDROP_BOUNDS.width}
                    height={TREE_BACKDROP_BOUNDS.height}
                    fill="#060c18"
                  />
                  <image
                    href={treeOfLifeBgUrl}
                    x={TREE_BACKDROP_BOUNDS.x}
                    y={TREE_BACKDROP_BOUNDS.y}
                    width={TREE_BACKDROP_BOUNDS.width}
                    height={TREE_BACKDROP_BOUNDS.height}
                    preserveAspectRatio="xMidYMid slice"
                    opacity="0.84"
                  />
                  <rect
                    x={TREE_BACKDROP_BOUNDS.x}
                    y={TREE_BACKDROP_BOUNDS.y}
                    width={TREE_BACKDROP_BOUNDS.width}
                    height={TREE_BACKDROP_BOUNDS.height}
                    fill="url(#tolBgVignette)"
                  />
                </g>
                <rect
                  x={TREE_BACKDROP_BOUNDS.x}
                  y={TREE_BACKDROP_BOUNDS.y}
                  width={TREE_BACKDROP_BOUNDS.width}
                  height={TREE_BACKDROP_BOUNDS.height}
                  rx={TREE_BACKDROP_BOUNDS.rx}
                  fill="none"
                  stroke="rgba(214,180,108,0.28)"
                  strokeWidth="1"
                />

                <text x="116" y="28" textAnchor="middle" fill="#fda4af" fontSize="11" fontWeight="700">嚴厲柱 · 界線結構</text>
                <text x="280" y="26" textAnchor="middle" fill="#fde68a" fontSize="11" fontWeight="700">平衡柱 · 核心落地</text>
                <text x="444" y="28" textAnchor="middle" fill="#7dd3fc" fontSize="11" fontWeight="700">慈悲柱 · 擴展流動</text>

                {/* 22 Base Paths (Golden Hairlines) */}
                <g stroke="rgba(253,230,138,0.28)" strokeWidth="1.4">
                  {THOTH_PATHS.map((p) => {
                    const a = SEPHIRAH_BY_ID[p.from];
                    const b = SEPHIRAH_BY_ID[p.to];
                    return (
                      <line key={p.pathNumber} x1={a.cx} y1={a.cy} x2={b.cx} y2={b.cy}>
                        <title>{`路徑 ${p.pathNumber}（${p.hebrewLetter}）· ${p.roman} ${p.thothZh}（${p.thothEn}）：${a.id} ${a.zhName} ↔ ${b.id} ${b.zhName}`}</title>
                      </line>
                    );
                  })}
                </g>

                {/* Active Major Arcana Paths (3-Layer Luminous Energy Beams) */}
                {[...svgMaps.activePathsByNum.entries()].map(([pathNum, cards]) => {
                  const path = THOTH_PATHS.find((p) => p.pathNumber === pathNum)!;
                  const a = SEPHIRAH_BY_ID[path.from];
                  const b = SEPHIRAH_BY_ID[path.to];
                  const mx = (a.cx + b.cx) / 2;
                  const my = (a.cy + b.cy) / 2;
                  const label = cards.map((c) => `${String(c.position).padStart(2, "0")} ${c.thothShortZh}`).join(" / ");
                  const pillW = Math.max(96, label.length * 10 + 36);
                  return (
                    <g key={`active-path-${pathNum}`}>
                      <line
                        x1={a.cx}
                        y1={a.cy}
                        x2={b.cx}
                        y2={b.cy}
                        stroke="#f59e0b"
                        strokeWidth="10"
                        strokeOpacity="0.34"
                        strokeLinecap="round"
                        filter="url(#tolBeamGlow)"
                      />
                      <line
                        x1={a.cx}
                        y1={a.cy}
                        x2={b.cx}
                        y2={b.cy}
                        stroke="#fde68a"
                        strokeWidth="4.2"
                        strokeLinecap="round"
                      />
                      <line
                        x1={a.cx}
                        y1={a.cy}
                        x2={b.cx}
                        y2={b.cy}
                        stroke="#fffbeb"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                      <g transform={`translate(${mx}, ${my})`}>
                        <rect x={-pillW / 2} y="-12" width={pillW} height="24" rx="12" fill="rgba(16,22,40,0.92)" stroke="#fde68a" strokeWidth="1.4" />
                        <text x="0" y="4" textAnchor="middle" fill="#fef3c7" fontSize="11" fontWeight="700">
                          {`${label} · P${path.pathNumber}`}
                        </text>
                        <title>{`${path.roman} ${path.thothZh}（${path.thothEn}）· 路徑 ${path.pathNumber} ${path.hebrewLetter} · ${a.id} ${a.zhName} ↔ ${b.id} ${b.zhName}`}</title>
                      </g>
                    </g>
                  );
                })}

                {/* Side Court Cards (when courtMode === "side") */}
                {svgMaps.sideCourtCards.map((card, idx) => {
                  const seph = SEPHIRAH_BY_ID[card.sephirahId!];
                  const boxX = 512;
                  const boxY = 82 + idx * 92;
                  const color = SUIT_COLOR[card.suit];
                  return (
                    <g key={`side-court-${card.position}`}>
                      <line
                        x1={seph.cx}
                        y1={seph.cy}
                        x2={boxX}
                        y2={boxY + 34}
                        stroke={color}
                        strokeWidth="1.8"
                        strokeDasharray="5 4"
                      />
                      <rect x={boxX} y={boxY} width="112" height="72" rx="10" fill="rgba(14,24,44,0.92)" stroke={color} strokeWidth="1.4" />
                      <text x={boxX + 56} y={boxY + 18} textAnchor="middle" fill={color} fontSize="10" fontWeight="700">宮廷席位</text>
                      <text x={boxX + 56} y={boxY + 36} textAnchor="middle" fill="#f8fafc" fontSize="11.5" fontWeight="700">
                        {`${String(card.position).padStart(2, "0")} ${card.thothShortZh}`}
                      </text>
                      <text x={boxX + 56} y={boxY + 52} textAnchor="middle" fill="#cbd5e1" fontSize="10">{card.courtElementCombo}</text>
                      <text x={boxX + 56} y={boxY + 65} textAnchor="middle" fill="#94a3b8" fontSize="9.5">{`→ ${seph.id} ${seph.zhName}`}</text>
                    </g>
                  );
                })}

                {/* 10 Sephiroth Luminous Orbs */}
                {SEPHIROTH_LIST.map((seph) => {
                  const cardsOnNode = svgMaps.nodeCardsBySeph.get(seph.id) ?? [];
                  const hasCards = cardsOnNode.length > 0;
                  const isEndpoint = svgMaps.activeEndpoints.has(seph.id);
                  const stroke = hasCards
                    ? SUIT_COLOR[cardsOnNode[0].suit]
                    : isEndpoint
                      ? "#fde68a"
                      : "rgba(230,198,132,0.52)";
                  const radius = hasCards ? 27 : isEndpoint ? 25 : 23;
                  return (
                    <g key={seph.id} transform={`translate(${seph.cx}, ${seph.cy})`}>
                      {hasCards || isEndpoint ? (
                        <circle
                          r={radius + 9}
                          fill={hasCards ? stroke : "#fde68a"}
                          opacity={hasCards ? 0.24 : 0.14}
                          filter="url(#tolSoftGlow)"
                        />
                      ) : null}
                      <circle
                        r={radius}
                        fill={hasCards || isEndpoint ? "url(#tolOrbGold)" : "url(#tolOrbIdle)"}
                        stroke={stroke}
                        strokeWidth={hasCards ? 2.6 : 1.7}
                      />
                      <circle
                        r={radius - 3}
                        fill="rgba(8,13,25,0.48)"
                      />
                      <text y="-2" textAnchor="middle" fill="#ffffff" fontSize="11.5" fontWeight="700">
                        {`${seph.id} ${seph.zhName}`}
                      </text>
                      <text y="12" textAnchor="middle" fill={hasCards || isEndpoint ? "#fef3c7" : "#94a3b8"} fontSize="9">
                        {seph.hebrewEn}
                      </text>
                      <title>{`${seph.id} ${seph.zhName}（${seph.hebrewEn}）：${seph.meaning}`}</title>

                      {cardsOnNode.map((card, idx) => {
                        const color = SUIT_COLOR[card.suit];
                        const prefix = card.kind === "court" ? "♛ " : "";
                        const tagText = `${prefix}${String(card.position).padStart(2, "0")} ${card.thothShortZh}`;
                        const tagW = Math.max(96, tagText.length * 10 + 18);
                        const yOffset = idx === 0 ? 32 : -53 - (idx - 1) * 24;
                        return (
                          <g key={`node-tag-${card.position}`}>
                            <rect x={-tagW / 2} y={yOffset} width={tagW} height="21" rx="10" fill="rgba(12,19,36,0.92)" stroke={color} strokeWidth="1.25" />
                            <text x="0" y={yOffset + 14} textAnchor="middle" fill="#f8fafc" fontSize="10.5" fontWeight="700">
                              {tagText}
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  );
                })}
              </svg>

              <div className="tree-legend">
                <span><i style={{ background: "#fde68a" }} />大牌路徑</span>
                <span><i style={{ background: THOTH_SUIT_META.wands.color }} />權杖・火</span>
                <span><i style={{ background: THOTH_SUIT_META.cups.color }} />聖杯・水</span>
                <span><i style={{ background: THOTH_SUIT_META.swords.color }} />寶劍・風</span>
                <span><i style={{ background: THOTH_SUIT_META.pentacles.color }} />圓盤・土</span>
              </div>
            </div>

            {/* RIGHT: FULL THOTH CARD TABLE & INSIGHTS */}
            <div className="tree-info-col">
              <div className="tree-info-box">
                <h3>
                  <span>托特牌名與生命之樹座標</span>
                  <small>共 {analysis.cards.length} 張</small>
                </h3>
                <div className="tree-card-rows">
                  {analysis.cards.map((card) => (
                    <div key={`${card.position}-${card.thothShortZh}`} className={`tree-card-row is-suit-${card.suit}`}>
                      <span className="tree-card-pos">{String(card.position).padStart(2, "0")}</span>
                      <div className="tree-card-names">
                        <strong>
                          {card.thothNameZh}
                          <span className="tree-card-en">（{card.thothNameEn}）</span>
                        </strong>
                        <small>
                          {card.metaSubtitle}
                          {card.translatedFromWaite ? ` · 原貼：${card.rawCardName}` : ""}
                        </small>
                      </div>
                      <span className="tree-card-coord">{card.coordinateLabel}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="tree-info-box">
                <h3>
                  <span>三柱落點、大牌路徑與落地層次</span>
                  <small>質點與路徑分開統計</small>
                </h3>
                <div className="tree-stat-bars">
                  <div className="tree-bar-row">
                    <div className="tree-bar-head">
                      <span>質點落點 · 嚴厲柱（左・界線結構）</span>
                      <strong>{analysis.pillarCounts.severity} 張{fmtPosList(analysis.pillarPositions.severity)}</strong>
                    </div>
                    <div className="tree-bar-track">
                      <div style={{ width: `${(analysis.pillarCounts.severity / nodeTotal) * 100}%`, background: "#fda4af" }} />
                    </div>
                  </div>
                  <div className="tree-bar-row">
                    <div className="tree-bar-head">
                      <span>質點落點 · 平衡柱（中・核心落地）</span>
                      <strong>{analysis.pillarCounts.middle} 張{fmtPosList(analysis.pillarPositions.middle)}</strong>
                    </div>
                    <div className="tree-bar-track">
                      <div style={{ width: `${(analysis.pillarCounts.middle / nodeTotal) * 100}%`, background: "#fde68a" }} />
                    </div>
                  </div>
                  <div className="tree-bar-row">
                    <div className="tree-bar-head">
                      <span>質點落點 · 慈悲柱（右・擴展流動）</span>
                      <strong>{analysis.pillarCounts.mercy} 張{fmtPosList(analysis.pillarPositions.mercy)}</strong>
                    </div>
                    <div className="tree-bar-track">
                      <div style={{ width: `${(analysis.pillarCounts.mercy / nodeTotal) * 100}%`, background: "#7dd3fc" }} />
                    </div>
                  </div>
                </div>
                <div className="tree-level-summary">
                  <span>
                    大牌路徑（跨柱連動）：<strong>{analysis.majorPathCount} 條</strong>
                    {analysis.majorTouchedSephiroth.length > 0
                      ? `（觸及 ${analysis.majorTouchedSephiroth.map((id) => `${id} ${SEPHIRAH_BY_ID[id].zhName}`).join("、")}）`
                      : ""}
                  </span>
                </div>
                <div className="tree-level-summary">
                  <span>高層理念（1–3）：<strong>{analysis.levelCounts.supernal}</strong></span>
                  <span>中層心理（4–6）：<strong>{analysis.levelCounts.ethical}</strong></span>
                  <span>行動與現實（7–10）：<strong>{analysis.levelCounts.astral_material}</strong></span>
                </div>
              </div>

              <div className="tree-info-box">
                <h3>白話結構重點</h3>
                <ul className="tree-insights-list">
                  {analysis.insights.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>
      ) : null}
    </main>
  );
}
