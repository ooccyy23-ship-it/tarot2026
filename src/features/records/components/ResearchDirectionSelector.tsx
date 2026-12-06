import {
  RNTC_RESEARCH_DIRECTIONS,
  RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE,
  type RntcResearchDirectionCode,
} from "../../answerCoverage/types/answerCoverage";
import type {
  TarotResearchDirectionCode,
  TarotResearchDirectionCodingSource,
} from "../types/tarotRecord";

type Props = {
  primary: TarotResearchDirectionCode | null;
  secondary: TarotResearchDirectionCode[];
  codingSource: TarotResearchDirectionCodingSource | null;
  locked: boolean;
  mode: "pre_draw" | "post_hoc";
  onChange?: (next: {
    primaryResearchDirection: TarotResearchDirectionCode | null;
    secondaryResearchDirections: TarotResearchDirectionCode[];
    researchDirectionCodingSource: TarotResearchDirectionCodingSource | null;
  }) => void;
};

export function ResearchDirectionSelector({
  primary,
  secondary,
  codingSource,
  locked,
  mode,
  onChange,
}: Props) {
  const cleanSecondary = [...new Set(secondary.filter((code) => code && code !== primary))].sort();
  const hasAny = Boolean(primary) || cleanSecondary.length > 0;

  const emitChange = (
    nextPrimary: TarotResearchDirectionCode | null,
    nextSecondary: TarotResearchDirectionCode[],
  ) => {
    if (!onChange || locked) return;
    const dedupedSecondary = [...new Set(nextSecondary.filter((code) => code && code !== nextPrimary))].sort();
    const anySelected = Boolean(nextPrimary) || dedupedSecondary.length > 0;
    onChange({
      primaryResearchDirection: nextPrimary,
      secondaryResearchDirections: dedupedSecondary,
      researchDirectionCodingSource: anySelected
        ? (mode === "pre_draw" ? "PRE_REGISTERED" : "POST_HOC")
        : null,
    });
  };

  const toggleSecondary = (code: RntcResearchDirectionCode) => {
    if (locked || code === primary) return;
    const exists = cleanSecondary.includes(code);
    const nextSecondary = exists
      ? cleanSecondary.filter((item) => item !== code)
      : [...cleanSecondary, code];
    emitChange(primary, nextSecondary);
  };

  const statusText = codingSource === "PRE_REGISTERED"
    ? "事前登記已鎖定（PRE_REGISTERED）"
    : codingSource === "POST_HOC"
      ? "抽牌後補充分類（POST_HOC）"
      : mode === "pre_draw"
        ? "選填 · 抽牌前鎖定為 PRE_REGISTERED"
        : "選填 · 抽牌後補充分類標記為 POST_HOC";

  return (
    <div className="research-direction-box" aria-label="RNTC 十二大研究面向分類">
      <div className="research-direction-header">
        <div>
          <strong>研究面向登記（RNTC 十二大面向，選填）</strong>
          <small className="research-direction-status">{statusText}</small>
        </div>
        {!locked && hasAny ? (
          <button
            type="button"
            className="ghost-button compact-button"
            onClick={() => emitChange(null, [])}
          >
            清空面向
          </button>
        ) : null}
      </div>

      {locked ? (
        <div className="research-direction-locked-summary">
          {hasAny ? (
            <>
              {primary ? (
                <span className="status-chip verified">
                  主要：{primary} {RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[primary]}
                </span>
              ) : null}
              {cleanSecondary.map((code) => (
                <span key={code} className="status-chip">
                  次要：{code} {RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[code]}
                </span>
              ))}
            </>
          ) : (
            <span className="research-direction-empty">未登記研究面向（保留 null／空陣列，不自動推論）</span>
          )}
        </div>
      ) : (
        <div className="research-direction-controls">
          <label className="research-direction-primary-field">
            <span>主要研究面向（單選）</span>
            <select
              aria-label="主要研究面向"
              value={primary ?? ""}
              onChange={(event) => {
                const value = (event.target.value || null) as TarotResearchDirectionCode | null;
                emitChange(value, cleanSecondary);
              }}
            >
              <option value="">未選擇（留空）</option>
              {RNTC_RESEARCH_DIRECTIONS.map((dir) => (
                <option key={dir.code} value={dir.code}>
                  {dir.code}｜{dir.label}（{dir.focus}）
                </option>
              ))}
            </select>
          </label>
          <div className="research-direction-secondary-field">
            <span>次要研究面向（複選，不可與主要重複）</span>
            <div className="research-direction-pills" role="group" aria-label="次要研究面向">
              {RNTC_RESEARCH_DIRECTIONS.map((dir) => {
                const isPrimary = dir.code === primary;
                const active = cleanSecondary.includes(dir.code);
                return (
                  <button
                    key={dir.code}
                    type="button"
                    disabled={isPrimary}
                    aria-pressed={active}
                    className={`research-direction-pill${active ? " is-active" : ""}${isPrimary ? " is-primary" : ""}`}
                    onClick={() => toggleSecondary(dir.code)}
                    title={`${dir.code} ${dir.label}：${dir.focus}`}
                  >
                    {dir.code} {dir.label.replace(/^\d+\s*/, "")}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <p className="research-direction-note">
        未選填將保留 null／空陣列且不自動推論；研究面向事前登記僅為分類紀錄，不等於取得正式前瞻研究資格。
      </p>
    </div>
  );
}
