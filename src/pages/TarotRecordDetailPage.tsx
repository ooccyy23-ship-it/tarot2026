import { useEffect, useMemo, useRef, useState } from "react";
import { TarotCardSuitMarker } from "../components/ui/TarotCardSuitMarker";
import { findArchivedGroupRecords } from "../features/archive/storage/archiveService";
import { CardAnswerCoveragePanel } from "../features/answerCoverage/components/CardAnswerCoveragePanel";
import { GroupAnswerCoverageJsonModal } from "../features/answerCoverage/components/GroupAnswerCoverageJsonModal";
import { GroupSelfReflectionDrawer } from "../features/selfReflection/components/GroupSelfReflectionDrawer";
import {
  AC_ASSESSMENTS_CHANGED_EVENT,
  listAssessmentsForGroup,
} from "../features/answerCoverage/storage/answerCoverageStorage";
import {
  RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE,
  type AnswerCoverageAssessment,
  type RntcResearchDirectionCode,
} from "../features/answerCoverage/types/answerCoverage";
import { RecordTypeBadge } from "../features/records/components/RecordTypeBadge";
import { ImportSourceBadge } from "../features/records/components/ImportSourceBadge";
import { copyPlainTextToClipboard, formatTarotGroupCopyText } from "../features/records/logic/formatTarotGroupCopyText";
import { buildRecordDetailHash } from "../features/records/logic/tarotRecordNavigation";
import { openGroupInTreeOfLife, TreeOfLifeIcon } from "../features/treeOfLife/components/TreeOfLifeShortcut";
import { parseQuestionRoleTag } from "../features/records/logic/questionRoleTag";
import { formatDateForDisplay } from "../features/records/parser/observationDateTime";
import { tarotRecordStorageErrorMessage } from "../features/records/storage/tarotRecordError";
import { getTarotRecordService } from "../features/records/storage/tarotRecordService";
import type { ParsedTarotRecord } from "../features/records/types/tarotRecord";

function requestedGroupId(): string {
  const query = window.location.hash.split("?")[1] ?? "";
  return new URLSearchParams(query).get("groupId") ?? "";
}

function requestedReturnHash(): string {
  const query = window.location.hash.split("?")[1] ?? "";
  const requested = new URLSearchParams(query).get("return") ?? "";
  return requested.startsWith("#/records") && !requested.startsWith("#/records/detail") ? requested : "#/records";
}

function formatDirectionName(code: RntcResearchDirectionCode): string {
  const raw = RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[code] ?? "";
  return raw.replace(/^\d{2}\s+/, "");
}

function splitQuestionLead(text: string): { lead: string | null; body: string } {
  const match = text.match(/^([^｜|]{1,24})[｜|]\s*(.+)$/);
  if (!match) return { lead: null, body: text };
  return { lead: match[1].trim(), body: match[2].trim() };
}

export function TarotRecordDetailPage() {
  const [groupId, setGroupId] = useState(requestedGroupId);
  const [returnHash, setReturnHash] = useState(requestedReturnHash);
  const [orderedGroups, setOrderedGroups] = useState<Array<{ groupId: string; groupTitle: string }>>([]);
  const [records, setRecords] = useState<ParsedTarotRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [notice, setNotice] = useState("");
  const [copiedMode, setCopiedMode] = useState<"" | "full" | "plain">("");
  const [acAssessments, setAcAssessments] = useState<AnswerCoverageAssessment[]>([]);
  const [acJsonOpen, setAcJsonOpen] = useState(false);
  const copyResetTimer = useRef<number | null>(null);

  useEffect(() => {
    const syncFromHash = () => {
      setGroupId(requestedGroupId());
      setReturnHash(requestedReturnHash());
    };
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  useEffect(() => {
    let active = true;
    void getTarotRecordService()
      .listGroups()
      .then((groups) => {
        if (active) {
          setOrderedGroups(groups.map((g) => ({ groupId: g.groupId, groupTitle: g.groupTitle })));
        }
      })
      .catch(() => {
        // Non-critical: prev/next navigation simply hides if group list unavailable.
      });
    return () => { active = false; };
  }, []);

  const currentGroupIndex = useMemo(
    () => orderedGroups.findIndex((g) => g.groupId === groupId),
    [groupId, orderedGroups],
  );
  const prevGroup = currentGroupIndex > 0 ? orderedGroups[currentGroupIndex - 1] : null;
  const nextGroup =
    currentGroupIndex >= 0 && currentGroupIndex < orderedGroups.length - 1
      ? orderedGroups[currentGroupIndex + 1]
      : null;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) {
        return;
      }
      if (event.key === "ArrowLeft" && prevGroup) {
        event.preventDefault();
        window.location.hash = buildRecordDetailHash(prevGroup.groupId, returnHash);
      } else if (event.key === "ArrowRight" && nextGroup) {
        event.preventDefault();
        window.location.hash = buildRecordDetailHash(nextGroup.groupId, returnHash);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [nextGroup, prevGroup, returnHash]);

  useEffect(() => () => {
    if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
  }, []);

  const copyGroupText = async (includeOrientation = true) => {
    setError("");
    const text = formatTarotGroupCopyText(records, { includeOrientation });
    const ok = await copyPlainTextToClipboard(text);
    if (!ok) {
      setError("無法複製到剪貼簿，請確認瀏覽器剪貼簿權限。");
      return;
    }
    setCopiedMode(includeOrientation ? "full" : "plain");
    if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
    copyResetTimer.current = window.setTimeout(() => setCopiedMode(""), 1600);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setNotice("");
    setAcJsonOpen(false);
    void getTarotRecordService()
      .listRecordsByGroup(groupId)
      .then(async (items) => {
        if (items.length > 0) return items;
        return findArchivedGroupRecords(groupId);
      })
      .then((items) => {
        if (active) {
          const sorted = [...items].sort((a, b) => a.questionOrder - b.questionOrder);
          setRecords(sorted);
          setNote(sorted[0]?.note ?? "");
          window.scrollTo({ top: 0, behavior: "auto" });
        }
      })
      .catch((reason) => {
        if (active) setError(tarotRecordStorageErrorMessage(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [groupId]);

  const first = records[0];
  const isOpenObservation = first?.recordType === "open_observation";
  const isArchivedReadOnly = Boolean(first?.archiveSetId);
  const activeArchiveSetId = first?.archiveSetId ?? null;

  const groupDirectionDisplay = useMemo(() => {
    if (!first || isOpenObservation) return null;
    const recPrimary = first.primaryResearchDirection ?? null;
    const recSecondary = [...new Set((first.secondaryResearchDirections ?? []).filter((c) => c && c !== recPrimary))].sort();
    if (recPrimary || recSecondary.length > 0) {
      return {
        primary: recPrimary as RntcResearchDirectionCode | null,
        secondary: recSecondary as RntcResearchDirectionCode[],
        sourceLabel: first.researchDirectionCodingSource === "PRE_REGISTERED" ? "事前登記" : "題組補充分類",
      };
    }
    const acWithDir = [...acAssessments]
      .reverse()
      .find((item) => Boolean(item.primaryResearchDirection) || item.secondaryResearchDirections.length > 0);
    if (acWithDir) {
      const primary = acWithDir.primaryResearchDirection ?? null;
      const secondary = [...new Set(acWithDir.secondaryResearchDirections.filter((c) => c && c !== primary))].sort();
      return {
        primary,
        secondary,
        sourceLabel: "來自 AC 評估（事後分類）",
      };
    }
    return null;
  }, [acAssessments, first, isOpenObservation]);

  useEffect(() => {
    if (!first) return;
    const refreshAc = () => {
      setAcAssessments(listAssessmentsForGroup(first.groupId, activeArchiveSetId));
    };
    refreshAc();
    window.addEventListener(AC_ASSESSMENTS_CHANGED_EVENT, refreshAc);
    window.addEventListener("storage", refreshAc);
    return () => {
      window.removeEventListener(AC_ASSESSMENTS_CHANGED_EVENT, refreshAc);
      window.removeEventListener("storage", refreshAc);
    };
  }, [activeArchiveSetId, first]);

  const saveNote = async () => {
    if (!first || !isOpenObservation || isArchivedReadOnly || savingNote) return;
    setSavingNote(true);
    setError("");
    try {
      await getTarotRecordService().updateOpenObservationNote(first.groupId, note);
      setRecords((current) => current.map((record) => ({ ...record, note: note.trim() })));
      setNote(note.trim());
      setNotice("觀測備註已更新。");
    } catch (reason) {
      setError(tarotRecordStorageErrorMessage(reason));
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <main className="content-page records-page records-detail-page detail-editorial-page">
      {/* Zone 1: Compact Single-Row Utility Bar */}
      <nav className="detail-top-bar" aria-label="紀錄詳情工具列">
        <div className="detail-crumb">
          <a className="detail-back-link" href={returnHash}>← 返回列表</a>
          <span className="detail-crumb-path">
            抽牌資料庫 / <strong>{first ? (isOpenObservation ? first.observationCode ?? first.groupId : first.groupId) : (groupId || "紀錄詳情")}</strong>
          </span>
        </div>
        {records.length > 0 ? (
          <div className="detail-top-actions">
            {prevGroup || nextGroup ? (
              <div className="records-copy-seg" role="group" aria-label="切換相鄰題組">
                {prevGroup ? (
                  <a
                    className="records-copy-seg-btn"
                    href={buildRecordDetailHash(prevGroup.groupId, returnHash)}
                    title={`上一組（較新）：${prevGroup.groupTitle}（Alt + ←）`}
                  >
                    ‹ 上一組
                  </a>
                ) : (
                  <span className="records-copy-seg-btn" style={{ opacity: 0.35, pointerEvents: "none" }} aria-disabled="true">
                    ‹ 上一組
                  </span>
                )}
                {nextGroup ? (
                  <a
                    className="records-copy-seg-btn"
                    href={buildRecordDetailHash(nextGroup.groupId, returnHash)}
                    title={`下一組（較舊）：${nextGroup.groupTitle}（Alt + →）`}
                  >
                    下一組 ›
                  </a>
                ) : (
                  <span className="records-copy-seg-btn" style={{ opacity: 0.35, pointerEvents: "none" }} aria-disabled="true">
                    下一組 ›
                  </span>
                )}
              </div>
            ) : null}
            <div className="records-copy-seg" role="group" aria-label="快速複製">
              <span className="records-copy-seg-label">複製</span>
              <button
                className={`records-copy-seg-btn${copiedMode === "full" ? " is-copied" : ""}`}
                type="button"
                title="複製完整題組與正逆位（偉特用）"
                onClick={() => void copyGroupText(true)}
              >
                {copiedMode === "full" ? "✓ 已複製" : "偉特"}
              </button>
              <button
                className={`records-copy-seg-btn${copiedMode === "plain" ? " is-copied" : ""}`}
                type="button"
                title="複製純題組與牌名，去除正逆位（托特用）"
                onClick={() => void copyGroupText(false)}
              >
                {copiedMode === "plain" ? "✓ 已複製" : "托特"}
              </button>
            </div>
            <button
              className="detail-tool-btn"
              type="button"
              title="直接將本組牌面帶入托特卡巴拉生命之樹（大樹模式）"
              onClick={() => openGroupInTreeOfLife(records, {
                returnHash: window.location.hash || "#/records",
                returnLabel: "← 返回題組詳情",
              })}
            >
              <TreeOfLifeIcon size={14} className="detail-tree-icon" />
              生命之樹
            </button>
            <button
              className={`detail-tool-btn${acJsonOpen ? " is-active" : ""}`}
              type="button"
              aria-expanded={acJsonOpen}
              onClick={() => setAcJsonOpen((value) => !value)}
            >
              AC JSON
            </button>
          </div>
        ) : null}
      </nav>

      {error ? <p className="status-message error" role="alert">{error}</p> : null}
      {notice ? <p className="status-message success" role="status">{notice}</p> : null}
      {first ? (
        <GroupAnswerCoverageJsonModal
          open={acJsonOpen}
          groupRecords={records}
          groupAssessments={acAssessments}
          onClose={() => setAcJsonOpen(false)}
          onImported={() => setAcAssessments(listAssessmentsForGroup(first.groupId, activeArchiveSetId))}
        />
      ) : null}

      {loading ? (
        <section className="panel"><p>正在讀取紀錄…</p></section>
      ) : !first ? (
        <section className="panel records-placeholder">
          <strong>找不到這筆觀測紀錄</strong>
          <p>該紀錄可能已被刪除，或網址中的觀測編號不正確。</p>
        </section>
      ) : (
        <>
          {/* Zone 2: Case Dossier Header Card */}
          <section className="panel detail-dossier">
            <div className="detail-meta-inline">
              <span className="detail-code-id">{isOpenObservation ? first.observationCode ?? first.groupId : first.groupId}</span>
              <span className="detail-dot-sep" aria-hidden="true">·</span>
              <span className="detail-datetime">
                {formatDateForDisplay(first.observationDate)}　{first.observationTime}
                {first.weekdayLabel ? `（${first.weekdayLabel}）` : ""}
              </span>
              <RecordTypeBadge recordType={first.recordType} />
              {isArchivedReadOnly ? (
                <span className="status-chip pending">歷史封存（唯讀）</span>
              ) : (
                <ImportSourceBadge importSource={first.importSource} />
              )}
              {isOpenObservation && first.drawMethod ? (
                <span className="detail-method-chip">抽牌方式：{first.drawMethod}</span>
              ) : null}
            </div>

            <h1 className="detail-dossier-title">
              {isOpenObservation ? "無題隨機觀測" : first.groupTitle}
            </h1>

            {/* Quick Spread Overview Strip */}
            <div className="detail-spread-strip" aria-label="本組牌面速覽">
              {records.map((rec) => {
                const posLabel = String(isOpenObservation ? (rec.position ?? rec.questionOrder) : rec.questionOrder).padStart(2, "0");
                const isUp = rec.orientation === "upright";
                return (
                  <button
                    key={rec.id}
                    type="button"
                    className={`detail-spread-chip is-suit-${rec.suit}`}
                    onClick={() => {
                      document.getElementById(`detail-slot-${rec.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                    }}
                  >
                    <span className="detail-spread-idx">{posLabel}</span>
                    <TarotCardSuitMarker cardName={rec.normalizedCardName} suit={rec.suit} size={12} />
                    <span className="detail-spread-name">{rec.cardName}</span>
                    <span className={`detail-spread-ori ${isUp ? "is-up" : "is-rev"}`}>
                      {isUp ? "正" : "逆"}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Single-Row Style A Unified 3D Research Direction Badges */}
            {!isOpenObservation ? (
              <div className="detail-dir-strip" aria-label="十二大研究面向">
                <span className="detail-dir-label">十二大研究面向：</span>
                {groupDirectionDisplay ? (
                  <>
                    {groupDirectionDisplay.primary ? (
                      <span className="detail-dir-badge is-primary">
                        <span className="k">主</span>
                        <span className="sep">｜</span>
                        <span>{groupDirectionDisplay.primary} {formatDirectionName(groupDirectionDisplay.primary)}</span>
                      </span>
                    ) : null}
                    {groupDirectionDisplay.secondary.map((code) => (
                      <span key={code} className="detail-dir-badge is-secondary">
                        <span className="k">次</span>
                        <span className="sep">｜</span>
                        <span>{code} {formatDirectionName(code)}</span>
                      </span>
                    ))}
                    <span className="detail-dir-badge is-source">{groupDirectionDisplay.sourceLabel}</span>
                  </>
                ) : (
                  <span className="detail-dir-badge is-empty">未分類（null）</span>
                )}
              </div>
            ) : null}
          </section>

          {/* Zone 3: Reading-First 2-Column Question × Card List */}
          <section className={`detail-reading-list${isOpenObservation ? " is-open-obs" : ""}`} aria-label="牌卡與題目明細">
            {records.map((record) => {
              const parsedRole = isOpenObservation ? null : parseQuestionRoleTag(record.questionText);
              const splitQ = isOpenObservation ? null : splitQuestionLead(parsedRole?.cleanedText ?? record.questionText);
              const posNum = String(isOpenObservation ? (record.position ?? record.questionOrder) : record.questionOrder).padStart(2, "0");
              return (
                <article
                  key={record.id}
                  id={`detail-slot-${record.id}`}
                  className={`detail-q-card is-suit-${record.suit}`}
                >
                  <div className="detail-q-main">
                    <div className="detail-q-left">
                      <div className="detail-q-head">
                        <span className="detail-q-num">{posNum}</span>
                        {parsedRole?.displayLabel ? (
                          <span className={`question-role-badge is-${parsedRole.roleTone}`}>
                            {parsedRole.displayLabel}
                          </span>
                        ) : null}
                        {isOpenObservation ? (
                          <span className="detail-q-short">無題位置 {posNum}</span>
                        ) : splitQ?.lead ? (
                          <span className="detail-q-short">{splitQ.lead}</span>
                        ) : null}
                      </div>
                      {!isOpenObservation && splitQ ? (
                        <p className="detail-q-body">{splitQ.body}</p>
                      ) : null}
                      {record.interpretation ? (
                        <p className="detail-q-interp">{record.interpretation}</p>
                      ) : null}
                    </div>

                    <div className={`detail-q-card-col is-suit-${record.suit}`}>
                      <span className="detail-card-ident">
                        <TarotCardSuitMarker cardName={record.normalizedCardName} suit={record.suit} size={16} />
                        {record.sequence ? (
                          <span className="detail-card-seq">#{String(record.sequence).padStart(2, "0")}</span>
                        ) : null}
                        <b className={`detail-card-name${record.arcanaType === "major" ? " is-major-name" : ""}`}>
                          {record.cardName}
                        </b>
                      </span>
                      <span className={`records-orientation-badge is-${record.orientation}`}>
                        {record.orientationLabel}
                      </span>
                    </div>
                  </div>

                  <div className="detail-q-ac-wrap">
                    <CardAnswerCoveragePanel
                      record={record}
                      assessments={acAssessments}
                      onSaved={() => setAcAssessments(listAssessmentsForGroup(first.groupId, activeArchiveSetId))}
                    />
                  </div>
                </article>
              );
            })}
          </section>

          {isOpenObservation && !isArchivedReadOnly ? (
            <section className="panel">
              <div className="open-observation-note-editor">
                <label htmlFor="open-observation-note">
                  <span>觀測備註</span>
                  <textarea
                    id="open-observation-note"
                    value={note}
                    placeholder="選填；備註不會被視為題目或納入題目分析。"
                    onChange={(event) => { setNote(event.target.value); setNotice(""); }}
                  />
                </label>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={savingNote || note.trim() === (first.note ?? "")}
                  onClick={() => void saveNote()}
                >
                  {savingNote ? "正在儲存…" : "儲存備註"}
                </button>
                <p className="field-hint">無題觀測建立後不能補題，也不能轉換成題組觀測。</p>
              </div>
            </section>
          ) : null}
        </>
      )}

      {first ? (
        <GroupSelfReflectionDrawer
          groupId={first.groupId}
          observationCode={first.observationCode}
          returnHash={returnHash}
        />
      ) : null}
    </main>
  );
}
