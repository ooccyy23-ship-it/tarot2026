import { memo } from "react";
import { TarotCardSuitMarker } from "../../../components/ui/TarotCardSuitMarker";
import { tarotCardNames } from "../../../data/tarotCardCatalog";
import { GroupAnswerCoverageJsonModal } from "../../answerCoverage/components/GroupAnswerCoverageJsonModal";
import type { summarizeGroupAcStatus } from "../../answerCoverage/logic/answerCoverageMetrics";
import {
  RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE,
  type RntcResearchDirectionCode,
} from "../../answerCoverage/types/answerCoverage";
import { openGroupInTreeOfLife, TreeOfLifeIcon } from "../../treeOfLife/components/TreeOfLifeShortcut";
import { parseQuestionRoleTag } from "../logic/questionRoleTag";
import { formatDateForDisplay } from "../parser/observationDateTime";
import type {
  ParsedTarotRecord,
  TarotOrientation,
  TarotRecordEditableFields,
} from "../types/tarotRecord";

export interface RecordGroupCardProps {
  groupKey: string;
  groupId: string;
  groupRecords: ParsedTarotRecord[];
  fullGroupForAc: ParsedTarotRecord[];
  acStatus: ReturnType<typeof summarizeGroupAcStatus>;
  primaryDir: RntcResearchDirectionCode | null;
  detailHash: string;
  isReadOnlyEra: boolean;
  isExpanded: boolean;
  isAcImportOpen: boolean;
  copiedKind: "full" | "thoth" | "ac" | "";
  busyRecordId: string;
  editingId: string;
  editFields: TarotRecordEditableFields | null;
  onMarkDetailNavigation: () => void;
  onCopyGroupText: (groupKey: string, records: ParsedTarotRecord[], includeOrientation: boolean) => void;
  onCopyGroupAcTemplate: (groupKey: string, records: ParsedTarotRecord[]) => void;
  onToggleAcImport: (groupKey: string) => void;
  onAcImported: () => void;
  onToggleExpand: (groupKey: string) => void;
  onDeleteGroup: (summary: ParsedTarotRecord) => void;
  onStartEdit: (record: ParsedTarotRecord) => void;
  onEditFieldsChange: (fields: TarotRecordEditableFields) => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onDeleteSingleRecord: (record: ParsedTarotRecord) => void;
}

export const RecordGroupCard = memo(function RecordGroupCard({
  groupKey,
  groupId,
  groupRecords,
  fullGroupForAc,
  acStatus,
  primaryDir,
  detailHash,
  isReadOnlyEra,
  isExpanded,
  isAcImportOpen,
  copiedKind,
  busyRecordId,
  editingId,
  editFields,
  onMarkDetailNavigation,
  onCopyGroupText,
  onCopyGroupAcTemplate,
  onToggleAcImport,
  onAcImported,
  onToggleExpand,
  onDeleteGroup,
  onStartEdit,
  onEditFieldsChange,
  onSaveEdit,
  onCancelEdit,
  onDeleteSingleRecord,
}: RecordGroupCardProps) {
  const summary = groupRecords[0];
  const isOpenObservation = summary.recordType === "open_observation";
  const isArchivedReadOnly = isReadOnlyEra || Boolean(summary.archiveSetId);
  const observationTitle = isOpenObservation ? summary.observationCode ?? "無題觀測" : summary.groupTitle;
  const isCollapsed = !isExpanded;
  const primaryDirName = primaryDir
    ? (RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[primaryDir] ?? "").replace(/^\d{2}\s+/, "")
    : "";
  const recordTypeLabel = isOpenObservation ? "無題觀測" : "題組觀測";
  const importSourceLabel =
    summary.importSource === "draw_result"
      ? "系統抽牌"
      : summary.importSource === "manual_text"
        ? "手動匯入"
        : "未標記來源";

  return (
    <article
      className={`records-observation-card${isOpenObservation ? " is-open-observation" : ""}${isCollapsed ? " is-collapsed" : ""}`}
    >
      <header className="records-observation-card-header">
        <div className="records-observation-identity">
          <div className="records-observation-meta">
            {primaryDir ? (
              <span className="records-primary-dir-pill" title={`主要研究面向：${primaryDir} ${primaryDirName}`}>
                <span className="records-primary-dir-code">{primaryDir}</span>
                <span>{primaryDirName}</span>
              </span>
            ) : null}
            {acStatus.status === "na" ? (
              <a
                className="records-ac-badge is-na"
                href={detailHash}
                onClick={onMarkDetailNavigation}
                title={acStatus.tooltip}
              >
                AC 不適用
              </a>
            ) : (
              <>
                <a
                  className={`records-ac-badge ${
                    acStatus.chatgptSlots === acStatus.totalSlots && acStatus.totalSlots > 0
                      ? "is-complete"
                      : acStatus.chatgptSlots > 0
                        ? "is-partial"
                        : "is-unassessed"
                  }`}
                  href={detailHash}
                  onClick={onMarkDetailNavigation}
                  title={`ChatGPT AC：已完成 ${acStatus.chatgptSlots}/${acStatus.totalSlots} 題（${acStatus.tooltip}）`}
                >
                  {acStatus.chatgptSlots === acStatus.totalSlots && acStatus.totalSlots > 0
                    ? `✓ ChatGPT AC ${acStatus.chatgptSlots}/${acStatus.totalSlots}`
                    : acStatus.chatgptSlots > 0
                      ? `ChatGPT AC ${acStatus.chatgptSlots}/${acStatus.totalSlots}`
                      : "ChatGPT 未評"}
                </a>
                <a
                  className={`records-ac-badge ${
                    acStatus.geminiSlots === acStatus.totalSlots && acStatus.totalSlots > 0
                      ? "is-gemini-complete"
                      : acStatus.geminiSlots > 0
                        ? "is-partial"
                        : "is-unassessed"
                  }`}
                  href={detailHash}
                  onClick={onMarkDetailNavigation}
                  title={`Gemini AC：已完成 ${acStatus.geminiSlots}/${acStatus.totalSlots} 題（${acStatus.tooltip}）`}
                >
                  {acStatus.geminiSlots === acStatus.totalSlots && acStatus.totalSlots > 0
                    ? `✓ Gemini AC ${acStatus.geminiSlots}/${acStatus.totalSlots}`
                    : acStatus.geminiSlots > 0
                      ? `Gemini AC ${acStatus.geminiSlots}/${acStatus.totalSlots}`
                      : "Gemini 未評"}
                </a>
                {acStatus.isDualAiComplete ? (
                  <span className="records-ac-badge is-dual-badge" title="ChatGPT 與 Gemini 皆已完成全部題位評估">
                    ✦ 共同雙評
                  </span>
                ) : null}
              </>
            )}
            {summary.archiveSetId ? <span className="status-chip pending">歷史封存（唯讀）</span> : null}
          </div>
          <h3 title={observationTitle}>{observationTitle}</h3>
          <div className="records-observation-subline">
            <span>
              {formatDateForDisplay(summary.observationDate)} {summary.observationTime}
            </span>
            {!isOpenObservation ? (
              <>
                <span className="records-subline-dot" aria-hidden="true">·</span>
                <span title={groupId}>{groupId}</span>
              </>
            ) : null}
            <span className="records-subline-dot" aria-hidden="true">·</span>
            <span>{recordTypeLabel}</span>
            {!summary.archiveSetId ? (
              <>
                <span className="records-subline-dot" aria-hidden="true">·</span>
                <span>{importSourceLabel}</span>
              </>
            ) : null}
          </div>
        </div>
        <div className="records-group-actions">
          <div className="records-copy-seg" role="group" aria-label="快速複製牌面">
            <span className="records-copy-seg-label">複製</span>
            <button
              className={`records-copy-seg-btn${copiedKind === "full" ? " is-copied" : ""}`}
              type="button"
              title="複製完整題組與正逆位（偉特用）"
              onClick={() => onCopyGroupText(groupKey, fullGroupForAc, true)}
            >
              {copiedKind === "full" ? "✓ 已複製" : "偉特"}
            </button>
            <button
              className={`records-copy-seg-btn${copiedKind === "thoth" ? " is-copied" : ""}`}
              type="button"
              title="複製純題組與牌名，去除正逆位（托特用）"
              onClick={() => onCopyGroupText(groupKey, fullGroupForAc, false)}
            >
              {copiedKind === "thoth" ? "✓ 已複製" : "托特"}
            </button>
          </div>
          <div className="records-copy-seg" role="group" aria-label="AC 模板與匯入">
            <span className="records-copy-seg-label">AC</span>
            <button
              className={`records-copy-seg-btn${copiedKind === "ac" ? " is-copied" : ""}`}
              type="button"
              title="直接複製本組 AC Draft 0.1 JSON 模板"
              onClick={() => onCopyGroupAcTemplate(groupKey, fullGroupForAc)}
            >
              {copiedKind === "ac" ? "✓ 已複製" : "模板"}
            </button>
            <button
              className={`records-copy-seg-btn${isAcImportOpen ? " is-active" : ""}`}
              type="button"
              aria-expanded={isAcImportOpen}
              title="於列表原地展開本組 AC JSON 批次匯入抽屜"
              onClick={() => onToggleAcImport(groupKey)}
            >
              匯入
            </button>
          </div>
          <button
            className="records-icon-btn is-tree"
            type="button"
            title="直接帶入托特卡巴拉生命之樹（大樹模式）"
            aria-label="帶入生命之樹繪圖"
            onClick={() => openGroupInTreeOfLife(fullGroupForAc, {
              returnHash: window.location.hash || "#/records",
              returnLabel: "← 返回抽牌資料庫",
              onBeforeNavigate: onMarkDetailNavigation,
            })}
          >
            <TreeOfLifeIcon size={15} />
          </button>
          <a
            className="records-icon-btn is-detail"
            href={detailHash}
            onClick={onMarkDetailNavigation}
            title="查看題組詳情"
            aria-label="查看題組詳情"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </a>
          <button
            className={`records-icon-btn is-expand${isExpanded ? " is-open" : ""}`}
            type="button"
            aria-expanded={isExpanded}
            title={isExpanded ? "收合牌卡內容" : "展開牌卡內容"}
            aria-label={isExpanded ? "收合牌卡內容" : "展開牌卡內容"}
            onClick={() => onToggleExpand(groupKey)}
          >
            <svg className="records-chev" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          {!isArchivedReadOnly ? (
            <button
              className="records-icon-btn is-danger"
              type="button"
              disabled={Boolean(busyRecordId)}
              title={isOpenObservation ? "刪除觀測" : "刪除題組"}
              aria-label={isOpenObservation ? "刪除觀測" : "刪除題組"}
              onClick={() => onDeleteGroup(summary)}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 6h18" />
                <path d="M8 6V4h8v2" />
                <path d="M19 6l-1 14H6L5 6" />
              </svg>
            </button>
          ) : null}
        </div>
      </header>

      {isAcImportOpen ? (
        <div className="records-inline-ac-import">
          <GroupAnswerCoverageJsonModal
            open={true}
            mode="group"
            groupRecords={fullGroupForAc}
            onClose={() => onToggleAcImport("")}
            onImported={onAcImported}
          />
        </div>
      ) : null}

      {!isCollapsed ? (
        <div className="records-card-list" role="list" aria-label={`${observationTitle}的牌卡`}>
          <div className={`records-card-list-header${isOpenObservation ? " is-open-observation" : ""}`} aria-hidden="true">
            <span>位置</span>
            {!isOpenObservation ? <span>{summary.archiveSetId ? "牌位與現實理論意義" : "題目"}</span> : null}
            <span>牌卡結果</span>
            <span>{isArchivedReadOnly ? "狀態" : "操作"}</span>
          </div>
          {groupRecords.map((record) => {
            const editing = editingId === record.id && editFields;
            return (
              <div
                className={`records-card-row${isOpenObservation ? " is-open-observation" : ""}`}
                role="listitem"
                key={`${record.archiveSetId ?? "live"}::${record.id}`}
              >
                <div className="records-card-position">
                  <span>位置</span>
                  <strong>{String(record.position ?? record.questionOrder).padStart(2, "0")}</strong>
                </div>
                {!isOpenObservation ? (
                  <div className="records-card-question">
                    <span>{record.interpretation ? "現實理論意義" : "題目"}</span>
                    {editing ? (
                      <textarea
                        value={editFields.questionText}
                        onChange={(event) => onEditFieldsChange({ ...editFields, questionText: event.target.value })}
                      />
                    ) : record.interpretation ? (
                      <div className="records-interpretation-block">
                        <p className="records-interpretation-text">{record.interpretation}</p>
                      </div>
                    ) : (() => {
                      const parsedRole = parseQuestionRoleTag(record.questionText);
                      return (
                        <p title={record.questionText}>
                          {parsedRole.displayLabel ? (
                            <span className={`question-role-badge is-${parsedRole.roleTone}`}>
                              {parsedRole.displayLabel}
                            </span>
                          ) : null}
                          {parsedRole.cleanedText}
                        </p>
                      );
                    })()}
                  </div>
                ) : null}
                <div className="records-card-result">
                  <span>牌卡結果</span>
                  {editing ? (
                    <div className="records-card-edit-fields">
                      <select
                        aria-label="牌卡"
                        value={editFields.cardName}
                        onChange={(event) => onEditFieldsChange({ ...editFields, cardName: event.target.value })}
                      >
                        {tarotCardNames.map((name) => (
                          <option key={name}>{name}</option>
                        ))}
                      </select>
                      <select
                        aria-label="正逆位"
                        value={editFields.orientation}
                        onChange={(event) =>
                          onEditFieldsChange({ ...editFields, orientation: event.target.value as TarotOrientation })
                        }
                      >
                        <option value="upright">正位</option>
                        <option value="reversed">逆位</option>
                      </select>
                    </div>
                  ) : (
                    <div className={`records-card-result-value is-suit-${record.suit}`}>
                      <TarotCardSuitMarker cardName={record.normalizedCardName} suit={record.suit} />
                      <strong className={record.arcanaType === "major" ? "is-major-name" : ""}>{record.cardName}</strong>
                      <span className={`records-orientation-badge is-${record.orientation}`}>{record.orientationLabel}</span>
                    </div>
                  )}
                </div>
                <div className="records-card-actions">
                  {isArchivedReadOnly ? (
                    <span className="archive-readonly-tag">唯讀封存</span>
                  ) : editing ? (
                    <>
                      <button
                        className="compact-button primary-button"
                        type="button"
                        disabled={busyRecordId === record.id}
                        onClick={onSaveEdit}
                      >
                        儲存
                      </button>
                      <button className="compact-button ghost-button" type="button" onClick={onCancelEdit}>
                        取消
                      </button>
                    </>
                  ) : (
                    <>
                      <button className="compact-button secondary-button" type="button" onClick={() => onStartEdit(record)}>
                        編輯牌卡
                      </button>
                      {!isOpenObservation ? (
                        <button
                          className="compact-button ghost-button records-delete-single"
                          type="button"
                          disabled={Boolean(busyRecordId)}
                          onClick={() => onDeleteSingleRecord(record)}
                        >
                          刪除單張
                        </button>
                      ) : null}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </article>
  );
});
