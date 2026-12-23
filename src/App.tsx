import { useState } from "react";
import "./features/draw/components/DrawModules.css";
import { PageHeader } from "./components/ui/PageHeader";
import { FiveCardDrawModule } from "./features/draw/components/FiveCardDrawModule";
import { SingleCardDrawModule } from "./features/draw/components/SingleCardDrawModule";
import { getDraftDrawMode } from "./features/draw/storage/drawDraftStorage";

type DrawMode = "five" | "single";

export default function App() {
  const [drawMode, setDrawMode] = useState<DrawMode>(() => getDraftDrawMode("draw-tool") ?? "five");
  const [fiveDrawInProgress, setFiveDrawInProgress] = useState(false);
  const [singleDrawInProgress, setSingleDrawInProgress] = useState(false);

  const changeDrawMode = (nextMode: DrawMode) => {
    if (nextMode === drawMode) return;
    const hasUnfinishedDraw = drawMode === "five" ? fiveDrawInProgress : singleDrawInProgress;
    if (hasUnfinishedDraw && !window.confirm("目前抽牌尚未完成，切換模式將離開目前操作。確定要繼續嗎？")) return;
    setDrawMode(nextMode);
  };

  return (
    <main className="app-shell draw-tool-page">
      <PageHeader
        eyebrow="Tarot Draw Tool"
        title="抽牌工具"
        description={drawMode === "five"
          ? "先計算五個序號，再依序完成五次硬幣翻轉，最後揭示完整牌組與正逆位結果。"
          : "以當下精準秒數鎖定抽牌，支援同分鐘連續補抽與精簡文字複製。"}
        actions={(
          <div className="draw-mode-segmented" role="tablist" aria-label="選擇抽牌模式">
            <button
              className={`draw-mode-seg-btn${drawMode === "five" ? " is-active" : ""}`}
              type="button"
              role="tab"
              aria-selected={drawMode === "five"}
              onClick={() => changeDrawMode("five")}
            >
              <span aria-hidden="true">✦</span>
              <span>五牌抽取</span>
            </button>
            <button
              className={`draw-mode-seg-btn${drawMode === "single" ? " is-active" : ""}`}
              type="button"
              role="tab"
              aria-selected={drawMode === "single"}
              onClick={() => changeDrawMode("single")}
            >
              <span aria-hidden="true">◷</span>
              <span>單張抽牌</span>
            </button>
          </div>
        )}
      />
      <div hidden={drawMode !== "five"}>
        <FiveCardDrawModule
          draftContextId="draw-tool"
          draftQuestionGroupName="一般五抽"
          isActive={drawMode === "five"}
          onProgressChange={setFiveDrawInProgress}
        />
      </div>
      <div hidden={drawMode !== "single"}>
        <SingleCardDrawModule
          draftContextId="draw-tool"
          draftQuestionGroupName="一般單抽"
          isActive={drawMode === "single"}
          onProgressChange={setSingleDrawInProgress}
        />
      </div>
    </main>
  );
}
