import { useEffect, useMemo, useRef, useState } from "react";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import { buildArchiveEraOptions, normalizeSelectedEra, resolveEraRecords } from "../logic/eraFilter";
import {
  fetchAllImportedArchiveRecords,
  fetchArchiveSettings,
  fetchImportedArchiveRecords,
  getAllCachedImportedArchiveRecords,
  getCachedArchiveCloudStatus,
  getCachedArchiveSettings,
  getSelectedArchiveEra,
  setSelectedArchiveEra,
  subscribeArchiveSettings,
  subscribeSelectedEra,
  type ArchiveCloudStatus,
} from "../storage/archiveService";
import { extractArchiveSetId, type ArchiveEraSelection, type ArchiveSettings } from "../types/archive";

export function useArchiveEra(firestoreRecords: ParsedTarotRecord[]) {
  const [settings, setSettings] = useState<ArchiveSettings>(() => getCachedArchiveSettings());
  const [cloudStatus, setCloudStatus] = useState<ArchiveCloudStatus>(() => getCachedArchiveCloudStatus());
  const [selectedEraRaw, setSelectedEraRaw] = useState<ArchiveEraSelection>(() => getSelectedArchiveEra());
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
      setSelectedEraRaw(getSelectedArchiveEra());
    });
    return () => {
      active = false;
      unsubSettings();
      unsubEra();
    };
  }, []);

  const selectedEra = useMemo(
    () => normalizeSelectedEra(selectedEraRaw, settings),
    [selectedEraRaw, settings],
  );

  const archivedSetIdsKey = useMemo(
    () => settings.archivedSets.map((meta) => meta.id).join("|"),
    [settings.archivedSets],
  );

  useEffect(() => {
    const reqId = ++requestIdRef.current;
    const setId = extractArchiveSetId(selectedEra);
    const cachedMap = getAllCachedImportedArchiveRecords();

    if (setId) {
      if (cachedMap[setId]) {
        setImportedBySetId((prev) => (prev[setId] === cachedMap[setId] ? prev : { ...prev, [setId]: cachedMap[setId] }));
        setLoadingArchiveData(false);
        return;
      }
      setLoadingArchiveData(true);
      setArchiveError("");
      void fetchImportedArchiveRecords(setId)
        .then((items) => {
          if (requestIdRef.current !== reqId) return;
          setImportedBySetId((prev) => ({ ...prev, [setId]: items }));
        })
        .catch((reason) => {
          if (requestIdRef.current !== reqId) return;
          setArchiveError(reason instanceof Error ? reason.message : "無法載入歷史封存紀錄。");
        })
        .finally(() => {
          if (requestIdRef.current === reqId) setLoadingArchiveData(false);
        });
      return;
    }

    if (selectedEra === "all" && settings.archivedSets.length > 0) {
      const missing = settings.archivedSets.filter((meta) => !cachedMap[meta.id]);
      if (missing.length === 0) {
        setImportedBySetId((prev) => ({ ...prev, ...cachedMap }));
        setLoadingArchiveData(false);
        return;
      }
      setLoadingArchiveData(true);
      setArchiveError("");
      void fetchAllImportedArchiveRecords(missing)
        .then((loaded) => {
          if (requestIdRef.current !== reqId) return;
          setImportedBySetId((prev) => ({ ...prev, ...cachedMap, ...loaded }));
        })
        .catch((reason) => {
          if (requestIdRef.current !== reqId) return;
          setArchiveError(reason instanceof Error ? reason.message : "無法載入部分歷史封存紀錄。");
        })
        .finally(() => {
          if (requestIdRef.current === reqId) setLoadingArchiveData(false);
        });
      return;
    }

    setLoadingArchiveData(false);
  }, [archivedSetIdsKey, selectedEra]);

  const eraOptions = useMemo(
    () => buildArchiveEraOptions(settings, firestoreRecords),
    [firestoreRecords, settings],
  );

  const currentEraOption = useMemo(
    () => eraOptions.find((item) => item.id === selectedEra) ?? eraOptions[0],
    [eraOptions, selectedEra],
  );

  const eraRecords = useMemo(() => resolveEraRecords({
    firestoreRecords,
    importedRecordsBySetId: importedBySetId,
    settings,
    era: selectedEra,
  }), [firestoreRecords, importedBySetId, selectedEra, settings]);

  return {
    settings,
    cloudStatus,
    selectedEra,
    setSelectedEra: setSelectedArchiveEra,
    eraOptions,
    currentEraOption,
    eraRecords,
    loadingArchiveData,
    archiveError,
    hasMultipleEras: settings.cutoffEnabled || settings.archivedSets.length > 0,
  };
}
