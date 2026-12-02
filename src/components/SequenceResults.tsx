import type { SequenceResult, ValidationIssue } from "../types/tarot";
import { StatusMessage } from "./StatusMessage";

type SequenceResultsProps = {
  sequenceResult: SequenceResult | null;
  validationIssues: ValidationIssue[];
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
};

const cards = [
  { key: "s1", label: "序號1" },
  { key: "s2", label: "序號2" },
  { key: "s3", label: "序號3" },
  { key: "s4", label: "序號4" },
  { key: "s5", label: "序號5" },
] as const;

export function SequenceResults({ sequenceResult, validationIssues, collapsed = false, onToggleCollapsed }: SequenceResultsProps) {
  if (!sequenceResult) return null;

  if (collapsed && validationIssues.length === 0) {
    return (
      <section className="draw-collapsed-strip" aria-label="步驟 2 五序號計算摘要">
        <div className="draw-collapsed-left">
          <span className="draw-check-orb" aria-hidden="true">✓</span>
          <strong>步驟 2 五序號</strong>
          <span className="draw-collapsed-seq-chips">
            {Object.values(sequenceResult.formattedValues).map((val, idx) => (
              <b key={`${idx}-${val}`}>{val}</b>
            ))}
          </span>
        </div>
        {onToggleCollapsed ? (
          <button className="ghost-button compact-button" type="button" onClick={onToggleCollapsed}>
            展開計算過程
          </button>
        ) : null}
      </section>
    );
  }

  return (
    <section className="panel draw-panel sequence-results-panel">
      <div className="section-heading draw-step-heading">
        <div>
          <p className="eyebrow">步驟 2</p>
          <h2>五序號計算結果</h2>
        </div>
        {onToggleCollapsed ? (
          <button className="ghost-button compact-button" type="button" onClick={onToggleCollapsed}>
            {collapsed ? "展開查看" : "收合"}
          </button>
        ) : null}
      </div>

      <div className="sequence-grid">
        {cards.map((card) => (
          <article key={card.key} className="sequence-card">
            <span>{card.label}</span>
            <strong>{sequenceResult.formattedValues[card.key]}</strong>
          </article>
        ))}
      </div>

      {validationIssues.length > 0 ? (
        <>
          <StatusMessage tone="error" message={validationIssues[0].reason} />
          <div className="invalid-table">
            <div className="invalid-row invalid-header">
              <span>無效序號</span>
              <span>無效數值</span>
              <span>無效原因</span>
            </div>
            {validationIssues.map((issue) => (
              <div key={issue.sequence} className="invalid-row">
                <span>{issue.label}</span>
                <span>{issue.value}</span>
                <span>{issue.reason}</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <StatusMessage tone="success" message="序號有效，已可進行正逆位硬幣操作。" />
      )}

      <details className="details-panel">
        <summary>
          查看計算過程
          {sequenceResult.formulaMode === "fair_datetime" && sequenceResult.dateKey ? (
            <span className="sequence-formula-badge">公平日期時間 · {sequenceResult.dateKey.replace(/-/g, "/")} #{sequenceResult.seedHex}</span>
          ) : (
            <span className="sequence-formula-badge is-legacy">舊版純時間公式</span>
          )}
        </summary>
        <div className="details-content">
          {sequenceResult.formulaMode === "fair_datetime" ? (
            <>
              <p>{sequenceResult.explanations.s1}</p>
              <p>{sequenceResult.explanations.s2}</p>
              {sequenceResult.explanations.s3.map((line) => (
                <p key={line}>{line}</p>
              ))}
              {sequenceResult.explanations.s4.map((line) => (
                <p key={line}>{line}</p>
              ))}
              <p>{sequenceResult.explanations.s5}</p>
            </>
          ) : (
            <>
              <p>{sequenceResult.explanations.s1}</p>
              <p>{sequenceResult.explanations.s2}</p>
              <div>
                <p>序號3：</p>
                {sequenceResult.explanations.s3.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
              <div>
                <p>序號4：</p>
                {sequenceResult.explanations.s4.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
              <p>序號5：</p>
              <p>{sequenceResult.explanations.s5}</p>
            </>
          )}
        </div>
      </details>
    </section>
  );
}
