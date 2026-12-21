import { useMemo, useState } from "react";
import { tarotRecordStorageErrorMessage } from "../../records/storage/tarotRecordError";
import {
  buildTimeAnalysisDraftText,
  TIME_ANALYSIS_DRAFT_PRESETS,
  type TimeAnalysisDraftPresetId,
} from "../logic/buildTimeAnalysisDraft";
import { parseTimeAnalysisText } from "../logic/parseTimeAnalysis";
import {
  clearTimeAnalysisPrefill,
  loadTimeAnalysisPrefill,
  type TimeAnalysisDrawPrefill,
} from "../storage/timeAnalysisDraftStorage";
import { saveImportedTimeAnalysis } from "../storage/timeAnalysisService";
import { TIME_SPREAD_TYPE_LABELS } from "../types/timeAnalysis";

const SAMPLE_PLACEHOLDER = `一、T模型｜近期新緣時間觀測
1.2026/11/21－12/20｜這段期間是否存在值得觀察的新對象相遇、認識或情感互動條件？月亮逆位
2.2026/12/21－2027/01/20｜這段期間是否存在讓我對對象以外的男性產生心動、願意進一步了解的條件？權杖3正位
3.2027/01/21－02/20｜這段期間是否存在與新對象形成雙向互動、持續發展的條件？聖杯騎士正位
4.備用牌：權杖2逆位
5.備用牌：星幣6正位

2026/11/20 23:44`;

const CIRCLED = ["①", "②", "③", "④", "⑤"];

function formatShortDate(dateKey: string | undefined): string {
  return dateKey ? dateKey.replace(/-/g, "/") : "";
}

export function TimeAnalysisImportPanel() {
  const [drawPrefill, setDrawPrefill] = useState<TimeAnalysisDrawPrefill | null>(() => loadTimeAnalysisPrefill());
  const [draftPreset, setDraftPreset] = useState<TimeAnalysisDraftPresetId>("three_30d_plus_2_reserve");
  const [rawInput, setRawInput] = useState(() => {
    const prefill = loadTimeAnalysisPrefill();
    return prefill ? buildTimeAnalysisDraftText(prefill, "three_30d_plus_2_reserve") : "";
  });
  const [savingImport, setSavingImport] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savedGroupId, setSavedGroupId] = useState("");

  const parsedDraft = useMemo(
    () => (rawInput.trim() ? parseTimeAnalysisText(rawInput) : null),
    [rawInput],
  );

  const handleSelectDraftPreset = (presetId: TimeAnalysisDraftPresetId) => {
    setDraftPreset(presetId);
    if (drawPrefill) {
      setRawInput(buildTimeAnalysisDraftText(drawPrefill, presetId));
      setError("");
    }
  };

  const handleDismissDrawPrefill = () => {
    clearTimeAnalysisPrefill();
    setDrawPrefill(null);
  };

  const handlePasteClipboard = async () => {
    setError("");
    try {
      if (!navigator.clipboard?.readText) {
        setError("目前瀏覽器不支援一鍵讀取剪貼簿，請直接按 Ctrl+V 貼上。");
        return;
      }
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setError("剪貼簿目前沒有文字內容。");
        return;
      }
      setRawInput(clip);
      setNotice("已從剪貼簿貼上，請確認右側解析預覽。");
    } catch {
      setError("瀏覽器未授權讀取剪貼簿，請直接於左側輸入框按 Ctrl+V 貼上。");
    }
  };

  const handleSaveImport = async () => {
    if (!parsedDraft?.record || savingImport) return;
    setSavingImport(true);
    setError("");
    setNotice("");
    try {
      const result = await saveImportedTimeAnalysis(parsedDraft.record);
      setRawInput("");
      setSavedGroupId(result.saved.groupId);
      if (drawPrefill) {
        clearTimeAnalysisPrefill();
        setDrawPrefill(null);
      }
      const savedCardCount = result.saved.windows.length + result.saved.reserveCards.length;
      setNotice(
        result.reusedExistingTarotGroup
          ? `已儲存時間分析卡並關聯既有紀錄（${result.saved.groupId}，未重複計入統計）。`
          : `已儲存時間分析卡，並同步將 ${savedCardCount} 張牌加入全站資料庫與統計（${result.saved.groupId}）。`,
      );
    } catch (reason) {
      setError(tarotRecordStorageErrorMessage(reason));
    } finally {
      setSavingImport(false);
    }
  };

  return (
    <section className="panel time-import-panel" aria-label="T 模型時間塔羅匯入區塊">
      {error ? <p className="status-message error" role="alert">{error}</p> : null}
      {notice ? <p className="status-message success" role="status">{notice}</p> : null}

      {savedGroupId ? (
        <div className="records-import-success" aria-live="polite" style={{ marginBottom: 14 }}>
          <p className="eyebrow">Time Analysis Saved</p>
          <h2>時間塔羅觀測已儲存並同步全站統計</h2>
          <p>編號：{savedGroupId}</p>
          <div className="actions-row">
            <a className="primary-button button-link" href="#/time-analysis">前往時間分析追蹤 →</a>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setSavedGroupId("");
                setNotice("");
              }}
            >
              繼續匯入下一組時間塔羅
            </button>
          </div>
        </div>
      ) : null}

      <div className="time-import-heading">
        <div>
          <p className="eyebrow">T Model · Time Window Import</p>
          <h2>T 模型時間塔羅紀錄匯入</h2>
        </div>
        <div className="time-import-header-actions">
          <button
            className="primary-button compact-button"
            type="button"
            onClick={() => void handlePasteClipboard()}
          >
            📋 貼上剪貼簿
          </button>
          <button
            className="ghost-button compact-button"
            type="button"
            onClick={() => {
              setRawInput(SAMPLE_PLACEHOLDER);
              setError("");
            }}
          >
            填入範例格式
          </button>
        </div>
      </div>

      {drawPrefill ? (
        <div className="time-prefill-bar" role="status">
          <div className="time-prefill-bar-head">
            <div>
              <strong>✦ 已自動帶入剛抽出的 5 張牌（{drawPrefill.observationDate} {drawPrefill.drawTime}）</strong>
              <p>請選擇你的 T 模型時間架構，或直接在下方文字框微調日期區間與問題後儲存：</p>
            </div>
            <button
              className="ghost-button compact-button"
              type="button"
              onClick={handleDismissDrawPrefill}
            >
              關閉模板提示
            </button>
          </div>
          <div className="time-prefill-presets" role="group" aria-label="T 模型預設模板">
            {TIME_ANALYSIS_DRAFT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`time-preset-chip ${draftPreset === preset.id ? "is-active" : ""}`}
                onClick={() => handleSelectDraftPreset(preset.id)}
              >
                <strong>{preset.label}</strong>
                <small>{preset.description}</small>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="time-import-grid">
        <div className="time-import-editor">
          <label className="time-import-label">
            <span>貼上 T 模型觀測文字（支援三牌陣／五牌陣、跨年省略年份與備用牌隔離，儲存後自動加入全站統計）</span>
            <textarea
              rows={9}
              value={rawInput}
              placeholder={SAMPLE_PLACEHOLDER}
              onChange={(event) => {
                setRawInput(event.target.value);
                setError("");
                setSavedGroupId("");
              }}
            />
          </label>
          <div className="time-import-actions">
            <button
              className="ghost-button"
              type="button"
              disabled={!rawInput}
              onClick={() => setRawInput("")}
            >
              清除
            </button>
            <button
              className="primary-button"
              type="button"
              disabled={!parsedDraft?.record || savingImport}
              onClick={() => void handleSaveImport()}
            >
              {savingImport ? "儲存並寫入統計中…" : "✦ 儲存並加入全站統計"}
            </button>
          </div>
        </div>

        <aside className="time-import-preview" aria-live="polite">
          <div className="time-import-preview-header">
            <strong>即時解析預覽</strong>
            {parsedDraft ? (
              <span className={`status-chip ${parsedDraft.record ? "verified" : "pending"}`}>
                {parsedDraft.record ? "格式正確 ✓" : "待補齊"}
              </span>
            ) : (
              <span className="status-chip">等待貼上</span>
            )}
          </div>

          {!parsedDraft ? (
            <p className="time-import-hint">
              貼上標題、各時段牌卡（如 <code>1.2026/11/21－12/20｜問題？月亮逆位</code> 或 <code>第一牌｜第一時間窗口</code>）、<code>4.備用牌：...</code> 與日期時間後，這裡會自動檢查窗口連續性與重複牌。
            </p>
          ) : (
            <>
              {parsedDraft.record ? (
                <dl className="time-import-dl">
                  <div><dt>標題</dt><dd>{parsedDraft.record.title}</dd></div>
                  <div><dt>抽牌時間</dt><dd>{formatShortDate(parsedDraft.record.observationDate)} {parsedDraft.record.observationTime}</dd></div>
                  <div><dt>牌陣類型</dt><dd>{TIME_SPREAD_TYPE_LABELS[parsedDraft.record.spreadType]}</dd></div>
                  <div><dt>主牌／備用牌</dt><dd>主牌 {parsedDraft.record.windows.length} 張 · 備用牌 {parsedDraft.record.reserveCards.length} 張</dd></div>
                  <div>
                    <dt>窗口檢查</dt>
                    <dd>
                      {parsedDraft.windowContinuity === "continuous"
                        ? "連續無重疊 ✓"
                        : parsedDraft.windowContinuity === "gapped"
                          ? "有間隔（可儲存）"
                          : parsedDraft.windowContinuity === "overlapped"
                            ? "窗口重疊 ✗"
                            : "無日曆窗口（條件型）"}
                    </dd>
                  </div>
                </dl>
              ) : null}

              {parsedDraft.record ? (
                <ul className="time-import-mini-list">
                  {parsedDraft.record.windows.map((item) => (
                    <li key={item.order}>
                      <span>
                        {CIRCLED[item.order - 1] ?? `${item.order}.`}{" "}
                        {item.startDate && item.endDate
                          ? `${formatShortDate(item.startDate)}–${formatShortDate(item.endDate)}`
                          : "條件牌位"}
                      </span>
                      <strong>{item.normalizedCardName}{item.orientationLabel}</strong>
                    </li>
                  ))}
                  {parsedDraft.record.reserveCards.map((card) => (
                    <li className="is-reserve" key={`res-${card.order}`}>
                      <span>備用牌 {card.order}</span>
                      <strong>{card.normalizedCardName}{card.orientationLabel}</strong>
                    </li>
                  ))}
                </ul>
              ) : null}

              {parsedDraft.issues.length > 0 ? (
                <ul className="time-import-issues">
                  {parsedDraft.issues.map((issue, idx) => (
                    <li className={`is-${issue.severity}`} key={idx}>{issue.message}</li>
                  ))}
                </ul>
              ) : null}
            </>
          )}
        </aside>
      </div>
    </section>
  );
}
