import { useMemo, useState, type CSSProperties } from "react";
import { calculateTarotCooccurrenceMatrix } from "../logic/tarotRecordCooccurrence";
import type { ParsedTarotRecord } from "../types/tarotRecord";
import { TarotCooccurrenceGroupDetails, type TarotSelectedPair } from "./TarotCooccurrenceGroupDetails";

function heatStyle(count: number, maxCount: number): CSSProperties {
  if (count === 0 || maxCount === 0) return {};
  const ratio = count / maxCount;
  return {
    backgroundColor: `rgba(219, 185, 119, ${0.16 + ratio * 0.72})`,
    color: ratio >= 0.62 ? "#121624" : "#f1ece2",
  };
}

export function TarotCooccurrenceMatrixSection({ records }: { records: ParsedTarotRecord[] }) {
  const [selectedPair, setSelectedPair] = useState<TarotSelectedPair | null>(null);
  const matrix = useMemo(() => calculateTarotCooccurrenceMatrix(records, 8), [records]);

  return (
    <section className="panel records-cooccurrence-panel" aria-labelledby="records-cooccurrence-title">
      <div className="section-heading records-cooccurrence-heading">
        <div>
          <p className="eyebrow">Co-occurrence</p>
          <h2 id="records-cooccurrence-title">牌卡共現矩陣</h2>
          <p>顯示出現頻率最高的 8 張牌；兩張牌在同一個五牌題組出現，共現次數增加 1。</p>
        </div>
        <div className="records-cooccurrence-sample">
          <strong>{matrix.totalGroups}</strong>
          <span>組五牌紀錄</span>
          {matrix.totalGroups > 0 && matrix.totalGroups < 10 ? <small>目前樣本較少</small> : null}
        </div>
      </div>

      {matrix.cards.length < 2 ? (
        <div className="records-placeholder">
          <strong>資料不足，尚無法建立共現矩陣</strong>
          <p>至少需要一組包含兩張不同牌卡的紀錄。</p>
        </div>
      ) : (
        <>
          <div className="records-cooccurrence-table-wrap">
            <table className="records-cooccurrence-table">
              <thead>
                <tr>
                  <th scope="col">牌卡</th>
                  {matrix.cards.map((card) => <th scope="col" key={card.cardName}><span>{card.cardName}</span><small>{card.groupCount} 組</small></th>)}
                </tr>
              </thead>
              <tbody>
                {matrix.cards.map((rowCard, rowIndex) => <tr key={rowCard.cardName}>
                  <th scope="row"><span>{rowCard.cardName}</span><small>{rowCard.groupCount} 組</small></th>
                  {matrix.cards.map((columnCard, columnIndex) => {
                    const count = matrix.counts[rowIndex][columnIndex];
                    const isDiagonal = rowIndex === columnIndex;
                    const isSelected = selectedPair !== null && (
                      (selectedPair.firstCardName === rowCard.cardName && selectedPair.secondCardName === columnCard.cardName)
                      || (selectedPair.firstCardName === columnCard.cardName && selectedPair.secondCardName === rowCard.cardName)
                    );
                    return <td key={columnCard.cardName} className={isDiagonal ? "is-diagonal" : ""}>
                      {isDiagonal ? <span aria-label="同一張牌不計算">—</span> : <button
                        className={isSelected ? "is-selected" : ""}
                        type="button"
                        disabled={count === 0}
                        style={heatStyle(count, matrix.maxCount)}
                        aria-label={`${rowCard.cardName}與${columnCard.cardName}共現${count}次`}
                        onClick={() => setSelectedPair({ firstCardName: rowCard.cardName, secondCardName: columnCard.cardName })}
                      >{count}</button>}
                    </td>;
                  })}
                </tr>)}
              </tbody>
            </table>
          </div>

          <div className="records-cooccurrence-legend" aria-label={`共現熱度由 1 至 ${matrix.maxCount}`}>
            <span>共現次數</span><small>1</small><i /><small>{matrix.maxCount}</small>
          </div>
        </>
      )}

      {selectedPair ? <TarotCooccurrenceGroupDetails pair={selectedPair} records={records} onClose={() => setSelectedPair(null)} /> : null}
    </section>
  );
}
