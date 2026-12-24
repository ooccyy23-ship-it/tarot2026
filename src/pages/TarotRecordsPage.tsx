import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { JsonExportDropdown } from "../features/records/components/JsonExportDropdown";
import { RecordsFilterBar, type RecordsAcStatusFilter } from "../features/records/components/RecordsFilterBar";
import { RecordGroupCard } from "../features/records/components/RecordGroupCard";
import {
  DEFAULT_TAROT_RECORD_FILTERS,
  filterTarotRecords,
  makeTarotGroupCompositeKey,
  paginateTarotRecordGroups,
  sortTarotRecords,
  sortTarotRecordsNewest,
  type TarotRecordGroupPageSize,
} from "../features/records/logic/tarotRecordCollection";
import { deleteTimeAnalysis, listCachedTimeAnalysisGroupIds } from "../features/timeAnalysis/storage/timeAnalysisService";
import { extractTimeAnalysesFromTarotRecords } from "../features/timeAnalysis/logic/parseTimeAnalysis";
import {
  buildRecordDetailHash,
  buildRecordsHash,
  filterRecordsByContainedCards,
  parseRecordFiltersFromHash,
  readTarotRecordViewState,
  summarizeFilteredRecords,
  writeTarotRecordViewState,
  type TarotRecordSortDirection,
} from "../features/records/logic/tarotRecordNavigation";
import { formatDateForDisplay } from "../features/records/parser/observationDateTime";
import { getTaipeiDateKey } from "../features/records/logic/tarotRecordDailyStatistics";
import { tarotRecordStorageErrorMessage } from "../features/records/storage/tarotRecordError";
import { getTarotRecordService } from "../features/records/storage/tarotRecordService";
import {
  createSelectedErasResearchJsonPayload,
  createTarotBackupPayload,
  downloadSelectedErasResearchJson,
  downloadTarotBackupJson,
  type ResearchAcExportTier,
  type TarotBackupEraBreakdownItem,
} from "../features/records/logic/tarotRecordBackup";
import { copyPlainTextToClipboard, formatTarotGroupCopyText } from "../features/records/logic/formatTarotGroupCopyText";
import {
  getQuestionRoleSortOrder,
  getQuestionRoleSubtitle,
  getQuestionRoleTone,
  parseQuestionRoleTag,
} from "../features/records/logic/questionRoleTag";
import {
  evaluateBackupReminder,
  loadBackupReminderState,
  recordCompletedBackup,
  snoozeBackupReminder,
} from "../features/records/storage/backupReminderStorage";
import { loadRngAuditSummary } from "../features/draw/storage/rngAuditStorage";
import { fetchCloudRngAuditSummary } from "../features/draw/storage/rngAuditCloudSync";
import {
  AC_ASSESSMENTS_CHANGED_EVENT,
  listAnswerCoverageAssessments,
} from "../features/answerCoverage/storage/answerCoverageStorage";
import {
  buildAcSlotEvaluatorMap,
  summarizeGroupAcStatus,
} from "../features/answerCoverage/logic/answerCoverageMetrics";
import { buildGroupAnswerCoverageJsonTemplate } from "../features/answerCoverage/logic/answerCoverageJson";
import {
  makeAnswerCoverageSlotKey,
  type RntcResearchDirectionCode,
} from "../features/answerCoverage/types/answerCoverage";
import { listTimeAnalyses } from "../features/timeAnalysis/storage/timeAnalysisService";
import { listSelfReflectionSupplements } from "../features/selfReflection/storage/selfReflectionStorage";
import { ArchiveManagerPanel } from "../features/archive/components/ArchiveManagerPanel";
import { EraFilterDropdown } from "../features/archive/components/EraFilterDropdown";
import { useArchiveEra } from "../features/archive/hooks/useArchiveEra";
import {
  fetchAllImportedArchiveRecordsDetailed,
  fetchArchiveSettings,
} from "../features/archive/storage/archiveService";
import { extractArchiveSetId } from "../features/archive/types/archive";
import type {
  ParsedTarotRecord,
  TarotRecordEditableFields,
  TarotRecordFilters,
  TarotSuit,
} from "../features/records/types/tarotRecord";

const orientationLabels = { upright: "正位", reversed: "逆位" } as const;
const arcanaLabels = { major: "大阿爾克那", minor: "小阿爾克那" } as const;
const suitLabels: Record<TarotSuit, string> = { major: "大阿爾克那", cups: "聖杯", swords: "寶劍", wands: "權杖", pentacles: "星幣" };
const importSourceLabels = { draw_result: "系統抽牌", manual_text: "手動匯入", unknown: "未標記來源" } as const;

export function TarotRecordsPage() {
  const initialQuery = useMemo(() => parseRecordFiltersFromHash(), []);
  const initialView = useMemo(() => readTarotRecordViewState(), []);
  const hasUrlFilters = useMemo(() => window.location.hash.includes("?"), []);
  const shouldRestoreView = initialView?.restoreOnReturn === true;
  const restoreHandled = useRef(false);
  const [notice, setNotice] = useState(initialQuery.invalidParameters.length ? "部分網址篩選條件無效，已安全忽略。" : "");
  const [error, setError] = useState("");
  const [rawRecords, setRawRecords] = useState<ParsedTarotRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(true);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [exportingSelectedJson, setExportingSelectedJson] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [lastSyncAtMs, setLastSyncAtMs] = useState<number | null>(() => getTarotRecordService().getLastRecordsSyncAtMs());
  const [, setSyncClockTick] = useState(0);
  const [backupReminderState, setBackupReminderState] = useState(() => loadBackupReminderState());
  const [archiveManagerOpen, setArchiveManagerOpen] = useState(false);
  const [busyRecordId, setBusyRecordId] = useState("");
  const initialFilters = hasUrlFilters ? initialQuery.filters : initialView?.filters ?? initialQuery.filters;
  const containedCardNames = initialQuery.containsCardNames;
  const [filters, setFilters] = useState<TarotRecordFilters>(initialFilters);
  const [searchInput, setSearchInput] = useState(initialFilters.keyword);
  const [page, setPage] = useState(shouldRestoreView ? initialView?.page ?? 1 : 1);
  const [pageSize, setPageSize] = useState<TarotRecordGroupPageSize>(initialView?.pageSize ?? 5);
  const [sortDirection, setSortDirection] = useState<TarotRecordSortDirection>(initialView?.sortDirection ?? "desc");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [editFields, setEditFields] = useState<TarotRecordEditableFields | null>(null);
  const [selectedRoleTag, setSelectedRoleTag] = useState("");
  const [onlyTimeTarot, setOnlyTimeTarot] = useState(false);
  const [primaryDirectionFilter, setPrimaryDirectionFilter] = useState<RntcResearchDirectionCode | "unassigned" | "">("");
  const [acStatusFilter, setAcStatusFilter] = useState<RecordsAcStatusFilter>("");
  const [acAssessments, setAcAssessments] = useState(() => listAnswerCoverageAssessments());
  const [copiedKey, setCopiedKey] = useState("");
  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<string>>(() => new Set());
  const [activeAcImportGroupId, setActiveAcImportGroupId] = useState("");
  const copyResetTimer = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const isTyping = Boolean(
        target
        && (target.tagName === "INPUT"
          || target.tagName === "TEXTAREA"
          || target.tagName === "SELECT"
          || target.isContentEditable),
      );
      if (event.key === "/" && !isTyping) {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (event.key === "Escape") {
        if (activeAcImportGroupId) {
          setActiveAcImportGroupId("");
        } else if (filtersOpen) {
          setFiltersOpen(false);
        } else if (editingId) {
          setEditingId("");
          setEditFields(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeAcImportGroupId, editingId, filtersOpen]);

  useEffect(() => () => {
    if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
  }, []);

  // Refresh relative "last synced" text lightly every 60s
  useEffect(() => {
    const timer = window.setInterval(() => {
      setLastSyncAtMs(getTarotRecordService().getLastRecordsSyncAtMs());
      setSyncClockTick((tick) => tick + 1);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const flashCopiedKey = (key: string) => {
    setCopiedKey(key);
    if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
    copyResetTimer.current = window.setTimeout(() => setCopiedKey(""), 1600);
  };

  const copyGroupText = async (
    groupId: string,
    groupRecords: ParsedTarotRecord[],
    includeOrientation = true,
  ) => {
    setError("");
    const text = formatTarotGroupCopyText(groupRecords, { includeOrientation });
    const copied = await copyPlainTextToClipboard(text);
    if (!copied) {
      setError("無法複製到剪貼簿，請確認瀏覽器剪貼簿權限。");
      return;
    }
    flashCopiedKey(`${groupId}:${includeOrientation ? "full" : "thoth"}`);
  };

  const copyGroupAcTemplate = async (groupId: string, groupRecords: ParsedTarotRecord[]) => {
    setError("");
    const sorted = [...groupRecords].sort((a, b) => a.questionOrder - b.questionOrder);
    const template = buildGroupAnswerCoverageJsonTemplate(sorted);
    const copied = await copyPlainTextToClipboard(JSON.stringify(template, null, 2));
    if (!copied) {
      setError("無法複製 AC JSON 模板，請確認瀏覽器剪貼簿權限。");
      return;
    }
    flashCopiedKey(`${groupId}:ac`);
  };

  const toggleGroupExpand = useCallback((groupId: string) => {
    setExpandedGroupIds((current) => {
      const next = new Set(current);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }, []);

  const handleToggleAcImport = useCallback((groupKey: string) => {
    setActiveAcImportGroupId((current) => (groupKey === "" || current === groupKey ? "" : groupKey));
  }, []);

  const handleAcImported = useCallback(() => {
    setAcAssessments(listAnswerCoverageAssessments());
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingId("");
    setEditFields(null);
  }, []);

  const acPrimaryDirectionByGroupId = useMemo(() => {
    const map = new Map<string, RntcResearchDirectionCode>();
    for (const item of acAssessments) {
      if (item.primaryResearchDirection) {
        map.set(item.groupId, item.primaryResearchDirection);
      }
    }
    return map;
  }, [acAssessments]);

  useEffect(() => {
    const service = getTarotRecordService();
    let active = true;
    setLoadingRecords(true);
    setError("");
    void service.listRecords().then((items) => {
      if (active) setRawRecords(items);
    }).catch((reason) => {
      if (active) setError(tarotRecordStorageErrorMessage(reason));
    }).finally(() => {
      if (active) setLoadingRecords(false);
    });
    const unsub = service.subscribeRecordsChange((fresh) => {
      if (active) setRawRecords(fresh);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    const refreshAc = () => setAcAssessments(listAnswerCoverageAssessments());
    window.addEventListener(AC_ASSESSMENTS_CHANGED_EVENT, refreshAc);
    window.addEventListener("storage", refreshAc);
    return () => {
      window.removeEventListener(AC_ASSESSMENTS_CHANGED_EVENT, refreshAc);
      window.removeEventListener("storage", refreshAc);
    };
  }, []);

  const archive = useArchiveEra(rawRecords);
  const records = archive.eraRecords;
  const isReadOnlyEra = archive.selectionSummary.isReadOnlySelection;

  useEffect(() => {
    setPage(1);
    setEditingId("");
    setEditFields(null);
    setSelectedRoleTag("");
  }, [archive.selectedErasKey]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setFilters((current) => current.keyword === searchInput ? current : { ...current, keyword: searchInput });
      setPage(1);
    }, 400);
    return () => window.clearTimeout(timeout);
  }, [searchInput]);

  useEffect(() => {
    window.history.replaceState(null, "", buildRecordsHash(filters, containedCardNames));
  }, [containedCardNames, filters]);

  useEffect(() => {
    writeTarotRecordViewState({ filters, page, pageSize, sortDirection, scrollY: window.scrollY, restoreOnReturn: false });
  }, [filters, page, pageSize, sortDirection]);

  useEffect(() => {
    if (loadingRecords || restoreHandled.current || !shouldRestoreView || !initialView) return;
    restoreHandled.current = true;
    window.requestAnimationFrame(() => window.scrollTo({ top: initialView.scrollY, behavior: "auto" }));
    writeTarotRecordViewState({ ...initialView, restoreOnReturn: false });
  }, [initialView, loadingRecords, shouldRestoreView]);

  const groupOptions = useMemo(() => [...new Map(records.map((record) => [
    record.groupId,
    record.recordType === "open_observation" ? record.observationCode ?? record.groupId : record.groupTitle,
  ])).entries()], [records]);
  const pairDateScopeRecords = useMemo(() => filterTarotRecords(records, {
    ...DEFAULT_TAROT_RECORD_FILTERS,
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
  }), [filters.dateFrom, filters.dateTo, records]);
  const containedRecords = useMemo(() => filterRecordsByContainedCards(pairDateScopeRecords, containedCardNames), [containedCardNames, pairDateScopeRecords]);
  const baseFilteredRecords = useMemo(() => sortTarotRecords(filterTarotRecords(containedRecords, filters), sortDirection), [containedRecords, filters, sortDirection]);
  const availableRoleTags = useMemo(() => {
    const counts = new Map<string, number>();
    baseFilteredRecords.forEach((record) => {
      if (record.recordType === "open_observation") return;
      const { roleTag } = parseQuestionRoleTag(record.questionText);
      if (!roleTag) return;
      counts.set(roleTag, (counts.get(roleTag) ?? 0) + 1);
    });
    return [...counts.entries()]
      .sort((a, b) => getQuestionRoleSortOrder(a[0]) - getQuestionRoleSortOrder(b[0]) || b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag, count]) => ({
        tag,
        subtitle: getQuestionRoleSubtitle(tag),
        count,
        tone: getQuestionRoleTone(tag),
      }));
  }, [baseFilteredRecords]);
  const acSlotEvaluatorMap = useMemo(() => buildAcSlotEvaluatorMap(acAssessments), [acAssessments]);
  const fullGroupRecordsByGroupKey = useMemo(() => {
    const map = new Map<string, ParsedTarotRecord[]>();
    records.forEach((record) => {
      const key = makeTarotGroupCompositeKey(record);
      const list = map.get(key) ?? [];
      list.push(record);
      map.set(key, list);
    });
    return map;
  }, [records]);
  const exportAcTierStats = useMemo(() => {
    const slotKeys = new Set(
      records.map((rec) => makeAnswerCoverageSlotKey(rec.id, rec.archiveSetId ?? null)),
    );
    const chatgptSlotKeys = new Set<string>();
    const geminiSlotKeys = new Set<string>();
    for (const item of acAssessments) {
      const key = makeAnswerCoverageSlotKey(item.recordId, item.archiveSetId);
      if (!slotKeys.has(key)) continue;
      if (item.evaluator === "chatgpt") chatgptSlotKeys.add(key);
      if (item.evaluator === "gemini") geminiSlotKeys.add(key);
    }
    const dualGroupKeys = new Set<string>();
    for (const rec of records) {
      const key = makeAnswerCoverageSlotKey(rec.id, rec.archiveSetId ?? null);
      if (chatgptSlotKeys.has(key) && geminiSlotKeys.has(key)) {
        dualGroupKeys.add(`${rec.archiveSetId ?? "main"}::${rec.groupId}`);
      }
    }
    return {
      chatgptAcCount: chatgptSlotKeys.size,
      geminiAcCount: geminiSlotKeys.size,
      dualGroupCount: dualGroupKeys.size,
    };
  }, [acAssessments, records]);

  const timeTarotGroupIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of extractTimeAnalysesFromTarotRecords(records)) {
      ids.add(item.groupId);
    }
    for (const groupId of listCachedTimeAnalysisGroupIds()) {
      ids.add(groupId);
    }
    return ids;
  }, [records]);

  const filteredRecords = useMemo(() => {
    let list = selectedRoleTag
      ? baseFilteredRecords.filter((record) =>
          record.recordType !== "open_observation" && parseQuestionRoleTag(record.questionText).roleTag === selectedRoleTag)
      : baseFilteredRecords;
    if (onlyTimeTarot) {
      list = list.filter((record) => timeTarotGroupIds.has(record.groupId));
    }
    if (acStatusFilter) {
      const matchingGroupKeys = new Set<string>();
      const seenGroups = new Set<string>();
      for (const rec of list) {
        const key = makeTarotGroupCompositeKey(rec);
        if (seenGroups.has(key)) continue;
        seenGroups.add(key);
        const fullGroup = fullGroupRecordsByGroupKey.get(key) ?? [rec];
        const st = summarizeGroupAcStatus(fullGroup, acSlotEvaluatorMap);
        const isMatched = (() => {
          switch (acStatusFilter) {
            case "dual_complete":
              return st.isDualAiComplete;
            case "chatgpt_complete":
              return st.status !== "na" && st.totalSlots > 0 && st.chatgptSlots === st.totalSlots;
            case "chatgpt_pending":
              return st.status !== "na" && st.totalSlots > 0 && st.chatgptSlots < st.totalSlots;
            case "gemini_complete":
              return st.status !== "na" && st.totalSlots > 0 && st.geminiSlots === st.totalSlots;
            case "gemini_pending":
              return st.status !== "na" && st.totalSlots > 0 && st.geminiSlots < st.totalSlots;
            default:
              return st.status === acStatusFilter;
          }
        })();
        if (isMatched) {
          matchingGroupKeys.add(key);
        }
      }
      list = list.filter((rec) => matchingGroupKeys.has(makeTarotGroupCompositeKey(rec)));
    }
    if (primaryDirectionFilter) {
      const matchingDirKeys = new Set<string>();
      const seenGroups = new Set<string>();
      for (const rec of list) {
        const key = makeTarotGroupCompositeKey(rec);
        if (seenGroups.has(key)) continue;
        seenGroups.add(key);
        const fullGroup = fullGroupRecordsByGroupKey.get(key) ?? [rec];
        const head = fullGroup[0] ?? rec;
        if (head.recordType === "open_observation") continue;
        const primaryDir = (head.primaryResearchDirection as RntcResearchDirectionCode | null | undefined)
          ?? acPrimaryDirectionByGroupId.get(head.groupId)
          ?? null;
        if (primaryDirectionFilter === "unassigned" ? !primaryDir : primaryDir === primaryDirectionFilter) {
          matchingDirKeys.add(key);
        }
      }
      list = list.filter((rec) => matchingDirKeys.has(makeTarotGroupCompositeKey(rec)));
    }
    return list;
  }, [acPrimaryDirectionByGroupId, acSlotEvaluatorMap, acStatusFilter, baseFilteredRecords, fullGroupRecordsByGroupKey, onlyTimeTarot, primaryDirectionFilter, selectedRoleTag, timeTarotGroupIds]);
  const paginated = useMemo(() => paginateTarotRecordGroups(filteredRecords, page, pageSize), [filteredRecords, page, pageSize]);
  const groupedPageRecords = paginated.groups;
  const recentRecord = useMemo(() => sortTarotRecordsNewest(records)[0], [records]);
  const todayStats = useMemo(() => {
    const todayKey = getTaipeiDateKey(new Date());
    const todayRecords = rawRecords.filter((rec) => rec.observationDate === todayKey);
    const groupCount = new Set(todayRecords.map((rec) => rec.groupId)).size;
    return {
      dateKey: todayKey,
      shortDate: todayKey.slice(5).replace("-", "/"),
      groupCount,
      cardCount: todayRecords.length,
    };
  }, [rawRecords]);
  const filteredSummary = useMemo(() => summarizeFilteredRecords(filteredRecords), [filteredRecords]);

  const activeFilters = useMemo(() => {
    const entries: Array<{ key: keyof TarotRecordFilters; label: string }> = [];
    if (filters.keyword) entries.push({ key: "keyword", label: `關鍵字：${filters.keyword}` });
    if (filters.dateFrom) entries.push({ key: "dateFrom", label: `起日：${filters.dateFrom.replace(/-/g, "/")}` });
    if (filters.dateTo) entries.push({ key: "dateTo", label: `迄日：${filters.dateTo.replace(/-/g, "/")}` });
    if (filters.groupId) entries.push({ key: "groupId", label: `題組：${groupOptions.find(([id]) => id === filters.groupId)?.[1] ?? filters.groupId}` });
    if (filters.cardName) entries.push({ key: "cardName", label: `牌卡：${filters.cardName}` });
    if (filters.orientation) entries.push({ key: "orientation", label: orientationLabels[filters.orientation] });
    if (filters.arcanaType) entries.push({ key: "arcanaType", label: arcanaLabels[filters.arcanaType] });
    if (filters.suit) entries.push({ key: "suit", label: `牌組：${suitLabels[filters.suit]}` });
    if (filters.recordType) entries.push({ key: "recordType", label: filters.recordType === "open_observation" ? "無題觀測" : "題組觀測" });
    if (filters.importSource) entries.push({ key: "importSource", label: `來源：${importSourceLabels[filters.importSource]}` });
    return entries;
  }, [filters, groupOptions]);

  const advancedFilterCount = useMemo(() => {
    let count = 0;
    if (filters.recordType || onlyTimeTarot) count += 1;
    if (selectedRoleTag) count += 1;
    if (filters.importSource) count += 1;
    if (filters.dateFrom) count += 1;
    if (filters.dateTo) count += 1;
    if (filters.groupId) count += 1;
    if (filters.cardName) count += 1;
    if (filters.orientation) count += 1;
    if (filters.arcanaType) count += 1;
    if (filters.suit) count += 1;
    return count;
  }, [filters, onlyTimeTarot, selectedRoleTag]);

  const updateFilter = <K extends keyof TarotRecordFilters>(key: K, value: TarotRecordFilters[K]) => {
    setFilters((current) => ({ ...current, [key]: value }));
    if (key === "keyword") setSearchInput(String(value));
    setPage(1);
  };

  const clearFilters = () => {
    setFilters(DEFAULT_TAROT_RECORD_FILTERS);
    setSearchInput("");
    setSelectedRoleTag("");
    setOnlyTimeTarot(false);
    setPrimaryDirectionFilter("");
    setAcStatusFilter("");
    setPage(1);
  };

  const markDetailNavigation = () => {
    writeTarotRecordViewState({ filters, page: paginated.page, pageSize, sortDirection, scrollY: window.scrollY, restoreOnReturn: true });
  };

  const handleManualCloudSync = async () => {
    if (syncingCloud) return;
    setSyncingCloud(true);
    setError("");
    setNotice("");
    try {
      const [freshRecords, acSync] = await Promise.all([
        getTarotRecordService().listRecords({ forceRefresh: true }),
        import("../features/answerCoverage/storage/answerCoverageCloudSync").then((m) =>
          m.syncAnswerCoverageWithCloud(undefined, { force: true }),
        ),
        import("../features/selfReflection/storage/selfReflectionCloudSync").then((m) =>
          m.syncSelfReflectionsWithCloud(undefined, { force: true }),
        ),
      ]);
      // SYS-03: Pass freshRecords directly to listTimeAnalyses to avoid stale-record race condition
      await listTimeAnalyses(freshRecords, { force: true });
      setRawRecords(freshRecords);
      setAcAssessments(listAnswerCoverageAssessments());
      setLastSyncAtMs(getTarotRecordService().getLastRecordsSyncAtMs() ?? Date.now());
      if (acSync.status === "unavailable") {
        setError(acSync.message);
      } else {
        setNotice(`已完成雲端同步：主庫 ${freshRecords.length} 筆牌卡、AC 評估 ${acSync.status === "synced" ? acSync.total : listAnswerCoverageAssessments().length} 筆。`);
      }
    } catch (reason) {
      setError(tarotRecordStorageErrorMessage(reason));
    } finally {
      setSyncingCloud(false);
    }
  };

  const exportFullBackup = async () => {
    if (exportingBackup || exportingSelectedJson) return;
    setExportingBackup(true);
    setError("");
    try {
      const service = getTarotRecordService();
      const [allGroups, allRecords, cloudFetch, archiveSettingsResult] = await Promise.all([
        service.listGroups({ forceRefresh: true }),
        service.listRecords(),
        fetchCloudRngAuditSummary(),
        fetchArchiveSettings().catch(() => ({
          settings: archive.settings,
          cloudStatus: archive.cloudStatus,
        })),
      ]);
      const latestArchiveSettings = archiveSettingsResult.settings;
      const timeAnalysisResult = await listTimeAnalyses(allRecords).catch(() => ({
        items: [],
        cloudStatus: "unavailable" as const,
      }));
      const importedFetch = latestArchiveSettings.archivedSets.length > 0
        ? await fetchAllImportedArchiveRecordsDetailed(latestArchiveSettings.archivedSets)
        : { recordsBySetId: {}, failedSetIds: [], failedSetLabels: [] };
      const payload = createTarotBackupPayload({
        groups: allGroups,
        records: allRecords,
        localRngAudit: loadRngAuditSummary(),
        cloudRngAudit: cloudFetch.status === "ready" ? cloudFetch.summary : null,
        timeAnalyses: timeAnalysisResult.items,
        answerCoverageAssessments: listAnswerCoverageAssessments(),
        selfReflectionSupplements: listSelfReflectionSupplements(),
        archiveSettings: latestArchiveSettings,
        importedArchiveRecords: latestArchiveSettings.archivedSets.length > 0 ? importedFetch.recordsBySetId : undefined,
        failedArchiveSetIds: importedFetch.failedSetIds,
      });
      downloadTarotBackupJson(payload);
      setBackupReminderState(recordCompletedBackup(payload.summary.totalGroupCount ?? payload.summary.groupCount));
      const importedRecordCount = payload.summary.importedArchiveRecordCount ?? 0;
      const importedGroupCount = payload.summary.importedArchiveGroupCount ?? 0;
      const importedText = latestArchiveSettings.archivedSets.length > 0
        ? `、歷史封存集 ${latestArchiveSettings.archivedSets.length - importedFetch.failedSetIds.length}/${latestArchiveSettings.archivedSets.length} 份（${importedGroupCount} 組／${importedRecordCount} 張牌，合計 ${payload.summary.totalGroupCount ?? payload.summary.groupCount} 組／${payload.summary.totalRecordCount ?? payload.summary.recordCount} 張牌）`
        : "";
      setNotice(`已匯出完整 JSON 備份（雲端主庫 ${payload.summary.groupCount} 組／${payload.summary.recordCount} 張牌${importedText}、時間分析 ${payload.summary.timeAnalysisCount} 筆）。`);
      if (importedFetch.failedSetLabels.length > 0) {
        setError(`注意：有 ${importedFetch.failedSetLabels.length} 份歷史封存集讀取失敗，未納入此備份檔：${importedFetch.failedSetLabels.join("、")}。請檢查網路或權限後重新匯出。`);
      }
    } catch (reason) {
      setError(tarotRecordStorageErrorMessage(reason));
    } finally {
      setExportingBackup(false);
    }
  };

  const exportSelectedErasJson = async (acTier: ResearchAcExportTier = "all") => {
    if (exportingSelectedJson || exportingBackup || records.length === 0) return;
    setExportingSelectedJson(true);
    setError("");
    try {
      const [cloudFetch, timeAnalysisResult] = await Promise.all([
        fetchCloudRngAuditSummary(),
        listTimeAnalyses(rawRecords).catch(() => ({
          items: [],
          cloudStatus: "unavailable" as const,
        })),
      ]);
      const eraBreakdown: TarotBackupEraBreakdownItem[] = archive.selectionSummary.selectedOptions.map((option) => {
        const archiveSetId = extractArchiveSetId(option.id);
        let matched: ParsedTarotRecord[];
        let source: TarotBackupEraBreakdownItem["source"];
        if (archiveSetId) {
          matched = records.filter((item) => item.archiveSetId === archiveSetId);
          source = "imported_archive";
        } else if (option.id === "legacy_firestore") {
          matched = records.filter((item) => !item.archiveSetId && item.observationDate <= archive.settings.legacyCutoffDate);
          source = "firestore_legacy";
        } else if (archive.settings.cutoffEnabled) {
          matched = records.filter((item) => !item.archiveSetId && item.observationDate >= archive.settings.activeEraStartDate);
          source = "firestore_active";
        } else {
          matched = records.filter((item) => !item.archiveSetId);
          source = "firestore_all";
        }
        const dates = matched.map((item) => item.observationDate).filter(Boolean).sort();
        return {
          eraId: option.id,
          label: option.label,
          source,
          groupCount: new Set(matched.map((item) => item.groupId)).size,
          recordCount: matched.length,
          dateFrom: dates[0] ?? "",
          dateTo: dates[dates.length - 1] ?? "",
        };
      });
      const payload = createSelectedErasResearchJsonPayload({
        records,
        selectedEraIds: archive.selectedEras,
        selectionLabel: archive.selectionSummary.fullTitle,
        eraLabels: archive.selectionSummary.selectedOptions.map((option) => option.label),
        eraBreakdown,
        localRngAudit: loadRngAuditSummary(),
        cloudRngAudit: cloudFetch.status === "ready" ? cloudFetch.summary : null,
        timeAnalyses: timeAnalysisResult.items,
        answerCoverageAssessments: listAnswerCoverageAssessments(),
        selfReflectionSupplements: listSelfReflectionSupplements(),
        archiveSettings: archive.settings,
        acExportTier: acTier,
      });
      downloadSelectedErasResearchJson(payload);
      const tierLabel = acTier === "chatgpt"
        ? "ChatGPT 評估層"
        : acTier === "gemini"
          ? "Gemini 評估層"
          : acTier === "dual_shared"
            ? "共同評估層（雙評對照）"
            : "全部研究用";
      setNotice(`已依目前勾選時期（${archive.selectionSummary.fullTitle}）匯出「${tierLabel}」JSON（${payload.summary.groupCount} 組、${payload.summary.recordCount} 張牌、${payload.summary.answerCoverageCount ?? 0} 筆 AC）。`);
    } catch (reason) {
      setError(tarotRecordStorageErrorMessage(reason));
    } finally {
      setExportingSelectedJson(false);
    }
  };

  const startEdit = (record: ParsedTarotRecord) => {
    if (isReadOnlyEra || record.archiveSetId) return;
    setEditingId(record.id);
    setEditFields({ questionText: record.questionText, cardName: record.cardName, orientation: record.orientation });
    setError("");
  };

  const saveEdit = async () => {
    if (!editingId || !editFields || busyRecordId) return;
    setBusyRecordId(editingId);
    setError("");
    try {
      const updated = await getTarotRecordService().updateRecord(editingId, editFields);
      setRawRecords((current) => current.map((record) => record.id === editingId ? updated : record));
      setEditingId("");
      setEditFields(null);
      setNotice("抽牌紀錄已更新。");
    } catch (reason) {
      setError(tarotRecordStorageErrorMessage(reason));
    } finally {
      setBusyRecordId("");
    }
  };

  const deleteSingleRecord = async (record: ParsedTarotRecord) => {
    if (isReadOnlyEra || record.archiveSetId) return;
    if (!window.confirm(`確定刪除第 ${record.questionOrder} 題「${record.cardName}${record.orientationLabel}」？刪除後題組可能不再完整。`)) return;
    if (!window.confirm("請再次確認：這筆抽牌紀錄將永久刪除。")) return;
    setBusyRecordId(record.id);
    setError("");
    try {
      await getTarotRecordService().deleteRecord(record.id);
      setRawRecords((current) => current.filter((item) => item.id !== record.id));
      setNotice("已刪除一筆抽牌紀錄。");
    } catch (reason) {
      setError(tarotRecordStorageErrorMessage(reason));
    } finally {
      setBusyRecordId("");
    }
  };

  const deleteGroup = async (record: ParsedTarotRecord) => {
    if (isReadOnlyEra || record.archiveSetId) return;
    const isOpenObservation = record.recordType === "open_observation";
    const label = isOpenObservation ? record.observationCode ?? record.groupId : record.groupTitle;
    if (!window.confirm(`確定刪除${isOpenObservation ? "無題觀測" : "題組"}「${label}」的全部紀錄？`)) return;
    if (!window.confirm(`請再次確認：${label} 及其牌卡紀錄將永久刪除。`)) return;
    setBusyRecordId(record.groupId);
    setError("");
    try {
      const deleted = await getTarotRecordService().deleteGroup(record.groupId);
      try {
        await deleteTimeAnalysis(record.groupId, false);
      } catch {
        // Ignore if this group had no linked time analysis card.
      }
      setRawRecords((current) => current.filter((item) => item.groupId !== record.groupId));
      setNotice(`已刪除${isOpenObservation ? "無題觀測" : "題組"}及 ${deleted} 筆牌卡紀錄（若有對應時間分析卡亦已同步移除）。`);
    } catch (reason) {
      setError(tarotRecordStorageErrorMessage(reason));
    } finally {
      setBusyRecordId("");
    }
  };

  const totalRawGroupCount = useMemo(
    () => new Set(rawRecords.map((record) => record.groupId)).size,
    [rawRecords],
  );
  const backupReminder = useMemo(
    () => evaluateBackupReminder(totalRawGroupCount, backupReminderState),
    [backupReminderState, totalRawGroupCount],
  );

  const isPlanBFreshEmpty = !loadingRecords
    && !archive.loadingArchiveData
    && archive.settings.cutoffEnabled
    && archive.isOnlyActiveEra
    && records.length === 0;

  return (
    <main className="content-page records-page">
      <PageHeader
        eyebrow="Records Database"
        title="抽牌資料庫"
        description="搜尋、篩選與維護已儲存的觀測紀錄及歷史封存資料。"
        actions={(
          <>
            {archive.hasMultipleEras ? (
              <EraFilterDropdown
                options={archive.eraOptions}
                selectedEras={archive.selectedEras}
                summary={archive.selectionSummary}
                onToggleEra={archive.toggleEra}
                onSelectSingleEra={archive.selectSingleEra}
                onSelectAllEras={archive.selectAllEras}
                loadingArchiveData={archive.loadingArchiveData}
                archiveError={archive.archiveError}
                onOpenManager={() => setArchiveManagerOpen((open) => !open)}
                variant="header"
              />
            ) : null}
            <button
              className="secondary-button records-header-compact-btn"
              type="button"
              disabled={syncingCloud}
              onClick={() => void handleManualCloudSync()}
              title={
                lastSyncAtMs
                  ? `上次雲端同步：${new Date(lastSyncAtMs).toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit" })}（點擊強制拉取跨裝置最新資料）`
                  : "手動向雲端強制拉取跨裝置最新牌卡、AC 評估與時間分析"
              }
            >
              {syncingCloud
                ? "同步中…"
                : (() => {
                    if (!lastSyncAtMs) return "↻ 同步雲端";
                    const diffMin = Math.floor((Date.now() - lastSyncAtMs) / 60_000);
                    const rel = diffMin < 1 ? "剛剛" : diffMin < 60 ? `${diffMin}分前` : new Date(lastSyncAtMs).toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit" });
                    return `↻ 同步雲端 · ${rel}`;
                  })()}
            </button>
            <button
              className="secondary-button records-header-compact-btn"
              type="button"
              aria-expanded={archiveManagerOpen}
              onClick={() => setArchiveManagerOpen((open) => !open)}
            >
              {archiveManagerOpen ? "收合封存管理" : "封存與歸零"}
            </button>
            <JsonExportDropdown
              selectionLabel={archive.selectionSummary.pillLabel || archive.selectionSummary.fullTitle}
              selectedGroupCount={groupOptions.length}
              selectedRecordCount={records.length}
              chatgptAcCount={exportAcTierStats.chatgptAcCount}
              geminiAcCount={exportAcTierStats.geminiAcCount}
              dualGroupCount={exportAcTierStats.dualGroupCount}
              exportingSelected={exportingSelectedJson}
              exportingFull={exportingBackup}
              disabledSelected={loadingRecords || archive.loadingArchiveData || records.length === 0}
              disabledFull={loadingRecords || (rawRecords.length === 0 && archive.settings.archivedSets.length === 0)}
              onExportSelected={(tier) => void exportSelectedErasJson(tier)}
              onExportFull={() => void exportFullBackup()}
            />
          </>
        )}
      />

      {error ? <p className="status-message error" role="alert">{error}</p> : null}
      {notice ? <p className="status-message success" role="status">{notice}</p> : null}

      {!loadingRecords && backupReminder.shouldRemind ? (
        <div className="backup-reminder-bar" role="status">
          <div>
            <strong>定期備份提醒</strong>
            <p>{backupReminder.message}</p>
          </div>
          <div className="backup-reminder-actions">
            <button
              type="button"
              className="secondary-button compact-button"
              disabled={exportingBackup}
              onClick={() => void exportFullBackup()}
            >
              {exportingBackup ? "備份匯出中…" : "立即下載 JSON 備份"}
            </button>
            <button
              type="button"
              className="ghost-button compact-button"
              onClick={() => setBackupReminderState(snoozeBackupReminder())}
            >
              7 天後再提醒
            </button>
          </div>
        </div>
      ) : null}

      {archiveManagerOpen ? (
        <ArchiveManagerPanel
          settings={archive.settings}
          cloudStatus={archive.cloudStatus}
          firestoreRecords={rawRecords}
          onClose={() => setArchiveManagerOpen(false)}
          onExportBackup={exportFullBackup}
          exportingBackup={exportingBackup}
          onNotice={setNotice}
        />
      ) : null}

      {/* Slim 1-Line KPI Strip */}
      <section className="panel records-slim-kpi-strip" aria-label="抽牌資料摘要">
        <div className="records-slim-kpi-items">
          <span className={`records-slim-kpi ${todayStats.groupCount >= 5 ? "is-amber" : "is-gold"}`}>
            ✦ 今日（{todayStats.shortDate}）觀測題數共 <strong>{todayStats.groupCount}</strong> 組
            {todayStats.cardCount > 0 ? (
              <em className="records-slim-latest-card">· {todayStats.cardCount} 張牌</em>
            ) : null}
          </span>
          <span className="records-slim-divider" aria-hidden="true" />
          <span className="records-slim-kpi is-violet">
            ◷ 最近一筆{" "}
            <strong>{recentRecord ? formatDateForDisplay(recentRecord.observationDate) : "尚無資料"}</strong>
            {recentRecord ? (
              <em className="records-slim-latest-card">
                {recentRecord.observationTime} · {recentRecord.cardName}{recentRecord.orientationLabel}
              </em>
            ) : null}
          </span>
        </div>
        <div className="records-slim-kpi-right">
          <span className="records-count-chip" aria-live="polite">
            <strong>{filteredSummary.appearances} 張牌</strong>
            <i aria-hidden="true">·</i>
            <span>{filteredSummary.groups} 筆觀測</span>
          </span>
          {groupedPageRecords.length > 0 ? (() => {
            const allExpanded = groupedPageRecords.every(({ groupKey }) => expandedGroupIds.has(groupKey));
            return (
              <button
                type="button"
                className="records-slim-expand-pill"
                onClick={() => {
                  if (allExpanded) {
                    setExpandedGroupIds((current) => {
                      const next = new Set(current);
                      groupedPageRecords.forEach(({ groupKey }) => next.delete(groupKey));
                      return next;
                    });
                  } else {
                    setExpandedGroupIds((current) => {
                      const next = new Set(current);
                      groupedPageRecords.forEach(({ groupKey }) => next.add(groupKey));
                      return next;
                    });
                  }
                }}
              >
                {allExpanded ? "▴ 收合全部" : "▾ 展開本頁全部"}
              </button>
            );
          })() : null}
        </div>
      </section>

      <section className="panel records-table-panel records-table-panel-compact" aria-label="已儲存紀錄列表">
        {containedCardNames.length ? (
          <div className="records-pair-filter-summary">
            <div><span>共同出現條件</span><strong>{containedCardNames.join(" × ")}</strong></div>
            <p>共 {containedCardNames.length === 2 ? new Set(containedRecords.map((record) => record.groupId)).size : containedRecords.filter((record) => record.normalizedCardName === containedCardNames[0]).length} 次共同出現 · 涉及 {new Set(containedRecords.map((record) => record.groupId)).size} 組題組</p>
            <a className="ghost-button compact-button button-link" href="#/cooccurrence">返回共現分析</a>
          </div>
        ) : null}
        <RecordsFilterBar
          searchInput={searchInput}
          searchInputRef={searchInputRef}
          onSearchInputChange={setSearchInput}
          onSearchSubmit={() => updateFilter("keyword", searchInput)}
          primaryDirectionFilter={primaryDirectionFilter}
          onPrimaryDirectionFilterChange={(value) => {
            setPrimaryDirectionFilter(value);
            setPage(1);
          }}
          acStatusFilter={acStatusFilter}
          onAcStatusFilterChange={(value) => {
            setAcStatusFilter(value);
            setPage(1);
          }}
          sortDirection={sortDirection}
          onSortDirectionChange={(value) => {
            setSortDirection(value);
            setPage(1);
          }}
          filtersOpen={filtersOpen}
          onToggleFiltersOpen={() => setFiltersOpen((value) => !value)}
          onCloseFiltersOpen={() => setFiltersOpen(false)}
          advancedFilterCount={advancedFilterCount}
          onlyTimeTarot={onlyTimeTarot}
          onOnlyTimeTarotChange={(value) => {
            setOnlyTimeTarot(value);
            setPage(1);
          }}
          filters={filters}
          onUpdateFilter={updateFilter}
          groupOptions={groupOptions}
          selectedRoleTag={selectedRoleTag}
          onSelectedRoleTagChange={(value) => {
            setSelectedRoleTag(value);
            setPage(1);
          }}
          availableRoleTags={availableRoleTags}
          activeFilters={activeFilters}
          onClearFilters={clearFilters}
        />

        {loadingRecords || archive.loadingArchiveData ? (
          <div className="records-placeholder">
            <strong>{activeFilters.length ? "正在載入相關紀錄…" : "正在載入抽牌紀錄…"}</strong>
          </div>
        ) : isPlanBFreshEmpty ? (
          <EmptyState
            title={`本期塔羅觀測資料已歸零就緒（${archive.settings.activeEraStartDate.replace(/-/g, "/")} 起）`}
            description="目前尚無本期的新抽牌紀錄。所有舊公式紀錄與歷史封存檔均已完整保留，可透過上方「檢視紀元」下拉選單隨時回顧或合併檢視。"
            action={(
              <div className="archive-empty-actions">
                <a className="primary-button button-link" href="#/draw">前往抽牌工具</a>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => archive.selectSingleEra("legacy_firestore")}
                >
                  回顧封存舊公式資料
                </button>
              </div>
            )}
          />
        ) : paginated.totalGroups === 0 ? (
          <EmptyState
            title="沒有符合篩選條件的紀錄"
            description="請調整或清除篩選條件；尚未建立資料時可先匯入一個完整題組。"
            action={<button className="secondary-button" type="button" onClick={clearFilters}>清除篩選</button>}
          />
        ) : (
          <div className="records-observation-list">
            {groupedPageRecords.map(({ groupKey, groupId, records: groupRecords }) => {
              const summary = groupRecords[0];
              const isOpenObservation = summary.recordType === "open_observation";
              const detailHash = buildRecordDetailHash(groupId, buildRecordsHash(filters, containedCardNames));
              const fullGroupForAc = fullGroupRecordsByGroupKey.get(groupKey) ?? groupRecords;
              const acStatus = summarizeGroupAcStatus(fullGroupForAc, acSlotEvaluatorMap);
              const primaryDir = !isOpenObservation
                ? ((summary.primaryResearchDirection as RntcResearchDirectionCode | null | undefined)
                  ?? acPrimaryDirectionByGroupId.get(groupId)
                  ?? null)
                : null;
              const copiedKind =
                copiedKey === `${groupKey}:full`
                  ? "full"
                  : copiedKey === `${groupKey}:thoth`
                    ? "thoth"
                    : copiedKey === `${groupKey}:ac`
                      ? "ac"
                      : "";
              const groupHasEditing = Boolean(editingId) && groupRecords.some((r) => r.id === editingId);
              return (
                <RecordGroupCard
                  key={groupKey}
                  groupKey={groupKey}
                  groupId={groupId}
                  groupRecords={groupRecords}
                  fullGroupForAc={fullGroupForAc}
                  acStatus={acStatus}
                  primaryDir={primaryDir}
                  detailHash={detailHash}
                  isReadOnlyEra={isReadOnlyEra}
                  isExpanded={expandedGroupIds.has(groupKey)}
                  isAcImportOpen={activeAcImportGroupId === groupKey}
                  copiedKind={copiedKind}
                  busyRecordId={busyRecordId}
                  editingId={groupHasEditing ? editingId : ""}
                  editFields={groupHasEditing ? editFields : null}
                  onMarkDetailNavigation={markDetailNavigation}
                  onCopyGroupText={(gk, recs, inc) => void copyGroupText(gk, recs, inc)}
                  onCopyGroupAcTemplate={(gk, recs) => void copyGroupAcTemplate(gk, recs)}
                  onToggleAcImport={handleToggleAcImport}
                  onAcImported={handleAcImported}
                  onToggleExpand={toggleGroupExpand}
                  onDeleteGroup={(s) => void deleteGroup(s)}
                  onStartEdit={startEdit}
                  onEditFieldsChange={setEditFields}
                  onSaveEdit={() => void saveEdit()}
                  onCancelEdit={handleCancelEdit}
                  onDeleteSingleRecord={(r) => void deleteSingleRecord(r)}
                />
              );
            })}
          </div>
        )}
        <div className="records-pagination">
          <label>每頁 <select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value) as TarotRecordGroupPageSize); setPage(1); }}><option value="5">5</option><option value="10">10</option><option value="20">20</option></select> 組題組</label>
          <span>第 {paginated.page} / {paginated.totalPages} 頁（共 {paginated.totalGroups} 組）</span>
          <div>
            <button className="ghost-button compact-button" type="button" disabled={paginated.page <= 1} onClick={() => setPage((current) => current - 1)}>上一頁</button>
            <button className="ghost-button compact-button" type="button" disabled={paginated.page >= paginated.totalPages} onClick={() => setPage((current) => current + 1)}>下一頁</button>
          </div>
        </div>
      </section>
    </main>
  );
}
