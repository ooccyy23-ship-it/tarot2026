import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  type DocumentData,
} from "firebase/firestore";
import { getAllowedUid, isAllowedUid } from "../../auth/authAccess";
import { getFirebaseAuth } from "../../../lib/firebase";
import { getFirestoreDatabase } from "../../../lib/firestore";
import type { ParsedTarotRecord } from "../../records/types/tarotRecord";
import { getTarotRecordService } from "../../records/storage/tarotRecordService";
import {
  buildTarotGroupFromTimeAnalysis,
  extractTimeAnalysesFromTarotRecords,
  parseWindowRange,
} from "../logic/parseTimeAnalysis";
import { calculateTimeAnalysisOverview } from "../logic/timeAnalysisCalculations";
import {
  publishDueTimeAnalysisCount,
  readStoredDueTimeAnalysisCount,
} from "./timeAnalysisBadgeStore";
import {
  TIME_ANALYSIS_RULE_VERSION,
  type TimeAnalysisRecord,
} from "../types/timeAnalysis";

const LOCAL_CACHE_KEY = "tarot2026:time-analyses-cache:v1";

function updateCachedDueCount(items: TimeAnalysisRecord[]): number {
  const count = calculateTimeAnalysisOverview(items).dueWindows;
  publishDueTimeAnalysisCount(count);
  return count;
}

export function getCachedDueTimeAnalysisCount(): number {
  const stored = readStoredDueTimeAnalysisCount();
  if (stored > 0) return stored;
  return calculateTimeAnalysisOverview(loadLocalCache()).dueWindows;
}

export function listCachedTimeAnalysisGroupIds(): string[] {
  return loadLocalCache().map((item) => item.groupId);
}

export type TimeAnalysisLoadResult = {
  items: TimeAnalysisRecord[];
  cloudStatus: "synced" | "rules_required" | "unavailable";
};

function getLocalStorage(): Pick<Storage, "getItem" | "setItem"> | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function loadLocalCache(): TimeAnalysisRecord[] {
  const storage = getLocalStorage();
  if (!storage) return [];
  try {
    const parsed: unknown = JSON.parse(storage.getItem(LOCAL_CACHE_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is TimeAnalysisRecord =>
      typeof item === "object" && item !== null && typeof (item as TimeAnalysisRecord).groupId === "string",
    );
  } catch {
    return [];
  }
}

function saveLocalCache(items: TimeAnalysisRecord[]): void {
  const storage = getLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(LOCAL_CACHE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota issues.
  }
}

function upsertLocalCache(record: TimeAnalysisRecord): void {
  const current = loadLocalCache().filter((item) => item.groupId !== record.groupId);
  saveLocalCache([record, ...current]);
}

function removeFromLocalCache(groupId: string): void {
  saveLocalCache(loadLocalCache().filter((item) => item.groupId !== groupId));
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

function isPermissionDenied(reason: unknown): boolean {
  const code = typeof reason === "object" && reason !== null && "code" in reason
    ? String((reason as { code?: unknown }).code)
    : "";
  return code === "permission-denied" || code === "PERMISSION_DENIED";
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  return typeof value === "string" ? value : "";
}

function hydrateWindowDates(windows: TimeAnalysisRecord["windows"]): TimeAnalysisRecord["windows"] {
  return windows.map((item) => {
    if (item.startDate && item.endDate) return item;
    const parsed = parseWindowRange(item.questionText ?? "");
    if (parsed.startDate && parsed.endDate) {
      return {
        ...item,
        startDate: parsed.startDate,
        endDate: parsed.endDate,
        questionText: parsed.rest || item.questionText,
      };
    }
    return item;
  });
}

function fromCloudDoc(data: DocumentData, groupId: string): TimeAnalysisRecord {
  const windows = hydrateWindowDates(Array.isArray(data.windows) ? data.windows : []);
  return {
    groupId,
    ruleVersion: TIME_ANALYSIS_RULE_VERSION,
    spreadType: data.spreadType ?? "three_window",
    title: String(data.title ?? ""),
    observationDate: String(data.observationDate ?? ""),
    observationTime: String(data.observationTime ?? ""),
    observationDateTime: String(data.observationDateTime ?? ""),
    windows,
    reserveCards: Array.isArray(data.reserveCards) ? data.reserveCards : [],
    overallSummary: typeof data.overallSummary === "string" ? data.overallSummary : "",
    analysisSource: data.analysisSource ?? "system",
    rawInput: typeof data.rawInput === "string" ? data.rawInput : undefined,
    linkedToTarotRecords: data.linkedToTarotRecords !== false,
    closureNote: typeof data.closureNote === "string" ? data.closureNote : "",
    closureTags: Array.isArray(data.closureTags)
      ? data.closureTags.filter((tag): tag is string => typeof tag === "string")
      : [],
    closedAt: timestampToIso(data.closedAt),
    closureLocked: typeof data.closureLocked === "boolean" ? data.closureLocked : undefined,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function toCloudPayload(record: TimeAnalysisRecord) {
  return {
    groupId: record.groupId,
    ruleVersion: TIME_ANALYSIS_RULE_VERSION,
    spreadType: record.spreadType,
    title: record.title,
    observationDate: record.observationDate,
    observationTime: record.observationTime,
    observationDateTime: record.observationDateTime,
    windows: record.windows.map((item) => ({
      order: item.order,
      startDate: item.startDate ?? "",
      endDate: item.endDate ?? "",
      questionText: item.questionText,
      cardName: item.cardName,
      normalizedCardName: item.normalizedCardName,
      orientation: item.orientation,
      orientationLabel: item.orientationLabel,
      symbolTags: item.symbolTags,
      symbolicTheme: item.symbolicTheme,
      balanceReminder: item.balanceReminder,
      nonInference: item.nonInference,
      outcomeCode: item.outcomeCode ?? "",
      outcomeDate: item.outcomeDate ?? "",
      outcomeNote: item.outcomeNote ?? "",
    })),
    reserveCards: record.reserveCards,
    overallSummary: record.overallSummary,
    analysisSource: record.analysisSource,
    rawInput: record.rawInput ?? "",
    linkedToTarotRecords: record.linkedToTarotRecords,
    closureNote: record.closureNote ?? "",
    closureTags: record.closureTags ?? [],
    closedAt: record.closedAt ?? "",
    closureLocked: record.closureLocked ?? false,
    createdAt: record.createdAt || new Date().toISOString(),
    updatedAt: serverTimestamp(),
  };
}

const TIME_ANALYSIS_CLOUD_CACHE_TTL_MS = 30 * 60 * 1000;
let cachedTimeCloudItems: TimeAnalysisRecord[] | null = null;
let cachedTimeCloudUid = "";
let cachedTimeCloudAtMs = 0;

function timeSyncKey(uid: string): string {
  return `tarot2026_time_analysis_synced_at_v1_${uid}`;
}

function readLastTimeCloudSyncMs(uid: string): number {
  if (cachedTimeCloudUid === uid && cachedTimeCloudAtMs > 0) return cachedTimeCloudAtMs;
  try {
    const raw = window.localStorage?.getItem(timeSyncKey(uid));
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeLastTimeCloudSyncMs(uid: string, ts: number): void {
  cachedTimeCloudUid = uid;
  cachedTimeCloudAtMs = ts;
  try {
    window.localStorage?.setItem(timeSyncKey(uid), String(ts));
  } catch {
    // Ignore localStorage restrictions.
  }
}

function invalidateTimeCloudCache(): void {
  cachedTimeCloudItems = null;
  cachedTimeCloudAtMs = 0;
  const uid = getAuthorizedUid();
  if (uid) {
    try {
      window.localStorage?.removeItem(timeSyncKey(uid));
    } catch {
      // Ignore.
    }
  }
}

export async function listTimeAnalyses(
  existingTarotRecords?: ParsedTarotRecord[],
  options?: { force?: boolean },
): Promise<TimeAnalysisLoadResult> {
  const tarotRecords = existingTarotRecords ?? await getTarotRecordService().listRecords();
  const derivedFromDb = extractTimeAnalysesFromTarotRecords(tarotRecords);
  const localItems = loadLocalCache();

  let cloudItems: TimeAnalysisRecord[] = [];
  let cloudStatus: TimeAnalysisLoadResult["cloudStatus"] = "unavailable";

  const uid = getAuthorizedUid();
  if (uid) {
    const lastSyncMs = readLastTimeCloudSyncMs(uid);
    const withinCooldown =
      !options?.force
      && lastSyncMs > 0
      && Date.now() - lastSyncMs < TIME_ANALYSIS_CLOUD_CACHE_TTL_MS;

    if (withinCooldown && cachedTimeCloudItems !== null && cachedTimeCloudUid === uid) {
      cloudItems = cachedTimeCloudItems;
      cloudStatus = "synced";
    } else if (withinCooldown && localItems.length > 0) {
      // Cross-refresh localStorage cooldown: reuse persisted local cache (0 Firestore reads)
      cloudItems = localItems;
      cloudStatus = "synced";
    } else {
      try {
        const db = getFirestoreDatabase();
        const snapshot = await getDocs(collection(db, "users", uid, "timeAnalyses"));
        cloudItems = snapshot.docs.map((item) => fromCloudDoc(item.data(), item.id));
        cachedTimeCloudItems = cloudItems;
        writeLastTimeCloudSyncMs(uid, Date.now());
        if (cloudItems.length > 0) {
          saveLocalCache(cloudItems);
        }
        cloudStatus = "synced";
      } catch (reason) {
        cloudStatus = isPermissionDenied(reason) ? "rules_required" : "unavailable";
      }
    }
  }

  // Merge priority: cloud > local cache > auto-derived from tarotRecords
  const merged = new Map<string, TimeAnalysisRecord>();
  for (const item of derivedFromDb) merged.set(item.groupId, { ...item, windows: hydrateWindowDates(item.windows) });
  for (const item of localItems) merged.set(item.groupId, { ...item, windows: hydrateWindowDates(item.windows) });
  for (const item of cloudItems) merged.set(item.groupId, { ...item, windows: hydrateWindowDates(item.windows) });

  const sorted = [...merged.values()].sort((a, b) =>
    b.observationDateTime.localeCompare(a.observationDateTime),
  );
  updateCachedDueCount(sorted);
  return { items: sorted, cloudStatus };
}

export function syncDueTimeAnalysisCountFromItems(items: TimeAnalysisRecord[]): number {
  return updateCachedDueCount(items);
}

export async function saveImportedTimeAnalysis(
  draft: TimeAnalysisRecord,
): Promise<{
  saved: TimeAnalysisRecord;
  reusedExistingTarotGroup: boolean;
  cloudStatus: "synced" | "rules_required" | "unavailable";
}> {
  const tarotService = getTarotRecordService();
  const tarotGroup = buildTarotGroupFromTimeAnalysis(draft);
  const duplicate = await tarotService.findDuplicateGroup(tarotGroup);

  let finalGroupId = draft.groupId;
  let reusedExistingTarotGroup = false;

  if (duplicate) {
    finalGroupId = duplicate.groupId;
    reusedExistingTarotGroup = true;
  } else {
    const persistedGroup = await tarotService.saveGroup(tarotGroup);
    finalGroupId = persistedGroup.groupId;
  }

  const saved: TimeAnalysisRecord = {
    ...draft,
    groupId: finalGroupId,
    linkedToTarotRecords: true,
    updatedAt: new Date().toISOString(),
  };

  const cloudStatus = await persistTimeAnalysisMetadata(saved);
  return { saved, reusedExistingTarotGroup, cloudStatus };
}

export async function persistTimeAnalysisMetadata(
  record: TimeAnalysisRecord,
): Promise<"synced" | "rules_required" | "unavailable"> {
  const next = { ...record, updatedAt: new Date().toISOString() };
  upsertLocalCache(next);
  invalidateTimeCloudCache();

  const uid = getAuthorizedUid();
  if (!uid) return "unavailable";

  try {
    const db = getFirestoreDatabase();
    await setDoc(doc(db, "users", uid, "timeAnalyses", next.groupId), toCloudPayload(next), { merge: true });
    return "synced";
  } catch (reason) {
    return isPermissionDenied(reason) ? "rules_required" : "unavailable";
  }
}

export async function deleteTimeAnalysis(
  groupId: string,
  alsoDeleteTarotRecords: boolean,
): Promise<void> {
  removeFromLocalCache(groupId);
  invalidateTimeCloudCache();
  updateCachedDueCount(loadLocalCache());
  const uid = getAuthorizedUid();
  if (uid) {
    try {
      const db = getFirestoreDatabase();
      await deleteDoc(doc(db, "users", uid, "timeAnalyses", groupId));
    } catch {
      // Ignore if rules are not published or doc only existed via auto-derivation.
    }
  }
  if (alsoDeleteTarotRecords) {
    await getTarotRecordService().deleteGroup(groupId);
  }
}
