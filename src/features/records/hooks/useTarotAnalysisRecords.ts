import { useEffect, useMemo, useState } from "react";
import { useArchiveEra } from "../../archive/hooks/useArchiveEra";
import { DEFAULT_TAROT_RECORD_FILTERS, filterTarotRecords } from "../logic/tarotRecordCollection";
import { analyticsScopeSummary } from "../logic/tarotRecordNavigation";
import { tarotRecordStorageErrorMessage } from "../storage/tarotRecordError";
import { getTarotRecordService } from "../storage/tarotRecordService";
import type { ParsedTarotRecord, TarotRecordFilters, TarotRecordImportSourceFilter, TarotRecordType } from "../types/tarotRecord";

export function useTarotAnalysisRecords() {
  const [rawRecords, setRawRecords] = useState<ParsedTarotRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState<TarotRecordFilters>({ ...DEFAULT_TAROT_RECORD_FILTERS });
  const calculatedAt = useMemo(() => new Date(), []);

  useEffect(() => {
    const service = getTarotRecordService();
    let active = true;
    service.listRecords()
      .then((items) => { if (active) setRawRecords(items); })
      .catch((reason) => { if (active) setError(tarotRecordStorageErrorMessage(reason)); })
      .finally(() => { if (active) setLoading(false); });
    const unsubscribe = service.subscribeRecordsChange((fresh) => {
      if (active) setRawRecords(fresh);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const archive = useArchiveEra(rawRecords);
  const records = archive.eraRecords;

  // Reset date range filters whenever switching data eras so stale bounds never hide historical data.
  useEffect(() => {
    setFilters((current) => (
      current.dateFrom || current.dateTo
        ? { ...current, dateFrom: "", dateTo: "" }
        : current
    ));
  }, [archive.selectedErasKey]);

  const sourceScope = useMemo(() => analyticsScopeSummary(records, calculatedAt), [calculatedAt, records]);
  const filteredRecords = useMemo(() => filterTarotRecords(records, filters), [filters, records]);
  const comparisonRecords = useMemo(() => filterTarotRecords(records, { ...filters, recordType: "" }), [filters, records]);
  const filteredScope = useMemo(() => analyticsScopeSummary(filteredRecords, calculatedAt), [calculatedAt, filteredRecords]);

  const updateDateFrom = (value: string) => setFilters((current) => ({
    ...current,
    dateFrom: value,
    dateTo: current.dateTo && value > current.dateTo ? value : current.dateTo,
  }));

  const updateDateTo = (value: string) => setFilters((current) => ({
    ...current,
    dateFrom: current.dateFrom && value < current.dateFrom ? value : current.dateFrom,
    dateTo: value,
  }));

  const updateRecordType = (value: TarotRecordType | "") => setFilters((current) => ({ ...current, recordType: value }));
  const updateImportSource = (value: TarotRecordImportSourceFilter) => setFilters((current) => ({ ...current, importSource: value }));

  return {
    records,
    rawRecords,
    filteredRecords,
    comparisonRecords,
    initialLoading: loading,
    loading: loading || archive.loadingArchiveData,
    error: error || archive.archiveError,
    archive,
    sourceScope,
    filteredScope,
    effectiveDateFrom: filters.dateFrom || sourceScope.dateFrom,
    effectiveDateTo: filters.dateTo || sourceScope.dateTo,
    updateDateFrom,
    updateDateTo,
    recordType: filters.recordType,
    updateRecordType,
    importSource: filters.importSource ?? "",
    updateImportSource,
    resetFilters: () => setFilters({ ...DEFAULT_TAROT_RECORD_FILTERS }),
  };
}
