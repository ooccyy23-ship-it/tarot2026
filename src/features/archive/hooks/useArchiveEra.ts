import { useEffect, useMemo, useState } from "react";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import { buildArchiveEraOptions, normalizeSelectedEra, resolveEraRecords } from "../logic/eraFilter";
import {
  fetchAllImportedArchiveRecords,
  fetchArchiveSettings,
  fetchImportedArchiveRecords,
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
  const [importedBySetId, setImportedBySetId] = useState<Record<string, ParsedTarotRecord[]>>({});
  const [loadingArchiveData, setLoadingArchiveData] = useState(false);
  const [archiveError, setArchiveError] = useState("");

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

  useEffect(() => {
    const setId = extractArchiveSetId(selectedEra);
    if (setId) {
      if (importedBySetId[setId]) return;
      let active = true;
      setLoadingArchiveData(true);
      setArchiveError("");
      void fetchImportedArchiveRecords(setId)
        .then((items) => {
          if (active) setImportedBySetId((prev) => ({ ...prev, [setId]: items }));
        })
        .catch((reason) => {
          if (active) setArchiveError(reason instanceof Error ? reason.message : "無法載入歷史封存紀錄。");
        })
        .finally(() => {
          if (active) setLoadingArchiveData(false);
        });
      return () => { active = false; };
    }

    if (selectedEra === "all" && settings.archivedSets.length > 0) {
      const missing = settings.archivedSets.filter((meta) => !importedBySetId[meta.id]);
      if (missing.length === 0) return;
      let active = true;
      setLoadingArchiveData(true);
      setArchiveError("");
      void fetchAllImportedArchiveRecords(missing)
        .then((loaded) => {
          if (active) setImportedBySetId((prev) => ({ ...prev, ...loaded }));
        })
        .catch((reason) => {
          if (active) setArchiveError(reason instanceof Error ? reason.message : "無法載入部分歷史封存紀錄。");
        })
        .finally(() => {
          if (active) setLoadingArchiveData(false);
        });
      return () => { active = false; };
    }
  }, [importedBySetId, selectedEra, settings.archivedSets]);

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
