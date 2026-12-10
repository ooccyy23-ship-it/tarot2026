import { useEffect, useMemo, useRef, useState } from "react";
import { PageHeader } from "../components/ui/PageHeader";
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

export function TarotRecordDetailPage() {
  const groupId = useMemo(requestedGroupId, []);
  const returnHash = useMemo(requestedReturnHash, []);
  const [records, setRecords] = useState<ParsedTarotRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const [acAssessments, setAcAssessments] = useState<AnswerCoverageAssessment[]>([]);
  const [acJsonOpen, setAcJsonOpen] = useState(false);
  const copyResetTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
  }, []);

  const copyGroupText = async () => {
    setError("");
    const text = formatTarotGroupCopyText(records);
    const ok = await copyPlainTextToClipboard(text);
    if (!ok) {
      setError("無法複製到剪貼簿，請確認瀏覽器剪貼簿權限。");
      return;
    }
    setCopied(true);
    if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
    copyResetTimer.current = window.setTimeout(() => setCopied(false), 1600);
  };

  useEffect(() => {
    let active = true;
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
    <main className="content-page records-page records-detail-page">
      <PageHeader
        eyebrow="Record Detail"
        title="抽牌紀錄詳情"
        description="查看已儲存且來源可追溯的完整五張牌結果。"
        actions={(
          <>
            {records.length > 0 ? (
              <>
                <button
                  className={`secondary-button records-copy-button${copied ? " is-copied" : ""}`}
                  type="button"
                  onClick={() => void copyGroupText()}
                >
                  {copied ? "已複製" : "複製"}
                </button>
                <button
                  className="ghost-button compact-button"
                  type="button"
                  aria-expanded={acJsonOpen}
                  onClick={() => setAcJsonOpen((value) => !value)}
                >
                  AC JSON
                </button>
              </>
            ) : null}
            <a className="secondary-button button-link" href={returnHash}>返回原篩選結果</a>
          </>
        )}
      />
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
        <section className="panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{isOpenObservation ? first.observationCode ?? first.groupId : first.groupId}</p>
              <h2>{isOpenObservation ? "無題隨機觀測" : first.groupTitle}</h2>
              <p>
                {formatDateForDisplay(first.observationDate)}　{first.observationTime}
                {first.weekdayLabel ? `　${first.weekdayLabel}` : ""}
              </p>
              {!isOpenObservation ? (
                <div className="ac-direction-line">
                  <span>十二大研究面向：</span>
                  {groupDirectionDisplay ? (
                    <>
                      {groupDirectionDisplay.primary ? (
                        <strong>主｜{groupDirectionDisplay.primary} {RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[groupDirectionDisplay.primary]}</strong>
                      ) : null}
                      {groupDirectionDisplay.secondary.map((code) => (
                        <span key={code} className="ac-meta-pill">
                          次｜{code} {RNTC_RESEARCH_DIRECTION_LABEL_BY_CODE[code]}
                        </span>
                      ))}
                      <span className="ac-meta-pill is-posthoc">{groupDirectionDisplay.sourceLabel}</span>
                    </>
                  ) : (
                    <span className="ac-meta-pill">未分類（null）</span>
                  )}
                </div>
              ) : null}
              {isOpenObservation && first.drawMethod ? <p>抽牌方式：{first.drawMethod}</p> : null}
            </div>
            <div className="records-detail-heading-meta">
              <RecordTypeBadge recordType={first.recordType} />
              {isArchivedReadOnly ? <span className="status-chip pending">歷史封存（唯讀）</span> : <ImportSourceBadge importSource={first.importSource} />}
            </div>
          </div>
          <div className={`records-detail-list ${isOpenObservation ? "open-observation-detail-list" : ""}`}>
            {records.map((record) => {
              const parsedRole = isOpenObservation ? null : parseQuestionRoleTag(record.questionText);
              return (
              <article key={record.id} className={`is-suit-${record.suit}`}>
                <span>{isOpenObservation ? `位置 ${String(record.position ?? record.questionOrder).padStart(2, "0")}` : `第 ${record.questionOrder} 題`}</span>
                {isOpenObservation ? null : (
                  <strong>
                    {parsedRole?.displayLabel ? (
                      <span className={`question-role-badge is-${parsedRole.roleTone}`}>
                        {parsedRole.displayLabel}
                      </span>
                    ) : null}
                    {parsedRole?.cleanedText ?? record.questionText}
                  </strong>
                )}
                <p className="records-detail-card-line">
                  <TarotCardSuitMarker cardName={record.normalizedCardName} suit={record.suit} />
                  <span>{record.sequence ? `序號 ${String(record.sequence).padStart(2, "0")}｜` : ""}</span>
                  <b className={record.arcanaType === "major" ? "is-major-name" : ""}>{record.cardName}</b>
                  <span className={`records-orientation-badge is-${record.orientation}`}>{record.orientationLabel}</span>
                </p>
                {record.interpretation ? (
                  <p className="records-detail-interpretation">{record.interpretation}</p>
                ) : null}
                <CardAnswerCoveragePanel
                  record={record}
                  assessments={acAssessments}
                  onSaved={() => setAcAssessments(listAssessmentsForGroup(first.groupId, activeArchiveSetId))}
                />
              </article>
              );
            })}
          </div>
          {isOpenObservation && !isArchivedReadOnly ? (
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
          ) : null}
        </section>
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
