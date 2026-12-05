import { useMemo, useRef, useState } from "react";
import { inspectTarotBackupJson, type BackupInspectionResult } from "../../records/logic/inspectBackupJson";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import { countActiveEraRecords, countLegacyRecords, formatDisplayEraLabel } from "../logic/eraFilter";
import { parseHistoricalArchiveCsv, parseHistoricalArchiveMatrix } from "../logic/parseHistoricalArchive";
import { readXlsxFirstSheetRows } from "../logic/readXlsxRows";
import {
  activatePlanBCutoff,
  deleteImportedArchiveSet,
  disablePlanBCutoff,
  importHistoricalArchiveSet,
  nextDayIso,
  setSelectedArchiveEra,
  type ArchiveCloudStatus,
} from "../storage/archiveService";
import {
  DEFAULT_ACTIVE_ERA_LABEL,
  DEFAULT_IMPORTED_ERA_LABEL,
  DEFAULT_LEGACY_CUTOFF_DATE,
  type ArchiveSettings,
  type ParsedHistoricalArchiveResult,
} from "../types/archive";

type ArchiveManagerPanelProps = {
  settings: ArchiveSettings;
  cloudStatus: ArchiveCloudStatus;
  firestoreRecords: ParsedTarotRecord[];
  onClose: () => void;
  onExportBackup: () => Promise<void>;
  exportingBackup: boolean;
  onNotice: (message: string) => void;
};

function suggestArchiveLabel(parsed: ParsedHistoricalArchiveResult, fileName?: string): string {
  if (parsed.dateFrom.startsWith("2026-02") && parsed.dateTo.startsWith("2026-03")) {
    return DEFAULT_IMPORTED_ERA_LABEL;
  }
  if (parsed.dateFrom && parsed.dateTo) {
    return `歷史封存｜${parsed.dateFrom.slice(0, 7).replace("-", "/")}–${parsed.dateTo.slice(5, 7)}（${parsed.groupCount}組）`;
  }
  if (fileName) {
    return `歷史封存｜${fileName.replace(/\.(xlsx|csv)$/i, "")}`;
  }
  return "歷史封存資料集";
}

export function ArchiveManagerPanel({
  settings,
  cloudStatus,
  firestoreRecords,
  onClose,
  onExportBackup,
  exportingBackup,
  onNotice,
}: ArchiveManagerPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [cutoffDate, setCutoffDate] = useState(settings.legacyCutoffDate || DEFAULT_LEGACY_CUTOFF_DATE);
  const [legacyLabel, setLegacyLabel] = useState(settings.legacyEraLabel);
  const [resetRngAudit, setResetRngAudit] = useState(true);
  const [busyAction, setBusyAction] = useState("");
  const [localError, setLocalError] = useState("");

  // Import state
  const [selectedFileName, setSelectedFileName] = useState("");
  const [pastedCsv, setPastedCsv] = useState("");
  const [parsedPreview, setParsedPreview] = useState<ParsedHistoricalArchiveResult | null>(null);
  const [importLabel, setImportLabel] = useState("");
  const [backupCheckFileName, setBackupCheckFileName] = useState("");
  const [backupInspection, setBackupInspection] = useState<BackupInspectionResult | null>(null);

  const activeStartDate = useMemo(() => nextDayIso(cutoffDate), [cutoffDate]);
  const legacyPreview = useMemo(
    () => countLegacyRecords(firestoreRecords, cutoffDate),
    [cutoffDate, firestoreRecords],
  );
  const activePreview = useMemo(
    () => countActiveEraRecords(firestoreRecords, activeStartDate),
    [activeStartDate, firestoreRecords],
  );

  const handleActivateCutoff = async () => {
    if (busyAction) return;
    setBusyAction("cutoff");
    setLocalError("");
    try {
      const result = await activatePlanBCutoff({
        cutoffDate,
        activeStartDate,
        activeEraLabel: DEFAULT_ACTIVE_ERA_LABEL,
        legacyEraLabel: legacyLabel.trim() || `封存第 2 期｜${cutoffDate.replace(/-/g, "/")} 前舊公式時期`,
        resetRngAudit,
      });
      const rngNote = resetRngAudit
        ? result.rngResetStatus === "reset"
          ? "，且正逆位隨機稽核已同步歸零"
          : "，且本機隨機稽核已歸零"
        : "";
      const syncNote = result.cloudStatus === "rules_required"
        ? "（已先套用於本機；請更新 Firestore Rules 以跨裝置同步封存設定）"
        : "";
      onNotice(
        `已啟用 Plan B 歸零切點！${cutoffDate.replace(/-/g, "/")}（含）前共 ${legacyPreview.groupCount} 組已歸類為歷史封存，本期自 ${activeStartDate.replace(/-/g, "/")} 起重新計算${rngNote}${syncNote}。`,
      );
    } catch (reason) {
      setLocalError(reason instanceof Error ? reason.message : "啟用封存切點失敗。");
    } finally {
      setBusyAction("");
    }
  };

  const handleDisableCutoff = async () => {
    if (busyAction) return;
    if (!window.confirm("確定暫時解除封存切點，將雲端全部紀錄合併回目前檢視？（不會刪除任何資料，隨時可重新啟用）")) {
      return;
    }
    setBusyAction("disable-cutoff");
    setLocalError("");
    try {
      await disablePlanBCutoff();
      onNotice("已解除封存切點，目前恢復顯示雲端全部紀錄。");
    } catch (reason) {
      setLocalError(reason instanceof Error ? reason.message : "解除封存切點失敗。");
    } finally {
      setBusyAction("");
    }
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setLocalError("");
    setSelectedFileName(file.name);
    setPastedCsv("");
    setParsedPreview(null);
    setBusyAction("parse");
    try {
      const lower = file.name.toLowerCase();
      let parsed: ParsedHistoricalArchiveResult;
      if (lower.endsWith(".xlsx")) {
        const buffer = await file.arrayBuffer();
        const rows = await readXlsxFirstSheetRows(buffer);
        parsed = parseHistoricalArchiveMatrix(rows);
      } else {
        const text = await file.text();
        parsed = parseHistoricalArchiveCsv(text);
      }
      setParsedPreview(parsed);
      setImportLabel(suggestArchiveLabel(parsed, file.name));
    } catch (reason) {
      setLocalError(reason instanceof Error ? reason.message : "檔案解析失敗，請確認格式為 .xlsx 或 UTF-8 CSV。");
    } finally {
      setBusyAction("");
    }
  };

  const handleParsePastedCsv = () => {
    if (!pastedCsv.trim()) return;
    setLocalError("");
    setSelectedFileName("手動貼上 CSV");
    try {
      const parsed = parseHistoricalArchiveCsv(pastedCsv);
      setParsedPreview(parsed);
      setImportLabel(suggestArchiveLabel(parsed));
    } catch (reason) {
      setParsedPreview(null);
      setLocalError(reason instanceof Error ? reason.message : "CSV 內容解析失敗。");
    }
  };

  const handleUploadArchive = async () => {
    if (!parsedPreview || busyAction) return;
    setBusyAction("upload");
    setLocalError("");
    try {
      const result = await importHistoricalArchiveSet({
        label: importLabel.trim() || suggestArchiveLabel(parsedPreview, selectedFileName),
        fileName: selectedFileName || undefined,
        parsed: parsedPreview,
      });
      setParsedPreview(null);
      setSelectedFileName("");
      setPastedCsv("");
      setImportLabel("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      onNotice(
        `已將「${result.meta.label}」（${result.meta.groupCount} 組、${result.meta.recordCount} 張牌）安全匯入私人歷史封存區！可透過上方紀元切換器隨時回顧。`,
      );
    } catch (reason) {
      setLocalError(reason instanceof Error ? reason.message : "上傳歷史封存檔失敗。");
    } finally {
      setBusyAction("");
    }
  };

  const handleDeleteArchiveSet = async (id: string, label: string) => {
    if (busyAction) return;
    if (!window.confirm(`確定要刪除歷史封存集「${label}」？`)) return;
    if (!window.confirm(`請再次確認：刪除「${label}」後需重新上傳原始檔案才能還原。`)) return;
    setBusyAction(`delete-${id}`);
    setLocalError("");
    try {
      await deleteImportedArchiveSet(id);
      onNotice(`已刪除歷史封存集「${label}」。`);
    } catch (reason) {
      setLocalError(reason instanceof Error ? reason.message : "刪除歷史封存集失敗。");
    } finally {
      setBusyAction("");
    }
  };

  const handleInspectBackupFile = async (file: File | null) => {
    if (!file) return;
    setBackupCheckFileName(file.name);
    try {
      const text = await file.text();
      setBackupInspection(inspectTarotBackupJson(text));
    } catch {
      setBackupInspection(inspectTarotBackupJson(""));
    }
  };

  return (
    <section className="panel archive-manager-panel" aria-labelledby="archive-manager-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Era Archive &amp; Reset</p>
          <h2 id="archive-manager-title">資料封存、Plan B 歸零與歷史檔案匯入</h2>
          <p>所有舊資料皆以「非破壞性切點」封存，不會刪除任何紀錄；歷史檔僅寫入您的私人雲端帳號，預設不納入本期塔羅觀測資料，可隨時於分析頁勾選合併檢視。</p>
        </div>
        <button type="button" className="ghost-button compact-button" onClick={onClose}>
          收合面板
        </button>
      </div>

      {cloudStatus === "rules_required" ? (
        <p className="status-message warning" role="status">
          尚未在 Firebase Console 套用最新 Firestore 規則（`users/&#123;uid&#125;/settings/archive` 與 `archiveSets`）。請先貼上新版 `firestore.rules` 並發佈，即可跨裝置同步封存設定與匯入早期歷史檔。
        </p>
      ) : null}

      {localError ? <p className="status-message error" role="alert">{localError}</p> : null}

      <div className="archive-manager-grid">
        <div className="archive-manager-card">
          <div className="archive-manager-card-head">
            <span className={`status-chip ${settings.cutoffEnabled ? "verified" : "pending"}`}>
              {settings.cutoffEnabled ? "已啟用 Plan B 新紀元" : "尚未啟用歸零切點"}
            </span>
            <h3>一、封存舊公式資料並開啟 Plan B 歸零</h3>
          </div>
          <p className="archive-manager-desc">
            Plan B 公平日期時間公式自 <strong>{activeStartDate.replace(/-/g, "/")}</strong> 開始；設定切點後，<strong>{cutoffDate.replace(/-/g, "/")}（含）以前</strong> 的雲端紀錄將移至「封存第 2 期」供隨時回顧，首頁與所有統計分析預設從 0 重新累積。
          </p>

          <div className="archive-cutoff-preview">
            <div>
              <span>封存至舊公式紀元（≤ {cutoffDate.replace(/-/g, "/")}）</span>
              <strong>{legacyPreview.groupCount} 組 · {legacyPreview.recordCount} 張牌</strong>
            </div>
            <div>
              <span>保留於本期塔羅觀測資料（≥ {activeStartDate.replace(/-/g, "/")}）</span>
              <strong>{activePreview.groupCount} 組 · {activePreview.recordCount} 張牌</strong>
            </div>
          </div>

          <div className="archive-form-row">
            <label>
              <span>舊公式封存截止日（含當日）</span>
              <input
                type="date"
                value={cutoffDate}
                onChange={(event) => setCutoffDate(event.target.value)}
              />
            </label>
            <label>
              <span>封存紀元顯示名稱</span>
              <input
                type="text"
                value={legacyLabel}
                onChange={(event) => setLegacyLabel(event.target.value)}
                placeholder="封存第 2 期｜2026/07–11 舊公式時期"
              />
            </label>
          </div>

          <label className="archive-checkbox-row">
            <input
              type="checkbox"
              checked={resetRngAudit}
              onChange={(event) => setResetRngAudit(event.target.checked)}
            />
            <span>同時將正逆位隨機稽核計數（RNG Audit）歸零，自 Plan B 起重新累計</span>
          </label>

          <div className="archive-manager-actions">
            <button
              type="button"
              className="primary-button"
              disabled={Boolean(busyAction)}
              onClick={() => void handleActivateCutoff()}
            >
              {busyAction === "cutoff"
                ? "正在封存並啟用…"
                : settings.cutoffEnabled
                  ? "更新封存切點設定"
                  : `封存 ${cutoffDate.replace(/-/g, "/")} 前資料並開啟 Plan B 歸零`}
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={exportingBackup || firestoreRecords.length === 0}
              onClick={() => void onExportBackup()}
            >
              {exportingBackup ? "匯出備份中…" : "先下載完整 JSON 備份"}
            </button>
            {settings.cutoffEnabled ? (
              <button
                type="button"
                className="ghost-button"
                disabled={Boolean(busyAction)}
                onClick={() => void handleDisableCutoff()}
              >
                解除封存切點
              </button>
            ) : null}
          </div>
          <p className="field-hint">
            進行中的「T 模型時間分析」卡片會持續保留追蹤，不會因 Plan B 統計歸零而消失。
          </p>
        </div>

        <div className="archive-manager-card">
          <div className="archive-manager-card-head">
            <span className="status-chip pending">支援 .xlsx / .csv</span>
            <h3>二、匯入早期歷史封存檔（例如第一期 2026/02–03）</h3>
          </div>
          <p className="archive-manager-desc">
            直接選擇 Excel（<code>.xlsx</code>）或 CSV 檔，系統會自動辨識「序號、觀測時間、觀測組別、牌名、狀態分布、現實理論意義」並保留每張牌的解讀筆記，存入私人雲端唯讀封存區。
          </p>

          <div className="archive-upload-box">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => void handleFileChange(event.target.files?.[0] ?? null)}
            />
            {selectedFileName ? <small>已選擇：{selectedFileName}</small> : <small>可上傳第一期 .xlsx 原始檔，或系統匯出的標準 .csv 檔。</small>}
          </div>

          <details className="archive-paste-details">
            <summary>或直接貼上 CSV 純文字內容</summary>
            <textarea
              rows={4}
              value={pastedCsv}
              onChange={(event) => setPastedCsv(event.target.value)}
              placeholder="貼上包含表頭（序號,觀測時間,觀測組別,牌名,狀態分布,現實理論意義）的 CSV 文字…"
            />
            <button
              type="button"
              className="secondary-button compact-button"
              disabled={!pastedCsv.trim() || Boolean(busyAction)}
              onClick={handleParsePastedCsv}
            >
              解析貼上的 CSV
            </button>
          </details>

          {parsedPreview ? (
            <div className="archive-import-preview">
              <div className="archive-import-preview-meta">
                <strong>預覽解析成功</strong>
                <span>
                  {parsedPreview.format === "early_interpretation"
                    ? "早期解讀格式（含現實理論意義）"
                    : "系統標準匯出格式"}
                </span>
              </div>
              <p>
                日期範圍：<strong>{parsedPreview.dateFrom.replace(/-/g, "/")} – {parsedPreview.dateTo.replace(/-/g, "/")}</strong>
                {" · "}共 <strong>{parsedPreview.groupCount}</strong> 組 / <strong>{parsedPreview.recordCount}</strong> 張牌
                {parsedPreview.hasInterpretations ? " · 保留單牌現實理論意義" : ""}
              </p>
              {parsedPreview.warnings.length > 0 ? (
                <ul className="archive-warning-list">
                  {parsedPreview.warnings.slice(0, 3).map((warn) => <li key={warn}>{warn}</li>)}
                </ul>
              ) : null}
              <label>
                <span>此歷史封存紀元名稱</span>
                <input
                  type="text"
                  value={importLabel}
                  onChange={(event) => setImportLabel(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="primary-button"
                disabled={Boolean(busyAction)}
                onClick={() => void handleUploadArchive()}
              >
                {busyAction === "upload" ? "正在分塊上傳至私人雲端…" : "確認匯入至私人歷史封存區"}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {settings.archivedSets.length > 0 ? (
        <div className="archive-sets-list">
          <h3>已匯入的私人歷史封存集</h3>
          <div className="archive-sets-grid">
            {settings.archivedSets.map((setMeta) => {
              const displayLabel = formatDisplayEraLabel(setMeta.label);
              return (
              <article key={setMeta.id} className="archive-set-item">
                <div>
                  <strong>{displayLabel}</strong>
                  <p>
                    {setMeta.dateFrom.replace(/-/g, "/")} – {setMeta.dateTo.replace(/-/g, "/")}
                    {" · "}
                    {setMeta.groupCount} 組 / {setMeta.recordCount} 張牌
                    {setMeta.hasInterpretations ? " · 含現實理論意義" : ""}
                  </p>
                </div>
                <div className="archive-set-actions">
                  <button
                    type="button"
                    className="secondary-button compact-button"
                    onClick={() => {
                      setSelectedArchiveEra(`archiveSet:${setMeta.id}`);
                      onClose();
                    }}
                  >
                    立即回顧
                  </button>
                  <button
                    type="button"
                    className="danger-button compact-button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleDeleteArchiveSet(setMeta.id, displayLabel)}
                  >
                    刪除
                  </button>
                </div>
              </article>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="backup-verify-card">
        <div className="archive-manager-card-head">
          <span className="status-chip pending">本機離線驗檔 · 不上傳雲端</span>
          <h3>三、JSON 備份檔完整性檢核</h3>
        </div>
        <p className="archive-manager-desc">
          選擇過去下載的 <code>tarot-backup-YYYYMMDD.json</code> 或 <code>tarot-research-YYYYMMDD.json</code>，系統會直接在瀏覽器本機檢查格式版本、匯出範圍、題組與單牌筆數、時間分析、歷史封存集與 RNG 稽核摘要是否完整無損。
        </p>
        <div className="archive-upload-box">
          <input
            type="file"
            accept=".json,application/json"
            onChange={(event) => void handleInspectBackupFile(event.target.files?.[0] ?? null)}
          />
          {backupCheckFileName ? <small>檢核檔案：{backupCheckFileName}</small> : <small>僅於本機讀取驗證，不會覆蓋或上傳任何資料。</small>}
        </div>
        {backupInspection ? (
          backupInspection.valid ? (
            <div className="archive-import-preview">
              <div className="archive-import-preview-meta">
                <strong>
                  {backupInspection.exportScope === "selected_eras"
                    ? "研究用 JSON 結構完整 ✓"
                    : "完整備份檔結構完整 ✓"}
                </strong>
                <span>schemaVersion v{backupInspection.schemaVersion}</span>
              </div>
              {backupInspection.exportScope === "selected_eras" && backupInspection.selectionLabel ? (
                <p>
                  匯出時期範圍：<strong>{backupInspection.selectionLabel}</strong>
                </p>
              ) : null}
              <p>
                匯出時間：<strong>{backupInspection.exportedAt ? new Date(backupInspection.exportedAt).toLocaleString("zh-TW", { hour12: false }) : "未標記"}</strong>
                {" · "}日期範圍：<strong>{backupInspection.allDataDateFrom ? `${backupInspection.allDataDateFrom.replace(/-/g, "/")} – ${backupInspection.allDataDateTo.replace(/-/g, "/")}` : "—"}</strong>
              </p>
              <p>
                {backupInspection.exportScope === "selected_eras" ? "檢視紀錄：" : "雲端主庫："}
                <strong>{backupInspection.groupCount} 組</strong>（題組 {backupInspection.questionedGroupCount}／無題 {backupInspection.openObservationGroupCount}）／ <strong>{backupInspection.recordCount} 張牌</strong>
                {" · "}時間分析：<strong>{backupInspection.timeAnalysisCount} 筆</strong>
                {backupInspection.importedArchiveSetCount > 0
                  ? ` · 歷史封存集：${backupInspection.importedArchiveSetCount} 份（${backupInspection.importedArchiveGroupCount} 組／${backupInspection.importedArchiveRecordCount} 張牌，總計 ${backupInspection.totalGroupCount} 組／${backupInspection.totalRecordCount} 張牌）`
                  : ""}
              </p>
              {backupInspection.warnings.length > 0 ? (
                <ul className="archive-warning-list">
                  {backupInspection.warnings.map((warn) => <li key={warn}>{warn}</li>)}
                </ul>
              ) : null}
            </div>
          ) : (
            <p className="status-message error" role="alert">{backupInspection.errors.join(" ")}</p>
          )
        ) : null}
      </div>
    </section>
  );
}
