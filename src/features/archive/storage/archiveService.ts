import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromCache,
  getDocsFromServer,
  serverTimestamp,
  setDoc,
  Timestamp,
  writeBatch,
  type DocumentData,
  type Firestore,
} from "firebase/firestore";
import { getAllowedUid, isAllowedUid } from "../../auth/authAccess";
import { getFirebaseAuth } from "../../../lib/firebase";
import { getFirestoreDatabase } from "../../../lib/firestore";
import { clearRngAuditLog } from "../../draw/storage/rngAuditStorage";
import { resetCloudRngAuditSummary } from "../../draw/storage/rngAuditCloudSync";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import {
  createDefaultArchiveSettings,
  DEFAULT_ACTIVE_ERA_LABEL,
  DEFAULT_ACTIVE_ERA_START_DATE,
  DEFAULT_LEGACY_CUTOFF_DATE,
  DEFAULT_LEGACY_ERA_LABEL,
  type ArchiveEraSelection,
  type ArchiveSettings,
  type ImportedArchiveSetMeta,
  type ParsedHistoricalArchiveResult,
  type SelectableArchiveEraId,
} from "../types/archive";

const ARCHIVE_SETTINGS_LOCAL_KEY = "tarot2026:archive-settings:v1";
const SELECTED_ERA_SESSION_KEY = "tarot2026:selected-era:v1";
const SELECTED_ERAS_SESSION_KEY = "tarot2026:selected-eras:v2";
const CHUNK_SIZE = 80;

export type ArchiveCloudStatus = "synced" | "rules_required" | "unavailable";

const memoryChunkCache = new Map<string, ParsedTarotRecord[]>();
const inFlightChunkFetches = new Map<string, Promise<ParsedTarotRecord[]>>();
let cachedSettings: ArchiveSettings | null = null;
let hasFetchedCloudSettings = false;
let inFlightSettingsFetch: Promise<{ settings: ArchiveSettings; cloudStatus: ArchiveCloudStatus }> | null = null;
let cachedCloudStatus: ArchiveCloudStatus = "synced";
let currentSelectedEras: SelectableArchiveEraId[] = readInitialSelectedEras();

export function getAllCachedImportedArchiveRecords(): Record<string, ParsedTarotRecord[]> {
  return Object.fromEntries(memoryChunkCache.entries());
}

const settingsListeners = new Set<() => void>();
const eraListeners = new Set<() => void>();

function notifySettingsListeners() {
  settingsListeners.forEach((listener) => listener());
}

function notifyEraListeners() {
  eraListeners.forEach((listener) => listener());
}

function isSelectableEraId(value: unknown): value is SelectableArchiveEraId {
  return value === "active"
    || value === "legacy_firestore"
    || (typeof value === "string" && value.startsWith("archiveSet:") && value.length > "archiveSet:".length);
}

function readInitialSelectedEras(): SelectableArchiveEraId[] {
  if (typeof window === "undefined") return ["active"];
  try {
    const rawList = window.sessionStorage.getItem(SELECTED_ERAS_SESSION_KEY);
    if (rawList) {
      const parsed = JSON.parse(rawList);
      if (Array.isArray(parsed)) {
        const cleaned = parsed.filter(isSelectableEraId);
        if (cleaned.length > 0) return [...new Set(cleaned)];
      }
    }
    const legacyRaw = window.sessionStorage.getItem(SELECTED_ERA_SESSION_KEY);
    if (isSelectableEraId(legacyRaw)) {
      return [legacyRaw];
    }
  } catch {
    // Ignore sessionStorage unavailability.
  }
  return ["active"];
}

export function getSelectedArchiveEras(): SelectableArchiveEraId[] {
  return currentSelectedEras;
}

export function setSelectedArchiveEras(next: SelectableArchiveEraId[]): void {
  const deduped = [...new Set(next.filter(isSelectableEraId))];
  const normalized: SelectableArchiveEraId[] = deduped.length > 0 ? deduped : ["active"];
  if (
    normalized.length === currentSelectedEras.length
    && normalized.every((id, index) => id === currentSelectedEras[index])
  ) {
    return;
  }
  currentSelectedEras = normalized;
  try {
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(SELECTED_ERAS_SESSION_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Ignore sessionStorage errors.
  }
  notifyEraListeners();
}

export function toggleSelectedArchiveEra(eraId: SelectableArchiveEraId): void {
  if (currentSelectedEras.includes(eraId)) {
    if (currentSelectedEras.length <= 1) return; // Always keep at least 1 era selected
    setSelectedArchiveEras(currentSelectedEras.filter((item) => item !== eraId));
  } else {
    setSelectedArchiveEras([...currentSelectedEras, eraId]);
  }
}

export function getSelectedArchiveEra(): ArchiveEraSelection {
  return currentSelectedEras.length > 1 ? "all" : (currentSelectedEras[0] ?? "active");
}

export function setSelectedArchiveEra(next: ArchiveEraSelection): void {
  if (next === "all") {
    const settings = getCachedArchiveSettings();
    const allIds: SelectableArchiveEraId[] = ["active"];
    if (settings.cutoffEnabled) allIds.push("legacy_firestore");
    for (const meta of settings.archivedSets) {
      allIds.push(`archiveSet:${meta.id}`);
    }
    setSelectedArchiveEras(allIds);
    return;
  }
  setSelectedArchiveEras([next]);
}

export function subscribeSelectedEra(listener: () => void): () => void {
  eraListeners.add(listener);
  return () => eraListeners.delete(listener);
}

export function subscribeArchiveSettings(listener: () => void): () => void {
  settingsListeners.add(listener);
  return () => settingsListeners.delete(listener);
}

export function getCachedArchiveSettings(): ArchiveSettings {
  if (cachedSettings) return cachedSettings;
  const local = loadLocalArchiveSettings();
  if (local) {
    cachedSettings = local;
    return local;
  }
  return createDefaultArchiveSettings();
}

export function getCachedArchiveCloudStatus(): ArchiveCloudStatus {
  return cachedCloudStatus;
}

function getAuthorizedUid(): string | null {
  try {
    const uid = getFirebaseAuth().currentUser?.uid;
    if (!uid || !isAllowedUid(uid, getAllowedUid())) return null;
    return uid;
  } catch {
    return null;
  }
}

function isPermissionDeniedError(reason: unknown): boolean {
  const code = typeof reason === "object" && reason !== null && "code" in reason
    ? String((reason as { code?: unknown }).code)
    : "";
  return code === "permission-denied" || code === "PERMISSION_DENIED";
}

function settingsDocRef(db: Firestore, userId: string) {
  return doc(db, "users", userId, "settings", "archive");
}

function archiveSetDocRef(db: Firestore, userId: string, archiveId: string) {
  return doc(db, "users", userId, "archiveSets", archiveId);
}

function archiveChunksCollectionRef(db: Firestore, userId: string, archiveId: string) {
  return collection(db, "users", userId, "archiveSets", archiveId, "chunks");
}

function parseTimestamp(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === "string") return value;
  return "";
}

function parseArchiveSetMeta(raw: unknown): ImportedArchiveSetMeta | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  if (typeof data.id !== "string" || typeof data.label !== "string") return null;
  return {
    id: data.id,
    label: data.label,
    fileName: typeof data.fileName === "string" ? data.fileName : undefined,
    dateFrom: typeof data.dateFrom === "string" ? data.dateFrom : "",
    dateTo: typeof data.dateTo === "string" ? data.dateTo : "",
    groupCount: Math.max(0, Math.floor(Number(data.groupCount) || 0)),
    recordCount: Math.max(0, Math.floor(Number(data.recordCount) || 0)),
    hasInterpretations: Boolean(data.hasInterpretations),
    chunkCount: Math.max(0, Math.floor(Number(data.chunkCount) || 0)),
    importedAt: parseTimestamp(data.importedAt),
  };
}

function parseArchiveSettingsDoc(data: DocumentData | undefined): ArchiveSettings {
  const defaults = createDefaultArchiveSettings();
  if (!data || typeof data !== "object") return defaults;
  const sets = Array.isArray(data.archivedSets)
    ? data.archivedSets.map(parseArchiveSetMeta).filter((item): item is ImportedArchiveSetMeta => item !== null)
    : [];
  return {
    schemaVersion: 1,
    cutoffEnabled: Boolean(data.cutoffEnabled),
    legacyCutoffDate: typeof data.legacyCutoffDate === "string" && data.legacyCutoffDate
      ? data.legacyCutoffDate
      : DEFAULT_LEGACY_CUTOFF_DATE,
    activeEraStartDate: typeof data.activeEraStartDate === "string" && data.activeEraStartDate
      ? data.activeEraStartDate
      : DEFAULT_ACTIVE_ERA_START_DATE,
    activeEraLabel: typeof data.activeEraLabel === "string" && data.activeEraLabel
      ? data.activeEraLabel
      : DEFAULT_ACTIVE_ERA_LABEL,
    legacyEraLabel: typeof data.legacyEraLabel === "string" && data.legacyEraLabel
      ? data.legacyEraLabel
      : DEFAULT_LEGACY_ERA_LABEL,
    rngAuditResetAt: typeof data.rngAuditResetAt === "string" ? data.rngAuditResetAt : undefined,
    archivedSets: sets,
    updatedAt: parseTimestamp(data.updatedAt),
  };
}

function loadLocalArchiveSettings(): ArchiveSettings | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ARCHIVE_SETTINGS_LOCAL_KEY);
    if (!raw) return null;
    return parseArchiveSettingsDoc(JSON.parse(raw) as DocumentData);
  } catch {
    return null;
  }
}

function saveLocalArchiveSettings(settings: ArchiveSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ARCHIVE_SETTINGS_LOCAL_KEY, JSON.stringify(settings));
  } catch {
    // Ignore localStorage quota/privacy errors.
  }
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) result[key] = value;
  }
  return result;
}

function serializeArchiveSettingsForCloud(settings: ArchiveSettings): Record<string, unknown> {
  return stripUndefined({
    schemaVersion: 1,
    cutoffEnabled: settings.cutoffEnabled,
    legacyCutoffDate: settings.legacyCutoffDate,
    activeEraStartDate: settings.activeEraStartDate,
    activeEraLabel: settings.activeEraLabel,
    legacyEraLabel: settings.legacyEraLabel,
    rngAuditResetAt: settings.rngAuditResetAt,
    archivedSets: settings.archivedSets.map((item) => stripUndefined({ ...item })),
    updatedAt: serverTimestamp(),
  });
}

export async function fetchArchiveSettings(options?: { force?: boolean }): Promise<{
  settings: ArchiveSettings;
  cloudStatus: ArchiveCloudStatus;
}> {
  if (!options?.force && hasFetchedCloudSettings && cachedSettings) {
    return { settings: cachedSettings, cloudStatus: cachedCloudStatus };
  }
  if (!options?.force && inFlightSettingsFetch) {
    return inFlightSettingsFetch;
  }

  const uid = getAuthorizedUid();
  if (!uid) {
    const fallback = getCachedArchiveSettings();
    cachedCloudStatus = "unavailable";
    return { settings: fallback, cloudStatus: "unavailable" };
  }

  inFlightSettingsFetch = (async () => {
    try {
      const db = getFirestoreDatabase();
      const snapshot = await getDocFromServer(settingsDocRef(db, uid));
      const settings = snapshot.exists()
        ? parseArchiveSettingsDoc(snapshot.data())
        : (loadLocalArchiveSettings() ?? createDefaultArchiveSettings());
      cachedSettings = settings;
      hasFetchedCloudSettings = true;
      cachedCloudStatus = "synced";
      saveLocalArchiveSettings(settings);
      notifySettingsListeners();
      return { settings, cloudStatus: "synced" as const };
    } catch (reason) {
      const fallback = getCachedArchiveSettings();
      cachedCloudStatus = isPermissionDeniedError(reason) ? "rules_required" : "unavailable";
      notifySettingsListeners();
      return { settings: fallback, cloudStatus: cachedCloudStatus };
    } finally {
      inFlightSettingsFetch = null;
    }
  })();

  return inFlightSettingsFetch;
}

export async function saveArchiveSettings(next: ArchiveSettings): Promise<{
  settings: ArchiveSettings;
  cloudStatus: ArchiveCloudStatus;
}> {
  const updated: ArchiveSettings = {
    ...next,
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
  };
  cachedSettings = updated;
  saveLocalArchiveSettings(updated);
  notifySettingsListeners();

  const uid = getAuthorizedUid();
  if (!uid) {
    cachedCloudStatus = "unavailable";
    return { settings: updated, cloudStatus: "unavailable" };
  }

  try {
    const db = getFirestoreDatabase();
    await setDoc(settingsDocRef(db, uid), serializeArchiveSettingsForCloud(updated));
    cachedCloudStatus = "synced";
    notifySettingsListeners();
    return { settings: updated, cloudStatus: "synced" };
  } catch (reason) {
    cachedCloudStatus = isPermissionDeniedError(reason) ? "rules_required" : "unavailable";
    notifySettingsListeners();
    return { settings: updated, cloudStatus: cachedCloudStatus };
  }
}

export function nextDayIso(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return DEFAULT_ACTIVE_ERA_START_DATE;
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
}

export async function activatePlanBCutoff(input: {
  cutoffDate?: string;
  activeStartDate?: string;
  activeEraLabel?: string;
  legacyEraLabel?: string;
  resetRngAudit?: boolean;
}): Promise<{
  settings: ArchiveSettings;
  cloudStatus: ArchiveCloudStatus;
  rngResetStatus?: "reset" | "rules_required" | "unavailable";
}> {
  const current = getCachedArchiveSettings();
  const legacyCutoffDate = input.cutoffDate || DEFAULT_LEGACY_CUTOFF_DATE;
  const activeEraStartDate = input.activeStartDate || nextDayIso(legacyCutoffDate);
  const nowIso = new Date().toISOString();

  let rngResetStatus: "reset" | "rules_required" | "unavailable" | undefined;
  if (input.resetRngAudit) {
    clearRngAuditLog();
    const res = await resetCloudRngAuditSummary();
    rngResetStatus = res.status;
  }

  const saved = await saveArchiveSettings({
    ...current,
    cutoffEnabled: true,
    legacyCutoffDate,
    activeEraStartDate,
    activeEraLabel: input.activeEraLabel?.trim() || `本期｜Plan B 公平時期（${activeEraStartDate.replace(/-/g, "/")} 起）`,
    legacyEraLabel: input.legacyEraLabel?.trim() || `封存第 2 期｜${legacyCutoffDate.replace(/-/g, "/")} 前舊公式時期`,
    rngAuditResetAt: input.resetRngAudit ? nowIso : current.rngAuditResetAt,
    updatedAt: nowIso,
  });

  setSelectedArchiveEra("active");
  return { ...saved, rngResetStatus };
}

export async function disablePlanBCutoff(): Promise<{
  settings: ArchiveSettings;
  cloudStatus: ArchiveCloudStatus;
}> {
  const current = getCachedArchiveSettings();
  const saved = await saveArchiveSettings({
    ...current,
    cutoffEnabled: false,
    updatedAt: new Date().toISOString(),
  });
  if (getSelectedArchiveEra() === "legacy_firestore") {
    setSelectedArchiveEra("active");
  }
  return saved;
}

export async function importHistoricalArchiveSet(input: {
  label: string;
  fileName?: string;
  parsed: ParsedHistoricalArchiveResult;
}): Promise<{
  meta: ImportedArchiveSetMeta;
  settings: ArchiveSettings;
  cloudStatus: ArchiveCloudStatus;
}> {
  const uid = getAuthorizedUid();
  if (!uid) {
    throw new Error("請先登入授權帳號，才能將歷史封存檔上傳至私人雲端資料庫。");
  }

  const db = getFirestoreDatabase();
  const timestampKey = Date.now().toString(36);
  const archiveId = `arc-${input.parsed.dateFrom.replace(/-/g, "") || "hist"}-${timestampKey}`;
  const importedAt = new Date().toISOString();

  const normalizedRecords: ParsedTarotRecord[] = input.parsed.records.map((record) => ({
    ...record,
    archiveSetId: archiveId,
  }));

  const chunks: ParsedTarotRecord[][] = [];
  for (let i = 0; i < normalizedRecords.length; i += CHUNK_SIZE) {
    chunks.push(normalizedRecords.slice(i, i + CHUNK_SIZE));
  }

  const meta: ImportedArchiveSetMeta = {
    id: archiveId,
    label: input.label.trim() || `歷史封存（${input.parsed.dateFrom.replace(/-/g, "/")}–${input.parsed.dateTo.replace(/-/g, "/")}）`,
    fileName: input.fileName,
    dateFrom: input.parsed.dateFrom,
    dateTo: input.parsed.dateTo,
    groupCount: input.parsed.groupCount,
    recordCount: normalizedRecords.length,
    hasInterpretations: input.parsed.hasInterpretations,
    chunkCount: chunks.length,
    importedAt,
  };

  const current = getCachedArchiveSettings();
  const nextSettings: ArchiveSettings = {
    ...current,
    archivedSets: [...current.archivedSets, meta],
    updatedAt: importedAt,
  };

  try {
    // Write archive metadata + chunks + updated settings in batches (Firestore limit 500 ops/batch).
    let batch = writeBatch(db);
    let opCount = 0;

    batch.set(archiveSetDocRef(db, uid, archiveId), stripUndefined({
      ...meta,
      updatedAt: serverTimestamp(),
    }));
    opCount += 1;

    for (let index = 0; index < chunks.length; index += 1) {
      const chunkDoc = doc(archiveChunksCollectionRef(db, uid, archiveId), `chunk-${String(index).padStart(3, "0")}`);
      batch.set(chunkDoc, {
        archiveId,
        chunkIndex: index,
        records: chunks[index].map((record) => stripUndefined({ ...record })),
      });
      opCount += 1;
      if (opCount >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
    }

    batch.set(settingsDocRef(db, uid), serializeArchiveSettingsForCloud(nextSettings));
    await batch.commit();

    memoryChunkCache.set(archiveId, normalizedRecords);
    cachedSettings = nextSettings;
    cachedCloudStatus = "synced";
    saveLocalArchiveSettings(nextSettings);
    notifySettingsListeners();
    return { meta, settings: nextSettings, cloudStatus: "synced" };
  } catch (reason) {
    if (isPermissionDeniedError(reason)) {
      cachedCloudStatus = "rules_required";
      notifySettingsListeners();
      throw new Error("Firestore 權限規則尚未更新：請先在 Firebase Console 貼上最新的 firestore.rules 後再匯入歷史封存檔。");
    }
    throw reason;
  }
}

export async function fetchImportedArchiveRecords(archiveId: string): Promise<ParsedTarotRecord[]> {
  const cached = memoryChunkCache.get(archiveId);
  if (cached) return cached;

  const existingFetch = inFlightChunkFetches.get(archiveId);
  if (existingFetch) return existingFetch;

  const uid = getAuthorizedUid();
  if (!uid) return [];

  const promise = (async () => {
    try {
      const db = getFirestoreDatabase();
      const colRef = archiveChunksCollectionRef(db, uid, archiveId);
      // Immutable historical archive sets: read from IndexedDB persistent cache first to save reads & load instantly.
      let snapshot = await getDocsFromCache(colRef).catch(() => null);
      if (!snapshot || snapshot.empty) {
        snapshot = await getDocsFromServer(colRef);
      }
      const chunkDocs = snapshot.docs
        .map((docSnap) => docSnap.data())
        .sort((a, b) => Number(a.chunkIndex ?? 0) - Number(b.chunkIndex ?? 0));

      const records: ParsedTarotRecord[] = [];
      for (const chunk of chunkDocs) {
        if (Array.isArray(chunk.records)) {
          for (const item of chunk.records) {
            if (item && typeof item === "object") {
              records.push({
                ...(item as ParsedTarotRecord),
                archiveSetId: archiveId,
              });
            }
          }
        }
      }

      memoryChunkCache.set(archiveId, records);
      return records;
    } finally {
      inFlightChunkFetches.delete(archiveId);
    }
  })();

  inFlightChunkFetches.set(archiveId, promise);
  return promise;
}

export type ImportedArchiveFetchReport = {
  recordsBySetId: Record<string, ParsedTarotRecord[]>;
  failedSetIds: string[];
  failedSetLabels: string[];
};

export async function fetchAllImportedArchiveRecordsDetailed(
  sets: ImportedArchiveSetMeta[],
): Promise<ImportedArchiveFetchReport> {
  const settled = await Promise.allSettled(
    sets.map(async (meta) => ({
      meta,
      records: await fetchImportedArchiveRecords(meta.id),
    })),
  );
  const recordsBySetId: Record<string, ParsedTarotRecord[]> = {};
  const failedSetIds: string[] = [];
  const failedSetLabels: string[] = [];

  settled.forEach((result, index) => {
    const meta = sets[index];
    if (result.status === "fulfilled") {
      recordsBySetId[meta.id] = result.value.records;
    } else {
      failedSetIds.push(meta.id);
      failedSetLabels.push(meta.label || meta.id);
    }
  });

  return { recordsBySetId, failedSetIds, failedSetLabels };
}

export async function fetchAllImportedArchiveRecords(
  sets: ImportedArchiveSetMeta[],
): Promise<Record<string, ParsedTarotRecord[]>> {
  const { recordsBySetId } = await fetchAllImportedArchiveRecordsDetailed(sets);
  return recordsBySetId;
}

export async function findArchivedGroupRecords(groupId: string): Promise<ParsedTarotRecord[]> {
  const settings = getCachedArchiveSettings();
  const sets = settings.archivedSets.length > 0
    ? settings.archivedSets
    : (await fetchArchiveSettings()).settings.archivedSets;

  for (const meta of sets) {
    const records = await fetchImportedArchiveRecords(meta.id);
    const matching = records.filter((item) => item.groupId === groupId);
    if (matching.length > 0) return matching;
  }
  return [];
}

export async function deleteImportedArchiveSet(archiveId: string): Promise<{
  settings: ArchiveSettings;
  cloudStatus: ArchiveCloudStatus;
}> {
  const uid = getAuthorizedUid();
  if (!uid) throw new Error("尚未登入授權帳號。");

  const db = getFirestoreDatabase();
  const chunkSnapshot = await getDocsFromServer(archiveChunksCollectionRef(db, uid, archiveId));

  const current = getCachedArchiveSettings();
  const nextSettings: ArchiveSettings = {
    ...current,
    archivedSets: current.archivedSets.filter((item) => item.id !== archiveId),
    updatedAt: new Date().toISOString(),
  };

  const batch = writeBatch(db);
  chunkSnapshot.docs.forEach((docSnap) => batch.delete(docSnap.ref));
  batch.delete(archiveSetDocRef(db, uid, archiveId));
  batch.set(settingsDocRef(db, uid), serializeArchiveSettingsForCloud(nextSettings));
  await batch.commit();

  memoryChunkCache.delete(archiveId);
  cachedSettings = nextSettings;
  cachedCloudStatus = "synced";
  saveLocalArchiveSettings(nextSettings);
  if (getSelectedArchiveEra() === `archiveSet:${archiveId}`) {
    setSelectedArchiveEra("active");
  }
  notifySettingsListeners();
  return { settings: nextSettings, cloudStatus: "synced" };
}
