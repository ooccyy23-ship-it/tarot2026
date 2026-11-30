import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import {
  buildArchiveEraOptions,
  normalizeSelectedEras,
  resolveMultiEraRecords,
  summarizeSelectedEras,
} from "../logic/eraFilter";
import {
  fetchAllImportedArchiveRecords,
  fetchArchiveSettings,
  getAllCachedImportedArchiveRecords,
  getCachedArchiveCloudStatus,
  getCachedArchiveSettings,
  getSelectedArchiveEras,
  setSelectedArchiveEra,
  setSelectedArchiveEras,
  subscribeArchiveSettings,
  subscribeSelectedEra,
  toggleSelectedArchiveEra,
  type ArchiveCloudStatus,
} from "../storage/archiveService";
import {
  extractArchiveSetId,
  type ArchiveEraSelection,
  type ArchiveSettings,
  type SelectableArchiveEraId,
} from "../types/archive";

export function useArchiveEra(firestoreRecords: ParsedTarotRecord[]) {
  const [settings, setSettings] = useState<ArchiveSettings>(() => getCachedArchiveSettings());
  const [cloudStatus, setCloudStatus] = useState<ArchiveCloudStatus>(() => getCachedArchiveCloudStatus());
  const [selectedErasRaw, setSelectedErasRaw] = useState<SelectableArchiveEraId[]>(() => getSelectedArchiveEras());
  const [importedBySetId, setImportedBySetId] = useState<Record<string, ParsedTarotRecord[]>>(
    () => getAllCachedImportedArchiveRecords(),
  );
  const [loadingArchiveData, setLoadingArchiveData] = useState(false);
  const [archiveError, setArchiveError] = useState("");
  const requestIdRef = useRef(0);

  useEffect(() => {
    let active = true;
    void fetchArchiveSettings().then((result) => {
      if (!active) return;
      setSettings(result.settings);
      setCloudStatus(result.cloudStatus);
    });
    const unsubSettings = subscribeArchiveSettings(() => {
      setSettings(getCachedArchiveSettings());
      setCloudStatus(getCachedArchiveCloudStatus());
    });
    const unsubEra = subscribeSelectedEra(() => {
      setSelectedErasRaw(getSelectedArchiveEras());
    });
    return () => {
      active = false;
      unsubSettings();
      unsubEra();
    };
  }, []);

  const selectedEras = useMemo(
    () => normalizeSelectedEras(selectedErasRaw, settings),
    [selectedErasRaw, settings],
  );

  const selectedErasKey = useMemo(() => selectedEras.join("|"), [selectedEras]);

  const archivedSetIdsKey = useMemo(
    () => settings.archivedSets.map((meta) => meta.id).join("|"),
    [settings.archivedSets],
  );

  // Fetch any checked imported archive sets that are not yet cached in memory
  useEffect(() => {
    const reqId = ++requestIdRef.current;
    const requestedSetIds = selectedEras
      .map((era) => extractArchiveSetId(era))
      .filter((id): id is string => Boolean(id));

    if (requestedSetIds.length === 0) {
      setLoadingArchiveData(false);
      return;
    }

    const cachedMap = getAllCachedImportedArchiveRecords();
    const missingMetas = requestedSetIds
      .filter((id) => !cachedMap[id])
      .map((id) => settings.archivedSets.find((meta) => meta.id === id))
      .filter((meta): meta is NonNullable<typeof meta> => Boolean(meta));

    if (missingMetas.length === 0) {
      setImportedBySetId((prev) => {
        const needsUpdate = requestedSetIds.some((id) => prev[id] !== cachedMap[id]);
        if (!needsUpdate) return prev;
        const next = { ...prev };
        for (const id of requestedSetIds) next[id] = cachedMap[id];
        return next;
      });
      setLoadingArchiveData(false);
      return;
    }

    setLoadingArchiveData(true);
    setArchiveError("");
    void fetchAllImportedArchiveRecords(missingMetas)
      .then((loaded) => {
        if (requestIdRef.current !== reqId) return;
        setImportedBySetId((prev) => ({ ...prev, ...cachedMap, ...loaded }));
      })
      .catch((reason) => {
        if (requestIdRef.current !== reqId) return;
        setArchiveError(reason instanceof Error ? reason.message : "無法載入歷史封存紀錄。");
      })
      .finally(() => {
        if (requestIdRef.current === reqId) setLoadingArchiveData(false);
      });
  }, [archivedSetIdsKey, selectedEras, settings.archivedSets]);

  const eraOptions = useMemo(
    () => buildArchiveEraOptions(settings, firestoreRecords),
    [firestoreRecords, settings],
  );

  const selectionSummary = useMemo(
    () => summarizeSelectedEras(eraOptions, selectedEras),
    [eraOptions, selectedEras],
  );

  const currentEraOption = selectionSummary.selectedOptions[0] ?? eraOptions[0];
  const selectedEra: ArchiveEraSelection = selectedEras.length > 1 ? "all" : (selectedEras[0] ?? "active");

  const selectAllEras = useCallback(() => {
    const allIds = eraOptions.map((opt) => opt.id as SelectableArchiveEraId);
    setSelectedArchiveEras(allIds);
  }, [eraOptions]);

  const selectSingleEra = useCallback((eraId: SelectableArchiveEraId) => {
    setSelectedArchiveEras([eraId]);
  }, []);

  const eraRecords = useMemo(() => resolveMultiEraRecords({
    firestoreRecords,
    importedRecordsBySetId: importedBySetId,
    settings,
    selectedEras,
  }), [firestoreRecords, importedBySetId, selectedEras, settings]);

  return {
    settings,
    cloudStatus,
    selectedEra,
    selectedEras,
    selectedErasKey,
    setSelectedEra: setSelectedArchiveEra,
    setSelectedEras: setSelectedArchiveEras,
    toggleEra: toggleSelectedArchiveEra,
    selectSingleEra,
    selectAllEras,
    eraOptions,
    currentEraOption,
    selectionSummary,
    isOnlyActiveEra: selectionSummary.isOnlyActive,
    eraRecords,
    loadingArchiveData,
    archiveError,
    hasMultipleEras: settings.cutoffEnabled || settings.archivedSets.length > 0,
  };
}
