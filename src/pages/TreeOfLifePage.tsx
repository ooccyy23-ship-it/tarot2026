import { useEffect, useMemo, useRef, useState } from "react";
import "./TreeOfLifePage.css";
import treeOfLifeBgUrl from "../assets/tree-of-life-bg.jpg";
import {
  PATH_KNOWLEDGE_BY_NUM,
  PATH_NON_CAUSAL_LIMIT,
  SEPHIRAH_KNOWLEDGE_BY_ID,
  TOL_KNOWLEDGE_VERSION,
} from "../features/treeOfLife/data/thothKabbalahKnowledge";
import {
  SEPHIRAH_BY_ID,
  THOTH_PATHS,
  THOTH_SUIT_META,
  type KabbalahLevel,
  type SephirahId,
  type ThothSuitKey,
} from "../features/treeOfLife/data/thothKabbalahMap";
import {
  TREE_BACKDROP_BOUNDS,
  TREE_BACKDROP_DEFS_SVG,
} from "../features/treeOfLife/data/treeOfLifeBackdropSvg";
import {
  downloadTreeOfLifePng,
  type CourtDisplayMode,
} from "../features/treeOfLife/logic/exportTreeOfLifePng";
import { parseTreeOfLifeInput } from "../features/treeOfLife/logic/parseTreeOfLifeInput";
import {
  computeTreeOfLifeLayout,
  TREE_STAGE_VIEWBOX,
} from "../features/treeOfLife/logic/treeOfLifeLayoutEngine";
import {
  TREE_OF_LIFE_PREFILL_KEY,
  TREE_OF_LIFE_RETURN_KEY,
  type TreeOfLifeReturnTarget,
} from "../features/treeOfLife/components/TreeOfLifeShortcut";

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

type InspectTarget =
  | { type: "sephirah"; id: SephirahId }
  | { type: "path"; num: number };

function levelLabelZh(level: KabbalahLevel): string {
  if (level === "supernal") return "高層(1–3)";
  if (level === "ethical") return "中層(4–6)";
  return "下層(7–10)";
}

export function TreeOfLifePage() {
  const [rawInput, setRawInput] = useState("");
  const [courtMode, setCourtMode] = useState<CourtDisplayMode>("node");
  const [inputExpanded, setInputExpanded] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [savingPng, setSavingPng] = useState(false);
  const [treeExpanded, setTreeExpanded] = useState(false);
  const [returnTarget, setReturnTarget] = useState<TreeOfLifeReturnTarget | null>(null);
  const [inspectTarget, setInspectTarget] = useState<InspectTarget>({ type: "sephirah", id: 6 });
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    try {
      const returnRaw = window.sessionStorage?.getItem(TREE_OF_LIFE_RETURN_KEY);
      if (returnRaw) {
        window.sessionStorage.removeItem(TREE_OF_LIFE_RETURN_KEY);
        const parsedReturn = JSON.parse(returnRaw) as Partial<TreeOfLifeReturnTarget>;
        if (typeof parsedReturn.hash === "string" && parsedReturn.hash.startsWith("#/")) {
          setReturnTarget({
            hash: parsedReturn.hash,
            label: parsedReturn.label || "← 返回抽牌資料庫",
          });
        }
      }
      const prefill = window.sessionStorage?.getItem(TREE_OF_LIFE_PREFILL_KEY);
      if (!prefill || !prefill.trim()) return;
      window.sessionStorage.removeItem(TREE_OF_LIFE_PREFILL_KEY);
      setRawInput(prefill);
      const parsed = parseTreeOfLifeInput(prefill);
      if (parsed.cards.length > 0) {
        setInputExpanded(false);
        setTreeExpanded(true);
        const firstCard = parsed.cards[0];
        if (firstCard.kind === "major" && firstCard.path) {
          setInspectTarget({ type: "path", num: firstCard.path.pathNumber });
        } else if (firstCard.sephirahId) {
          setInspectTarget({ type: "sephirah", id: firstCard.sephirahId });
        }
        window.scrollTo({ top: 0, behavior: "auto" });
      }
    } catch {
      // Ignore sessionStorage restrictions.
    }
  }, []);

  const analysis = useMemo(
    () => (rawInput.trim() ? parseTreeOfLifeInput(rawInput) : null),
    [rawInput],
  );

  const hasCards = Boolean(analysis && analysis.cards.length > 0);

  const layout = useMemo(
    () => (analysis ? computeTreeOfLifeLayout(analysis.cards, courtMode) : null),
    [analysis, courtMode],
  );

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
        const firstCard = parsed.cards[0];
        if (firstCard.kind === "major" && firstCard.path) {
          setInspectTarget({ type: "path", num: firstCard.path.pathNumber });
        } else if (firstCard.sephirahId) {
          setInspectTarget({ type: "sephirah", id: firstCard.sephirahId });
        }
        setNotice("");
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
    setInspectTarget({ type: "path", num: 28 });
    setNotice("");
  };

  const handleExportPng = async () => {
    if (!analysis || analysis.cards.length === 0 || savingPng) return;
    setSavingPng(true);
    setError("");
    try {
      await downloadTreeOfLifePng(analysis, courtMode);
      setNotice("已下載生命之樹典藏海報圖卡（PNG）。");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "匯出圖片失敗，請稍後再試。");
    } finally {
      setSavingPng(false);
    }
  };

  const fmtPosList = (positions: number[]) =>
    positions.length > 0 ? `（${positions.map((n) => String(n).padStart(2, "0")).join("、")}）` : "";

  const inspectedSephirah =
    inspectTarget.type === "sephirah" ? SEPHIRAH_BY_ID[inspectTarget.id] : null;
  const inspectedSephKnowledge =
    inspectTarget.type === "sephirah" ? SEPHIRAH_KNOWLEDGE_BY_ID[inspectTarget.id] : null;
  const inspectedPath =
    inspectTarget.type === "path"
      ? THOTH_PATHS.find((p) => p.pathNumber === inspectTarget.num) ?? null
      : null;
  const inspectedPathKnowledge =
    inspectTarget.type === "path" ? PATH_KNOWLEDGE_BY_NUM[inspectTarget.num] ?? null : null;

  return (
    <main className="content-page records-page tree-page">
      <div className="tree-topbar">
        <div>
          <h1>卡巴拉生命之樹</h1>
          <p className="tree-topbar-sub">
            貼上偉特或托特題組文字即可自動轉譯為托特塔羅（Crowley 標準），即時呈現 10 質點 × 22 路徑結構圖、質點／路徑知識說明與 2× PNG 完整圖卡。
          </p>
        </div>
        <div className="tree-topbar-controls">
          {returnTarget ? (
            <a
              href={returnTarget.hash}
              className="tree-topbar-ghost-btn"
              title="回到原本的頁數與篩選位置"
            >
              {returnTarget.label}
            </a>
          ) : null}
          {hasCards ? (
            <>
              <button
                type="button"
                className="tree-topbar-ghost-btn"
                onClick={handlePasteClipboard}
                title="從剪貼簿直接貼上新題組"
              >
                📋 換組貼上
              </button>
              <button
                type="button"
                className={`tree-topbar-ghost-btn${treeExpanded ? " is-active" : ""}`}
                onClick={() => setTreeExpanded((prev) => !prev)}
                title="放大生命之樹為大畫幅模式，或還原左右並排"
              >
                {treeExpanded ? "⊟ 還原並排" : "🔍 放大樹圖"}
              </button>
              <button
                type="button"
                className={`tree-topbar-ghost-btn${inputExpanded ? " is-active" : ""}`}
                onClick={() => setInputExpanded((prev) => !prev)}
                title="展開或收合文字輸入與示範／清空選單"
              >
                {inputExpanded ? "✕ 收合輸入" : "✎ 編輯／清空"}
              </button>
            </>
          ) : null}
          <div className="tree-mode-seg" role="group" aria-label="宮廷牌呈現方式">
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
              宮廷牌：側欄虛線
            </button>
          </div>
          {hasCards ? (
            <button
              type="button"
              className="tree-save-png-btn"
              disabled={savingPng}
              onClick={handleExportPng}
            >
              {savingPng ? "產生圖片中…" : "⬇ 另存生命之樹 (PNG)"}
            </button>
          ) : null}
        </div>
      </div>

      {notice ? <div className="status-banner success">{notice}</div> : null}
      {error ? <div className="status-banner error">{error}</div> : null}

      {/* Paste & Input Card: auto-hidden once cards are rendered; expandable on demand via topbar */}
      {!hasCards || inputExpanded ? (
        <section className="panel-card tree-input-panel">
          <div className="tree-input-head">
            <div>
              <strong>貼上題組文字（自動支援偉特轉譯托特 / 托特直接輸入）</strong>
              <p className="muted-copy">
                支援「抽牌資料庫 → 複製｜托特 / 偉特」格式或任意 3～5 牌清單，不使用正逆位判讀。
              </p>
            </div>
            <div className="tree-input-actions">
              <button
                type="button"
                className="primary-button compact-button"
                onClick={handlePasteClipboard}
              >
                📋 貼上剪貼簿
              </button>
              <button
                type="button"
                className="ghost-button compact-button"
                onClick={handleLoadSample}
              >
                填入示範題組
              </button>
              {hasCards ? (
                <button
                  type="button"
                  className="ghost-button compact-button"
                  onClick={() => setInputExpanded(false)}
                >
                  收合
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
            onPaste={(event) => {
              const pasted = event.clipboardData?.getData("text") ?? "";
              if (pasted.trim() && parseTreeOfLifeInput(pasted).cards.length > 0) {
                setTimeout(() => setInputExpanded(false), 0);
              }
            }}
          />
        </section>
      ) : null}

      {hasCards && analysis && layout ? (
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
            <div className="tree-head-badges">
              <span className="tree-kb-badge">知識版本：{TOL_KNOWLEDGE_VERSION}</span>
              <span className="tree-kb-badge is-neutral">不使用正逆位</span>
            </div>
          </div>

          <div className={`tree-research-grid${treeExpanded ? " is-tree-expanded" : ""}`}>
            {/* LEFT: COLLISION-FREE SVG TREE + INTERACTIVE M02/M04 KNOWLEDGE INSPECTOR */}
            <div className="tree-left-col">
              <div className="tree-svg-stage">
                <svg
                  className="tree-svg"
                  viewBox={`${TREE_STAGE_VIEWBOX.minX} ${TREE_STAGE_VIEWBOX.minY} ${TREE_STAGE_VIEWBOX.width} ${TREE_STAGE_VIEWBOX.height}`}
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

                  <text x="118" y="24" textAnchor="middle" fill="#fda4af" fontSize="12.5" fontWeight="700">嚴厲柱 · 界線結構</text>
                  <text x="280" y="22" textAnchor="middle" fill="#fde68a" fontSize="12.5" fontWeight="700">平衡柱 · 核心整合</text>
                  <text x="442" y="24" textAnchor="middle" fill="#7dd3fc" fontSize="12.5" fontWeight="700">慈悲柱 · 擴展流動</text>

                  {/* 22 Base Paths (Interactive hit target) */}
                  {THOTH_PATHS.map((p) => {
                    const a = layout.nodeCoordsById[p.from];
                    const b = layout.nodeCoordsById[p.to];
                    const aSeph = SEPHIRAH_BY_ID[p.from];
                    const bSeph = SEPHIRAH_BY_ID[p.to];
                    return (
                      <g
                        key={p.pathNumber}
                        className="tree-svg-interactive"
                        onClick={() => setInspectTarget({ type: "path", num: p.pathNumber })}
                        onMouseEnter={() => setInspectTarget({ type: "path", num: p.pathNumber })}
                      >
                        <line x1={a.cx} y1={a.cy} x2={b.cx} y2={b.cy} stroke="transparent" strokeWidth="14" />
                        <line x1={a.cx} y1={a.cy} x2={b.cx} y2={b.cy} stroke="rgba(253,230,138,0.26)" strokeWidth="1.5">
                          <title>{`路徑 ${p.pathNumber}（${p.hebrewLetter}）· ${p.roman} ${p.thothZh}（${p.thothEn}）：${aSeph.id} ${aSeph.zhName} ↔ ${bSeph.id} ${bSeph.zhName}`}</title>
                        </line>
                      </g>
                    );
                  })}

                  {/* Active Major Arcana Beams */}
                  {layout.activePaths.map(({ path }) => {
                    const a = layout.nodeCoordsById[path.from];
                    const b = layout.nodeCoordsById[path.to];
                    return (
                      <g
                        key={`beam-${path.pathNumber}`}
                        className="tree-svg-interactive"
                        onClick={() => setInspectTarget({ type: "path", num: path.pathNumber })}
                        onMouseEnter={() => setInspectTarget({ type: "path", num: path.pathNumber })}
                      >
                        <line
                          x1={a.cx}
                          y1={a.cy}
                          x2={b.cx}
                          y2={b.cy}
                          stroke="#f59e0b"
                          strokeWidth="11"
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
                          strokeWidth="4.4"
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
                      </g>
                    );
                  })}

                  {/* Zone A: 10 Enlarged Sephiroth Orbs + Fixed Short Keywords (M01) */}
                  {layout.nodes.map((node) => {
                    const seph = SEPHIRAH_BY_ID[node.sephirahId];
                    const stroke = node.hasCards
                      ? SUIT_COLOR[node.cardsOnNode[0].suit]
                      : node.isEndpoint
                        ? "#fde68a"
                        : "rgba(230,198,132,0.52)";
                    const isSelected =
                      inspectTarget.type === "sephirah" && inspectTarget.id === node.sephirahId;
                    return (
                      <g
                        key={node.sephirahId}
                        className="tree-svg-interactive"
                        onClick={() => setInspectTarget({ type: "sephirah", id: node.sephirahId })}
                        onMouseEnter={() => setInspectTarget({ type: "sephirah", id: node.sephirahId })}
                      >
                        <g transform={`translate(${node.cx}, ${node.cy})`}>
                          {node.hasCards || node.isEndpoint || isSelected ? (
                            <circle
                              r={node.r + 10}
                              fill={node.hasCards ? stroke : "#fde68a"}
                              opacity={node.hasCards ? 0.24 : isSelected ? 0.22 : 0.14}
                              filter="url(#tolSoftGlow)"
                            />
                          ) : null}
                          <circle
                            r={node.r}
                            fill={node.hasCards || node.isEndpoint ? "url(#tolOrbGold)" : "url(#tolOrbIdle)"}
                            stroke={isSelected ? "#ffffff" : stroke}
                            strokeWidth={node.hasCards || isSelected ? 2.8 : 1.8}
                          />
                          <circle r={node.r - 3.5} fill="rgba(8,13,25,0.48)" />
                          <text y="-2.5" textAnchor="middle" fill="#ffffff" fontSize="13.5" fontWeight="700">
                            {`${seph.id} ${seph.zhName}`}
                          </text>
                          <text
                            y="13"
                            textAnchor="middle"
                            fill={node.hasCards || node.isEndpoint ? "#fef3c7" : "#94a3b8"}
                            fontSize="10"
                          >
                            {seph.hebrewEn}
                          </text>
                        </g>
                        {/* M01 Short Symbolic Keyword Pill (11px) */}
                        <rect
                          x={node.kwRect.x}
                          y={node.kwRect.y}
                          width={node.kwRect.w}
                          height={node.kwRect.h}
                          rx="10"
                          fill="rgba(6,11,22,0.9)"
                          stroke="rgba(214,180,108,0.3)"
                          strokeWidth="0.9"
                        />
                        <text
                          x={node.kwRect.x + node.kwRect.w / 2}
                          y={node.kwRect.y + 14}
                          textAnchor="middle"
                          fill="#e2e8f0"
                          fontSize="10.8"
                          fontWeight="600"
                        >
                          {node.shortKeyword}
                        </text>
                      </g>
                    );
                  })}

                  {/* Zone B: Court & Minor Card Side Callouts (12.5px) */}
                  {layout.cardCallouts.map((item) => {
                    const color = SUIT_COLOR[item.card.suit];
                    return (
                      <g
                        key={`callout-card-${item.card.position}`}
                        className="tree-svg-interactive"
                        onClick={() => setInspectTarget({ type: "sephirah", id: item.sephirahId })}
                        onMouseEnter={() => setInspectTarget({ type: "sephirah", id: item.sephirahId })}
                      >
                        <line
                          x1={item.startX}
                          y1={item.startY}
                          x2={item.endX}
                          y2={item.endY}
                          stroke={color}
                          strokeWidth="1.5"
                          strokeDasharray="4 3"
                          strokeOpacity="0.88"
                        />
                        <circle cx={item.startX} cy={item.startY} r="3" fill={color} />
                        <rect
                          x={item.rect.x}
                          y={item.rect.y}
                          width={item.rect.w}
                          height={item.rect.h}
                          rx="14"
                          fill="rgba(12,19,36,0.96)"
                          stroke={color}
                          strokeWidth="1.6"
                        />
                        <text
                          x={item.rect.x + item.rect.w / 2}
                          y={item.rect.y + 18.5}
                          textAnchor="middle"
                          fill="#f8fafc"
                          fontSize="12.5"
                          fontWeight="700"
                        >
                          {item.text}
                        </text>
                      </g>
                    );
                  })}

                  {/* Zone C: Major Arcana Path Callouts (12.5px) */}
                  {layout.pathCallouts.map((item) => (
                    <g
                      key={`callout-path-${item.path.pathNumber}`}
                      className="tree-svg-interactive"
                      onClick={() => setInspectTarget({ type: "path", num: item.path.pathNumber })}
                      onMouseEnter={() => setInspectTarget({ type: "path", num: item.path.pathNumber })}
                    >
                      {item.needsLeader ? (
                        <>
                          <line
                            x1={item.anchorX}
                            y1={item.anchorY}
                            x2={item.targetX}
                            y2={item.targetY}
                            stroke="#fde68a"
                            strokeWidth="1.4"
                            strokeOpacity="0.85"
                          />
                          <circle
                            cx={item.anchorX}
                            cy={item.anchorY}
                            r="3.2"
                            fill="#fde68a"
                            stroke="#0b1326"
                            strokeWidth="1"
                          />
                        </>
                      ) : null}
                      <rect
                        x={item.rect.x}
                        y={item.rect.y}
                        width={item.rect.w}
                        height={item.rect.h}
                        rx="14"
                        fill="rgba(16,22,40,0.96)"
                        stroke="#fde68a"
                        strokeWidth="1.6"
                      />
                      <text
                        x={item.rect.x + item.rect.w / 2}
                        y={item.rect.y + 18.5}
                        textAnchor="middle"
                        fill="#fef3c7"
                        fontSize="12.5"
                        fontWeight="700"
                      >
                        {item.text}
                      </text>
                    </g>
                  ))}
                </svg>

                <div className="tree-legend">
                  <span><i style={{ background: "#fde68a" }} />大牌路徑</span>
                  <span><i style={{ background: THOTH_SUIT_META.wands.color }} />權杖・火</span>
                  <span><i style={{ background: THOTH_SUIT_META.cups.color }} />聖杯・水</span>
                  <span><i style={{ background: THOTH_SUIT_META.swords.color }} />寶劍・風</span>
                  <span><i style={{ background: THOTH_SUIT_META.pentacles.color }} />圓盤・土</span>
                </div>
                <p className="tree-interaction-hint">
                  懸停或點擊（手機版觸控）任一質點、大牌路徑或右側牌卡，即可檢視詳細象徵功能與解讀限制
                </p>
              </div>

              {/* M02 + M04 Interactive Knowledge Inspector */}
              <div className="tree-inspector-box" aria-live="polite">
                {inspectedSephirah && inspectedSephKnowledge ? (
                  <>
                    <div className="tree-inspector-head">
                      <h3>
                        ✦ 質點知識說明｜{inspectedSephirah.id} {inspectedSephirah.zhName}（{inspectedSephirah.hebrewEn}）
                      </h3>
                      <div className="tree-inspector-tags">
                        <span className="tree-meta-tag is-gold">
                          行星／天體：{inspectedSephKnowledge.planetCorrespondence}
                        </span>
                        <span className="tree-meta-tag">{levelLabelZh(inspectedSephirah.level)}</span>
                      </div>
                    </div>
                    <div className="tree-inspector-grid">
                      <div className="tree-inspector-cell">
                        <div className="tree-inspector-label">
                          <span>核心象徵功能</span>
                          <small>{TOL_KNOWLEDGE_VERSION}</small>
                        </div>
                        <p>{inspectedSephKnowledge.detailedFunction}</p>
                      </div>
                      <div className="tree-inspector-cell is-limit">
                        <div className="tree-inspector-label">
                          <span>常見誤解與解讀限制</span>
                          <small>防誤讀提醒</small>
                        </div>
                        <p>
                          <strong>常見誤解：</strong>{inspectedSephKnowledge.commonMisconception}
                          <br />
                          <strong>解讀限制：</strong>{inspectedSephKnowledge.interpretationLimit}
                        </p>
                      </div>
                    </div>
                  </>
                ) : inspectedPath && inspectedPathKnowledge ? (
                  <>
                    <div className="tree-inspector-head">
                      <h3>
                        ✦ 大牌路徑知識說明｜{inspectedPath.roman} {inspectedPath.thothZh}（{inspectedPath.thothEn}）· P{inspectedPath.pathNumber}
                      </h3>
                      <div className="tree-inspector-tags">
                        <span className="tree-meta-tag is-gold">希伯來字母：{inspectedPath.hebrewLetter}</span>
                        <span className="tree-meta-tag is-gold">對應：{inspectedPath.astrology}</span>
                        <span className="tree-meta-tag">
                          端點：{inspectedPath.from} {SEPHIRAH_BY_ID[inspectedPath.from].zhName} ↔ {inspectedPath.to} {SEPHIRAH_BY_ID[inspectedPath.to].zhName}
                        </span>
                      </div>
                    </div>
                    <div className="tree-inspector-grid">
                      <div className="tree-inspector-cell">
                        <div className="tree-inspector-label">
                          <span>兩端質點象徵</span>
                          <small>原典對應</small>
                        </div>
                        <p>
                          <strong>{inspectedPath.from} {SEPHIRAH_BY_ID[inspectedPath.from].zhName}：</strong>
                          {SEPHIRAH_KNOWLEDGE_BY_ID[inspectedPath.from].detailedFunction}
                          <br />
                          <strong>{inspectedPath.to} {SEPHIRAH_BY_ID[inspectedPath.to].zhName}：</strong>
                          {SEPHIRAH_KNOWLEDGE_BY_ID[inspectedPath.to].detailedFunction}
                        </p>
                      </div>
                      <div className="tree-inspector-cell">
                        <div className="tree-inspector-label">
                          <span>路徑象徵關聯 &amp; 原型</span>
                          <small>網站簡化 / TPIS</small>
                        </div>
                        <p>
                          <strong>結構關聯：</strong>{inspectedPathKnowledge.endpointRelation}
                          <br />
                          <strong>TPIS 摘要：</strong>{inspectedPathKnowledge.tpisReferenceNote}
                        </p>
                      </div>
                      <div className="tree-inspector-cell is-full is-limit">
                        <div className="tree-inspector-label">
                          <span>非因果解讀限制</span>
                          <small>{inspectedPathKnowledge.sourceBasis}</small>
                        </div>
                        <p>{PATH_NON_CAUSAL_LIMIT}</p>
                      </div>
                    </div>
                  </>
                ) : null}

                <div className="tree-quick-picks">
                  <span className="tree-quick-label">快速檢視：</span>
                  {([1, 3, 6, 7, 8, 10] as SephirahId[]).map((id) => (
                    <button
                      key={`q-seph-${id}`}
                      type="button"
                      className={`tree-quick-chip${inspectTarget.type === "sephirah" && inspectTarget.id === id ? " active" : ""}`}
                      onClick={() => setInspectTarget({ type: "sephirah", id })}
                    >
                      {id} {SEPHIRAH_BY_ID[id].zhName}
                    </button>
                  ))}
                  {analysis.cards
                    .filter((c) => c.kind === "major" && c.path)
                    .map((c) => (
                      <button
                        key={`q-path-${c.path!.pathNumber}`}
                        type="button"
                        className={`tree-quick-chip${inspectTarget.type === "path" && inspectTarget.num === c.path!.pathNumber ? " active" : ""}`}
                        onClick={() => setInspectTarget({ type: "path", num: c.path!.pathNumber })}
                      >
                        P{c.path!.pathNumber} {c.thothShortZh}
                      </button>
                    ))}
                </div>
              </div>

              {/* M05: Neutral Symbolic Summary + Malkuth A/B Split (placed in Left Column to balance heights) */}
              <div className="tree-info-box">
                <h3>
                  <span>象徵結構摘要（去因果化表述）</span>
                  <small>區分 10 王國直接落牌與路徑端點</small>
                </h3>
                <div className="tree-malkuth-split">
                  <div className={`tree-malkuth-card${analysis.malkuthDirectCards.length > 0 ? " is-active" : ""}`}>
                    <span className="tree-malkuth-label">情況 A｜10 王國直接質點落牌</span>
                    <strong>10 王國｜直接質點落牌 {analysis.malkuthDirectCards.length} 張</strong>
                    <small>
                      {analysis.malkuthDirectCards.length > 0
                        ? analysis.malkuthDirectCards.map((c) => `${String(c.position).padStart(2, "0")} ${c.thothShortZh}`).join("、")
                        : "無數字牌／宮廷牌直接落於 10 王國"}
                    </small>
                  </div>
                  <div className={`tree-malkuth-card${analysis.malkuthPathCards.length > 0 ? " is-active" : ""}`}>
                    <span className="tree-malkuth-label">情況 B｜10 王國大牌路徑端點</span>
                    <strong>10 王國｜大牌路徑端點涉及 {analysis.malkuthPathCards.length} 條路徑</strong>
                    <small>
                      {analysis.malkuthPathCards.length > 0
                        ? analysis.malkuthPathCards.map((c) => `${String(c.position).padStart(2, "0")} ${c.thothShortZh} P${c.path!.pathNumber}`).join("、")
                        : "大牌路徑未連結至 10 王國"}
                    </small>
                  </div>
                </div>
                <ul className="tree-insights-list">
                  {analysis.insights.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
                <p className="tree-gov-footer">
                  治理聲明：上述統計與摘要僅為托特生命之樹結構觀察描述，不代表心理強度、轉化程度或現實事件已發生；原始觀測正逆位資料完整保留於 RNTC 分析，不混入本圖。
                </p>
              </div>
            </div>

            {/* RIGHT: M03 CARDS + A/B/C THREE-PART STATS */}
            <div className="tree-info-col">
              {/* M03: Cards with Separate Symbolic Function */}
              <div className="tree-info-box">
                <h3>
                  <span>托特牌名、元素與生命之樹象徵功能</span>
                  <small>共 {analysis.cards.length} 張（點擊可同步檢視知識）</small>
                </h3>
                <div className="tree-card-rows">
                  {analysis.cards.map((card) => {
                    const isMajor = card.kind === "major" && card.path;
                    const pathInfo = isMajor ? PATH_KNOWLEDGE_BY_NUM[card.path!.pathNumber] : null;
                    const sephInfo = card.sephirahId ? SEPHIRAH_KNOWLEDGE_BY_ID[card.sephirahId] : null;
                    return (
                      <div
                        key={`${card.position}-${card.thothShortZh}`}
                        className={`tree-card-row tree-card-row-v2 is-suit-${card.suit}`}
                        onClick={() => {
                          if (isMajor) {
                            setInspectTarget({ type: "path", num: card.path!.pathNumber });
                          } else if (card.sephirahId) {
                            setInspectTarget({ type: "sephirah", id: card.sephirahId });
                          }
                        }}
                      >
                        <div className="tree-card-v2-top">
                          <div className="tree-card-v2-title">
                            <span className="tree-card-pos">{String(card.position).padStart(2, "0")}</span>
                            <strong>
                              {card.thothNameZh}
                              <span className="tree-card-en">（{card.thothNameEn}）</span>
                            </strong>
                          </div>
                          <span className="tree-card-coord">{card.coordinateLabel}</span>
                        </div>
                        <small className="tree-card-v2-attr">
                          {card.metaSubtitle}
                          {card.kind === "court" ? "（原型落點，不等同同編號數字牌）" : ""}
                          {card.translatedFromWaite ? ` · 原貼：${card.rawCardName}` : ""}
                        </small>
                        <div className="tree-card-symbol-box">
                          {isMajor && pathInfo ? (
                            <>
                              <span className="tree-card-endpoint-line">
                                {SEPHIRAH_BY_ID[card.path!.from].zhName}（{SEPHIRAH_KNOWLEDGE_BY_ID[card.path!.from].shortKeyword}）↔{" "}
                                {SEPHIRAH_BY_ID[card.path!.to].zhName}（{SEPHIRAH_KNOWLEDGE_BY_ID[card.path!.to].shortKeyword}）
                              </span>
                              <strong>路徑象徵：</strong>{pathInfo.endpointRelation}
                            </>
                          ) : sephInfo ? (
                            <>
                              <strong>質點象徵：</strong>{sephInfo.detailedFunction}
                            </>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* A / B / C Three-Part Independent Statistics */}
              <div className="tree-info-box">
                <h3>
                  <span>三柱與高・中・下層三段獨立統計</span>
                  <small>質點直接落牌與大牌路徑嚴格分計</small>
                </h3>

                {/* A. Direct Node Cards */}
                <div className="tree-stats-section">
                  <div className="tree-stats-sec-head">
                    <span>A. 質點直接落牌分布（僅數字牌＋宮廷牌）</span>
                    <small>合計 {analysis.directNodeCount} 張（不計大牌端點）</small>
                  </div>
                  <div className="tree-stat-chips">
                    <span className="tree-stat-chip is-sev">
                      嚴厲柱 <b>{analysis.pillarCounts.severity} 張</b>{fmtPosList(analysis.pillarPositions.severity)}
                    </span>
                    <span className="tree-stat-chip is-mid">
                      平衡柱 <b>{analysis.pillarCounts.middle} 張</b>{fmtPosList(analysis.pillarPositions.middle)}
                    </span>
                    <span className="tree-stat-chip is-mer">
                      慈悲柱 <b>{analysis.pillarCounts.mercy} 張</b>{fmtPosList(analysis.pillarPositions.mercy)}
                    </span>
                  </div>
                  <div className="tree-stat-chips">
                    <span className="tree-stat-chip">
                      高層 1–3：<b>{analysis.directLevelCounts.supernal} 張</b>
                      {analysis.directLevelCards.supernal.length > 0
                        ? `（${analysis.directLevelCards.supernal.map((c) => c.thothShortZh).join("、")}）`
                        : ""}
                    </span>
                    <span className="tree-stat-chip">
                      中層 4–6：<b>{analysis.directLevelCounts.ethical} 張</b>
                      {analysis.directLevelCards.ethical.length > 0
                        ? `（${analysis.directLevelCards.ethical.map((c) => c.thothShortZh).join("、")}）`
                        : ""}
                    </span>
                    <span className="tree-stat-chip">
                      下層 7–10：<b>{analysis.directLevelCounts.astral_material} 張</b>
                      {analysis.directLevelCards.astral_material.length > 0
                        ? `（${analysis.directLevelCards.astral_material.map((c) => c.thothShortZh).join("、")}）`
                        : ""}
                    </span>
                  </div>
                </div>

                {/* B. Major Arcana Path Layers */}
                <div className="tree-stats-section">
                  <div className="tree-stats-sec-head">
                    <span>B. 大牌路徑層次分布（每張大牌計 1 次）</span>
                    <small>合計 {analysis.majorPathCount} 條</small>
                  </div>
                  <div className="tree-stat-chips">
                    <span className="tree-stat-chip">高層內部：<b>{analysis.pathLayerCounts.supernal} 條</b></span>
                    <span className="tree-stat-chip">中層內部：<b>{analysis.pathLayerCounts.ethical} 條</b></span>
                    <span className="tree-stat-chip">下層內部：<b>{analysis.pathLayerCounts.astral_material} 條</b></span>
                    <span className="tree-stat-chip">
                      跨層路徑：<b>{analysis.pathLayerCounts.cross} 條</b>
                      {analysis.crossLayerPaths.length > 0
                        ? `（${analysis.crossLayerPaths.map((x) => `${x.card.thothShortZh} ${levelLabelZh(x.fromLevel)}↔${levelLabelZh(x.toLevel)}`).join("、")}）`
                        : ""}
                    </span>
                  </div>
                </div>

                {/* C. Path Endpoint Involvement */}
                <div className="tree-stats-section">
                  <div className="tree-stats-sec-head">
                    <span>C. 質點路徑端點涉及情形（不計入直接落牌數）</span>
                    <small>整組維持 {analysis.cards.length} 張牌</small>
                  </div>
                  {analysis.endpointPathCounts.length > 0 ? (
                    <>
                      <div className="tree-stat-chips">
                        {analysis.endpointPathCounts.map(({ sephirahId, count }) => (
                          <span key={`ep-${sephirahId}`} className="tree-stat-chip">
                            {sephirahId} {SEPHIRAH_BY_ID[sephirahId].zhName}：<b>{count} 條路徑</b>
                          </span>
                        ))}
                      </div>
                      <p className="tree-stats-note">
                        {analysis.hasConnectedMajorPaths
                          ? `圖面結構：存在相連之大牌路徑群組（涉及 ${analysis.endpointPathCounts.map((e) => `${e.sephirahId} ${SEPHIRAH_BY_ID[e.sephirahId].zhName}`).join("、")}），屬結構圖面相鄰，非實際心理轉化證據。`
                          : "圖面結構：本組大牌路徑端點彼此獨立，無共用端點相連。"}
                      </p>
                    </>
                  ) : (
                    <p className="tree-stats-note">本組無大阿爾克那路徑端點涉及。</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : null}
    </main>
  );
}
