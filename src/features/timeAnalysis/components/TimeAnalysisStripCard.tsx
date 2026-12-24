import { memo } from "react";
import { getCardSuitKey, TarotCardSuitMarker } from "../../../components/ui/TarotCardSuitMarker";
import { buildRecordDetailHash } from "../../records/logic/tarotRecordNavigation";
import {
  calculateWindowProgress,
  isTimeAnalysisClosed,
} from "../logic/timeAnalysisCalculations";
import {
  classifyRecordStatus,
  classifyTimeEra,
  eraLabelZh,
  formatTimeShortDate,
} from "../logic/timeAnalysisViewHelpers";
import {
  TIME_CLOSURE_TAG_OPTIONS,
  TIME_OUTCOME_LABELS,
  TIME_SPREAD_TYPE_LABELS,
  TIME_SYMBOL_TAG_LABELS,
  type TimeAnalysisRecord,
  type TimeOutcomeCode,
} from "../types/timeAnalysis";

const CIRCLED = ["①", "②", "③", "④", "⑤"];

const SOURCE_LABELS: Record<TimeAnalysisRecord["analysisSource"], string> = {
  system: "系統構念",
  gemini_api: "Gemini API",
  gemini_paste: "Gemini 貼回",
  manual: "手動編修",
};

export interface TimeAnalysisStripCardProps {
  record: TimeAnalysisRecord;
  isExpanded: boolean;
  isBusy: boolean;
  isPasteOpen: boolean;
  pasteReplyText: string;
  noteValue: string;
  isSavingNote: boolean;
  onToggleExpand: (groupId: string) => void;
  onRunGeminiApi: (record: TimeAnalysisRecord) => void;
  onCopyPrompt: (record: TimeAnalysisRecord) => void;
  onTogglePasteBox: (groupId: string) => void;
  onPasteReplyChange: (text: string) => void;
  onApplyPastedGemini: (record: TimeAnalysisRecord) => void;
  onDeleteCard: (record: TimeAnalysisRecord) => void;
  onUpdateWindowOutcome: (
    record: TimeAnalysisRecord,
    order: number,
    updates: { outcomeCode?: TimeOutcomeCode; outcomeDate?: string; outcomeNote?: string },
  ) => void;
  onToggleClosureLock: (record: TimeAnalysisRecord) => void;
  onSaveClosureNote: (record: TimeAnalysisRecord) => void;
  onToggleClosureTag: (record: TimeAnalysisRecord, tag: string) => void;
  onClosureNoteChange: (groupId: string, value: string) => void;
  onCopyClosureReview: (record: TimeAnalysisRecord) => void;
}

export const TimeAnalysisStripCard = memo(function TimeAnalysisStripCard({
  record,
  isExpanded,
  isBusy,
  isPasteOpen,
  pasteReplyText,
  noteValue,
  isSavingNote,
  onToggleExpand,
  onRunGeminiApi,
  onCopyPrompt,
  onTogglePasteBox,
  onPasteReplyChange,
  onApplyPastedGemini,
  onDeleteCard,
  onUpdateWindowOutcome,
  onToggleClosureLock,
  onSaveClosureNote,
  onToggleClosureTag,
  onClosureNoteChange,
  onCopyClosureReview,
}: TimeAnalysisStripCardProps) {
  const era = classifyTimeEra(record.observationDate);
  const recStatus = classifyRecordStatus(record);
  const datedWindows = record.windows.filter((w) => w.startDate && w.endDate);
  const firstStart = datedWindows[0]?.startDate;
  const lastEnd = datedWindows[datedWindows.length - 1]?.endDate;
  const isClosed = isTimeAnalysisClosed(record);
  const isLocked = isClosed && record.closureLocked !== false;

  return (
    <article
      id={`time-strip-${record.groupId}`}
      className={`panel time-strip-card is-status-${recStatus}${isExpanded ? " is-expanded" : ""}`}
    >
      {/* Compact 1-Row Visual Strip Header (Always Visible) */}
      <div
        className="time-strip-head"
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        onClick={() => onToggleExpand(record.groupId)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onToggleExpand(record.groupId);
          }
        }}
      >
        <div className="time-strip-main">
          <div className="time-strip-badges">
            <span className={`time-era-pill is-${era}`}>{eraLabelZh(era)}</span>
            <span className={`time-status-pill is-${recStatus}`}>
              {recStatus === "due"
                ? "⚠ 待檢核"
                : recStatus === "active"
                  ? "● 進行中"
                  : recStatus === "closed"
                    ? `✓ 已結案 ${record.windows.length}/${record.windows.length}`
                    : "條件型"}
            </span>
            {isLocked ? <span className="time-lock-pill">🔒 已鎖定</span> : null}
            <span className="time-strip-date-meta">
              {firstStart && lastEnd
                ? `${formatTimeShortDate(firstStart)} – ${formatTimeShortDate(lastEnd)}`
                : `${formatTimeShortDate(record.observationDate)} 抽牌`}
            </span>
          </div>
          <h3 className="time-strip-title">{record.title}</h3>
          {record.closureNote?.trim() ? (
            <p className="time-closed-note-preview">📝 結案說明：{record.closureNote.trim()}</p>
          ) : null}
        </div>

        {/* Middle: Mini Segmented Window Bar */}
        <div
          className={`time-mini-segs cols-${Math.min(5, Math.max(1, record.windows.length))}`}
          aria-label="各窗口狀態速覽"
        >
          {record.windows.map((w) => {
            const prog = calculateWindowProgress(w);
            return (
              <div
                key={`${record.groupId}-ms-${w.order}`}
                className={`time-mini-seg is-${prog.status}`}
                title={`窗口 ${w.order}：${w.normalizedCardName}${w.orientationLabel}`}
              >
                <span>W{w.order}</span>
                <b className={w.outcomeCode ? `is-code-${w.outcomeCode.toLowerCase()}` : ""}>
                  {w.outcomeCode
                    ? w.outcomeCode
                    : prog.status === "due"
                      ? "待填"
                      : prog.status === "active"
                        ? "進行"
                        : "—"}
                </b>
              </div>
            );
          })}
        </div>

        {/* Right: Quick Action Buttons */}
        <div className="time-strip-actions" onClick={(event) => event.stopPropagation()}>
          {isClosed ? (
            <button
              type="button"
              className="secondary-button compact-button"
              onClick={() => onCopyClosureReview(record)}
            >
              📋 複製覆盤
            </button>
          ) : null}
          <button
            type="button"
            className={recStatus === "due" && !isExpanded ? "primary-button compact-button" : "ghost-button compact-button"}
            onClick={() => onToggleExpand(record.groupId)}
          >
            {isExpanded ? "▴ 收合" : recStatus === "due" ? "填寫結果 ▾" : "▾ 展開"}
          </button>
        </div>
      </div>

      {/* Expanded Detail Body */}
      {isExpanded ? (
        <div className="time-strip-detail">
          <div className="time-detail-topbar">
            <div className="time-card-badges">
              <span className="record-type-badge open">{TIME_SPREAD_TYPE_LABELS[record.spreadType]}</span>
              <span className="import-source-badge is-manual-text">{SOURCE_LABELS[record.analysisSource]}</span>
              <a className="time-card-group-link" href={buildRecordDetailHash(record.groupId, "#/records")}>
                {record.groupId}
              </a>
              <span className="time-card-timestamp">
                抽牌：{formatTimeShortDate(record.observationDate)} {record.observationTime} · {record.ruleVersion}
              </span>
            </div>

            <div className="time-card-actions">
              {!isClosed ? (
                <>
                  <button
                    className="primary-button compact-button"
                    type="button"
                    disabled={isBusy}
                    onClick={() => onRunGeminiApi(record)}
                  >
                    {isBusy ? "Gemini 分析中…" : "✦ Gemini 生成分析"}
                  </button>
                  <button
                    className="secondary-button compact-button"
                    type="button"
                    onClick={() => onCopyPrompt(record)}
                  >
                    複製指令
                  </button>
                  <button
                    className="ghost-button compact-button"
                    type="button"
                    onClick={() => onTogglePasteBox(record.groupId)}
                  >
                    {isPasteOpen ? "關閉貼回" : "貼回 Gemini 回覆"}
                  </button>
                </>
              ) : null}
              {!isLocked ? (
                <button
                  className="danger-button compact-button"
                  type="button"
                  disabled={isBusy}
                  onClick={() => onDeleteCard(record)}
                >
                  刪除
                </button>
              ) : null}
            </div>
          </div>

          {isPasteOpen ? (
            <div className="time-gemini-paste-box">
              <label>
                <span>將 Gemini 回覆（JSON 或純文字總結）貼在這裡，自動導入至各窗口資訊卡：</span>
                <textarea
                  rows={5}
                  value={pasteReplyText}
                  placeholder="貼上 Gemini 回傳的 JSON 或文字分析…"
                  onChange={(event) => onPasteReplyChange(event.target.value)}
                />
              </label>
              <div>
                <button
                  className="primary-button compact-button"
                  type="button"
                  disabled={!pasteReplyText.trim() || isBusy}
                  onClick={() => onApplyPastedGemini(record)}
                >
                  導入分析內容
                </button>
              </div>
            </div>
          ) : null}

          {record.overallSummary ? (
            <div className="time-overall-summary">
              <strong>整組客觀總結</strong>
              <p>{record.overallSummary}</p>
            </div>
          ) : null}

          <div className={`time-window-grid cols-${Math.min(5, Math.max(1, record.windows.length))}`}>
            {record.windows.map((item) => {
              const progress = calculateWindowProgress(item);
              return (
                <section
                  className={`time-window-subcard is-${progress.status}`}
                  key={`${record.groupId}-${item.order}`}
                >
                  <div className="time-window-top">
                    <strong>
                      {CIRCLED[item.order - 1] ?? `${item.order}.`}{" "}
                      {item.startDate && item.endDate
                        ? `${formatTimeShortDate(item.startDate)} – ${formatTimeShortDate(item.endDate)}`
                        : "條件牌位"}
                    </strong>
                    <span className={`time-window-status is-${progress.status}`}>
                      {progress.status === "active"
                        ? `進行中 · 剩 ${progress.remainingDays} 天`
                        : progress.status === "upcoming"
                          ? "尚未開始"
                          : progress.status === "due"
                            ? "已期滿・待結案"
                            : progress.status === "closed"
                              ? "已結案"
                              : "條件型"}
                    </span>
                  </div>

                  {item.startDate && item.endDate ? (
                    <div className="time-window-progress" aria-label={`窗口進度 ${progress.progressPercent}%`}>
                      <i style={{ width: `${progress.progressPercent}%` }} />
                    </div>
                  ) : null}

                  <div className="time-window-card-title">
                    <span className="time-window-card-name">
                      <TarotCardSuitMarker cardName={item.normalizedCardName} />
                      <strong className={getCardSuitKey(item.normalizedCardName) === "major" ? "is-major-name" : ""}>
                        {item.normalizedCardName}
                      </strong>
                    </span>
                    <span className={`records-orientation-badge is-${item.orientation}`}>
                      {item.orientationLabel}
                    </span>
                  </div>

                  <p className="time-window-question">{item.questionText}</p>

                  <div className="time-window-tags">
                    {item.symbolTags.map((tag) => (
                      <span key={tag}>{TIME_SYMBOL_TAG_LABELS[tag]}</span>
                    ))}
                  </div>

                  <div className="time-window-notes">
                    <p><b>象徵主題：</b>{item.symbolicTheme}</p>
                    <p><b>正逆位平衡：</b>{item.balanceReminder}</p>
                    <p className="is-caution"><b>不可推論：</b>{item.nonInference}</p>
                  </div>

                  <div className="time-window-outcome">
                    <label>
                      <span>期滿結果</span>
                      <select
                        value={item.outcomeCode}
                        disabled={isLocked}
                        onChange={(event) => onUpdateWindowOutcome(record, item.order, {
                          outcomeCode: event.target.value as TimeOutcomeCode,
                        })}
                      >
                        <option value="">未結案</option>
                        {(Object.entries(TIME_OUTCOME_LABELS) as Array<[Exclude<TimeOutcomeCode, "">, string]>).map(([code, label]) => (
                          <option key={code} value={code}>{label}</option>
                        ))}
                      </select>
                    </label>
                    {item.outcomeCode && item.outcomeCode !== "N" && item.outcomeCode !== "U" ? (
                      <label>
                        <span>事件日期</span>
                        <input
                          type="date"
                          value={item.outcomeDate ?? ""}
                          min={item.startDate}
                          max={item.endDate}
                          disabled={isLocked}
                          onChange={(event) => onUpdateWindowOutcome(record, item.order, {
                            outcomeDate: event.target.value,
                          })}
                        />
                      </label>
                    ) : null}
                  </div>
                </section>
              );
            })}
          </div>

          {isClosed ? (
            <section className="time-closure-note-box" aria-label="結案說明與現實覆盤紀錄">
              <div className="time-closure-head">
                <h4>✦ 結案說明與現實覆盤紀錄（同步雲端・納入研究匯出）</h4>
                <div className="time-closure-head-actions">
                  <button
                    type="button"
                    className="ghost-button compact-button"
                    onClick={() => onToggleClosureLock(record)}
                  >
                    {isLocked ? "🔓 解鎖修改窗口結果" : "🔒 重新鎖定窗口結果"}
                  </button>
                  <button
                    type="button"
                    className="primary-button compact-button"
                    disabled={isSavingNote}
                    onClick={() => onSaveClosureNote(record)}
                  >
                    {isSavingNote ? "儲存中…" : "💾 儲存結案說明"}
                  </button>
                </div>
              </div>

              <div className="time-closure-tags">
                <span className="time-closure-tags-label">快速標記（可複選）：</span>
                {TIME_CLOSURE_TAG_OPTIONS.map((tag) => {
                  const selected = (record.closureTags ?? []).includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      className={`time-closure-tag${selected ? " is-selected" : ""}`}
                      onClick={() => onToggleClosureTag(record, tag)}
                    >
                      {selected ? `✓ ${tag}` : `○ ${tag}`}
                    </button>
                  );
                })}
              </div>

              <textarea
                className="time-closure-textarea"
                rows={3}
                value={noteValue}
                placeholder="填寫本次時間窗口的實際觀察與結案總結（例如：實際期間內是否發生事件、與牌面象徵之對照、後續處理決定）……"
                onChange={(event) => onClosureNoteChange(record.groupId, event.target.value)}
              />

              <div className="time-closure-foot">
                <small>
                  {record.closedAt ? `結案時間：${record.closedAt.slice(0, 16).replace("T", " ").replace(/-/g, "/")}` : "已全數完成期滿結果登記"}
                  {" · 已自動納入「統計分析 → RNTC 現實校準儀表板」"}
                </small>
                <button
                  type="button"
                  className="ghost-button compact-button"
                  onClick={() => onCopyClosureReview(record)}
                >
                  📋 複製結案覆盤
                </button>
              </div>
            </section>
          ) : null}

          {record.reserveCards.length > 0 ? (
            <footer className="time-reserve-strip">
              <div>
                <span className="time-reserve-badge">備用牌（未納入 T 模型窗口分析）</span>
                {record.reserveCards.map((card) => (
                  <span className="time-reserve-item" key={card.order}>
                    {card.order}. <TarotCardSuitMarker cardName={card.normalizedCardName} /> {card.normalizedCardName} {card.orientationLabel}
                  </span>
                ))}
              </div>
              <small>已納入全站 5 牌資料庫統計，依 T-v1.0 隔離於窗口分析外</small>
            </footer>
          ) : null}
        </div>
      ) : null}
    </article>
  );
});
