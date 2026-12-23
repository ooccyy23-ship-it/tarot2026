import type { Auth } from "firebase/auth";
import { getAllowedUid, isAllowedUid } from "../../auth/authAccess";
import { getFirebaseAuth } from "../../../lib/firebase";
import { getFirestoreDatabase } from "../../../lib/firestore";
import type {
  ParsedTarotGroup,
  ParsedTarotRecord,
  TarotRecordEditableFields,
  TarotRecordGroupSummary,
  TarotRecordDuplicate,
  TarotResearchDirectionCode,
} from "../types/tarotRecord";
import { TarotRecordRepository } from "./tarotRecordRepository";

export const RECORDS_SYNC_COOLDOWN_MS = 15 * 60 * 1000;
export const RECORDS_FULL_RECONCILE_INTERVAL_MS = 24 * 60 * 60 * 1000;
const CLOCK_SKEW_BUFFER_MS = 60 * 1000;

export type RecordsSyncMeta = {
  lastSyncedAtMs: number;
  maxUpdatedAtIso: string;
  lastFullReconcileAtMs: number;
};

function syncMetaStorageKey(uid: string): string {
  return `tarot2026_records_sync_meta_v1_${uid}`;
}

function readRecordsSyncMeta(uid: string): RecordsSyncMeta | null {
  try {
    const raw = window.localStorage?.getItem(syncMetaStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RecordsSyncMeta>;
    if (
      typeof parsed.lastSyncedAtMs !== "number"
      || typeof parsed.maxUpdatedAtIso !== "string"
      || typeof parsed.lastFullReconcileAtMs !== "number"
    ) {
      return null;
    }
    return {
      lastSyncedAtMs: parsed.lastSyncedAtMs,
      maxUpdatedAtIso: parsed.maxUpdatedAtIso,
      lastFullReconcileAtMs: parsed.lastFullReconcileAtMs,
    };
  } catch {
    return null;
  }
}

function writeRecordsSyncMeta(uid: string, meta: RecordsSyncMeta): void {
  try {
    window.localStorage?.setItem(syncMetaStorageKey(uid), JSON.stringify(meta));
  } catch {
    // Ignore localStorage quota/availability restrictions.
  }
}

function computeMaxUpdatedAtIso(records: ReadonlyArray<ParsedTarotRecord>, fallback = ""): string {
  let maxMs = fallback ? Date.parse(fallback) : 0;
  let maxIso = Number.isFinite(maxMs) && maxMs > 0 ? fallback : "";
  for (const item of records) {
    const candidate = item.updatedAt || item.createdAt || "";
    if (!candidate) continue;
    const parsed = Date.parse(candidate);
    if (Number.isFinite(parsed) && parsed > maxMs) {
      maxMs = parsed;
      maxIso = candidate;
    }
  }
  return maxIso;
}

function sortRecordsDesc(records: ParsedTarotRecord[]): ParsedTarotRecord[] {
  return [...records].sort((a, b) => {
    const dtCmp = b.observationDateTime.localeCompare(a.observationDateTime);
    if (dtCmp !== 0) return dtCmp;
    if (a.groupId === b.groupId) {
      return (a.position ?? 0) - (b.position ?? 0);
    }
    return a.id.localeCompare(b.id);
  });
}

function mergeRecordsById(
  existing: ReadonlyArray<ParsedTarotRecord>,
  incoming: ReadonlyArray<ParsedTarotRecord>,
): ParsedTarotRecord[] {
  const byId = new Map<string, ParsedTarotRecord>();
  for (const item of existing) byId.set(item.id, item);
  for (const item of incoming) byId.set(item.id, item);
  return sortRecordsDesc([...byId.values()]);
}

function recordsSignature(records: ParsedTarotRecord[]): string {
  if (records.length === 0) return "0";
  const head = records[0];
  const tail = records[records.length - 1];
  return `${records.length}|${head.id}|${head.updatedAt ?? head.createdAt}|${tail.id}`;
}

export class TarotRecordService {
  private cachedRecords: ParsedTarotRecord[] | null = null;
  private cachedGroups: TarotRecordGroupSummary[] | null = null;
  private cachedGroupsAtMs = 0;
  private cachedUid: string | null = null;
  private inFlightRecords: Promise<ParsedTarotRecord[]> | null = null;
  private inFlightGroups: Promise<TarotRecordGroupSummary[]> | null = null;
  private backgroundSyncStarted = false;
  private readonly listeners = new Set<(records: ParsedTarotRecord[]) => void>();

  constructor(
    private readonly auth: Auth,
    private readonly repository: TarotRecordRepository,
  ) {}

  private assertAuthorized(): string {
    const uid = this.auth.currentUser?.uid;
    if (!uid) throw new Error("請先登入才能存取抽牌紀錄。");
    if (!isAllowedUid(uid, getAllowedUid())) throw new Error("此帳號沒有抽牌紀錄使用權限。");
    if (this.cachedUid && this.cachedUid !== uid) {
      this.invalidateCache();
    }
    this.cachedUid = uid;
    return uid;
  }

  private notifyListeners(records: ParsedTarotRecord[]): void {
    this.listeners.forEach((listener) => listener(records));
  }

  private touchSyncMeta(uid: string, records: ReadonlyArray<ParsedTarotRecord>, isFullReconcile: boolean): void {
    const now = Date.now();
    const prev = readRecordsSyncMeta(uid);
    const maxUpdatedAtIso = computeMaxUpdatedAtIso(records, prev?.maxUpdatedAtIso ?? "");
    writeRecordsSyncMeta(uid, {
      lastSyncedAtMs: now,
      maxUpdatedAtIso: maxUpdatedAtIso || new Date(now).toISOString(),
      lastFullReconcileAtMs: isFullReconcile ? now : (prev?.lastFullReconcileAtMs ?? now),
    });
  }

  subscribeRecordsChange(listener: (records: ParsedTarotRecord[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  invalidateCache(): void {
    this.cachedRecords = null;
    this.inFlightRecords = null;
    this.backgroundSyncStarted = false;
  }

  async saveGroup(group: ParsedTarotGroup): Promise<ParsedTarotGroup> {
    const uid = this.assertAuthorized();
    const saved = await this.repository.saveGroup(group);
    this.cachedGroups = null;
    this.cachedGroupsAtMs = 0;
    if (this.cachedRecords) {
      this.cachedRecords = mergeRecordsById(this.cachedRecords, saved.records);
      this.touchSyncMeta(uid, this.cachedRecords, false);
      this.notifyListeners(this.cachedRecords);
    } else {
      this.invalidateCache();
    }
    return saved;
  }

  findDuplicateGroup(group: ParsedTarotGroup): Promise<TarotRecordDuplicate | null> {
    this.assertAuthorized();
    return this.repository.findDuplicateGroup(group);
  }

  getRecord(recordId: string): Promise<ParsedTarotRecord | null> {
    this.assertAuthorized();
    return this.repository.getRecord(recordId);
  }

  private async runIncrementalOrFullSync(uid: string): Promise<void> {
    const now = Date.now();
    const meta = readRecordsSyncMeta(uid);
    const prevRecords = this.cachedRecords ?? [];
    const prevSignature = recordsSignature(prevRecords);

    // Within 15-min cooldown -> 0 Firestore reads
    if (meta && prevRecords.length > 0 && now - meta.lastSyncedAtMs < RECORDS_SYNC_COOLDOWN_MS) {
      return;
    }

    const canIncremental =
      Boolean(meta?.maxUpdatedAtIso)
      && prevRecords.length > 0
      && now - (meta?.lastFullReconcileAtMs ?? 0) < RECORDS_FULL_RECONCILE_INTERVAL_MS
      && typeof this.repository.countRecordsOnServer === "function"
      && typeof this.repository.listRecordsUpdatedSince === "function";

    if (canIncremental && meta) {
      try {
        const serverCount = await this.repository.countRecordsOnServer();
        const baseMs = Date.parse(meta.maxUpdatedAtIso);
        const sinceIso = Number.isFinite(baseMs)
          ? new Date(Math.max(0, baseMs - CLOCK_SKEW_BUFFER_MS)).toISOString()
          : meta.maxUpdatedAtIso;
        const delta = await this.repository.listRecordsUpdatedSince(sinceIso);
        const merged = delta.length > 0 ? mergeRecordsById(prevRecords, delta) : prevRecords;

        if (merged.length === serverCount) {
          this.cachedRecords = merged;
          this.touchSyncMeta(uid, merged, false);
          if (recordsSignature(merged) !== prevSignature) {
            this.notifyListeners(merged);
          }
          return;
        }
        // Count mismatch (cross-device delete or local cache gap) -> fall through to full reconcile
      } catch {
        // Safely fall back to full reconcile on any incremental query issue
      }
    }

    const fresh = await this.repository.listRecords();
    this.cachedRecords = fresh;
    this.touchSyncMeta(uid, fresh, true);
    if (recordsSignature(fresh) !== prevSignature) {
      this.notifyListeners(fresh);
    }
  }

  private triggerBackgroundServerRefresh(uid: string): void {
    if (this.backgroundSyncStarted) return;
    this.backgroundSyncStarted = true;
    void this.runIncrementalOrFullSync(uid).catch(() => {
      // Offline or transient quota/network error — keep cached records smoothly.
    });
  }

  async listRecords(options?: { forceRefresh?: boolean }): Promise<ParsedTarotRecord[]> {
    const uid = this.assertAuthorized();
    if (!options?.forceRefresh && this.cachedRecords) {
      return this.cachedRecords;
    }
    if (!options?.forceRefresh && this.inFlightRecords) {
      return this.inFlightRecords;
    }

    if (!options?.forceRefresh && typeof this.repository.listRecordsFromCache === "function") {
      const localCached = await this.repository.listRecordsFromCache();
      if (localCached.length > 0) {
        this.cachedRecords = localCached;
        this.triggerBackgroundServerRefresh(uid);
        return localCached;
      }
    }

    const request = this.repository.listRecords()
      .then((records) => {
        this.cachedRecords = records;
        if (options?.forceRefresh) {
          this.cachedGroups = null;
          this.cachedGroupsAtMs = 0;
        }
        this.backgroundSyncStarted = true;
        this.touchSyncMeta(uid, records, true);
        if (options?.forceRefresh) {
          this.notifyListeners(records);
        }
        return records;
      })
      .finally(() => {
        this.inFlightRecords = null;
      });
    this.inFlightRecords = request;
    return request;
  }

  listRecordsByGroup(groupId: string): Promise<ParsedTarotRecord[]> {
    this.assertAuthorized();
    if (this.cachedRecords) {
      const matched = this.cachedRecords.filter((item) => item.groupId === groupId);
      if (matched.length > 0) return Promise.resolve(matched);
    }
    return this.repository.listRecordsByGroup(groupId);
  }

  getLastRecordsSyncAtMs(): number | null {
    const uid = this.auth.currentUser?.uid ?? this.cachedUid;
    if (!uid) return null;
    const meta = readRecordsSyncMeta(uid);
    return meta && meta.lastSyncedAtMs > 0 ? meta.lastSyncedAtMs : null;
  }

  listGroups(options?: { forceRefresh?: boolean }): Promise<TarotRecordGroupSummary[]> {
    this.assertAuthorized();
    const withinTtl = !options?.forceRefresh
      && this.cachedGroups !== null
      && Date.now() - this.cachedGroupsAtMs < RECORDS_SYNC_COOLDOWN_MS;
    if (withinTtl && this.cachedGroups) {
      return Promise.resolve(this.cachedGroups);
    }
    if (!options?.forceRefresh && this.inFlightGroups) {
      return this.inFlightGroups;
    }
    const req = this.repository.listGroups()
      .then((groups) => {
        this.cachedGroups = groups;
        this.cachedGroupsAtMs = Date.now();
        return groups;
      })
      .finally(() => {
        this.inFlightGroups = null;
      });
    this.inFlightGroups = req;
    return req;
  }

  async updateRecord(recordId: string, fields: TarotRecordEditableFields): Promise<ParsedTarotRecord> {
    const uid = this.assertAuthorized();
    const updated = await this.repository.updateRecord(recordId, fields);
    if (this.cachedRecords) {
      this.cachedRecords = this.cachedRecords.map((item) => (item.id === recordId ? updated : item));
      this.touchSyncMeta(uid, this.cachedRecords, false);
      this.notifyListeners(this.cachedRecords);
    }
    return updated;
  }

  async updateOpenObservationNote(groupId: string, note: string): Promise<void> {
    const uid = this.assertAuthorized();
    await this.repository.updateOpenObservationNote(groupId, note);
    if (this.cachedRecords) {
      const trimmed = note.trim();
      const nowIso = new Date().toISOString();
      this.cachedRecords = this.cachedRecords.map((item) => (
        item.groupId === groupId ? { ...item, note: trimmed, updatedAt: nowIso } : item
      ));
      this.touchSyncMeta(uid, this.cachedRecords, false);
      this.notifyListeners(this.cachedRecords);
    }
  }

  /**
   * @deprecated P1 / P4-R05：禁止直接原地覆寫原始 tarotRecords／tarotRecordGroups 之研究方向欄位。
   * 所有正式補登須改走 append-only `researchDirectionSupplements`（APPLY／REVOKE）與 `governanceOperationLogs`。
   */
  async backfillGroupResearchDirections(_input: {
    groupId: string;
    recordIds: ReadonlyArray<string>;
    primaryResearchDirection: TarotResearchDirectionCode;
    secondaryResearchDirections: ReadonlyArray<TarotResearchDirectionCode>;
    updateGroupSummary?: boolean;
  }): Promise<{
    groupId: string;
    updatedGroupSummary: boolean;
    updatedRecordIds: string[];
    skippedExistingRecordIds: string[];
  }> {
    this.assertAuthorized();
    void _input;
    throw new Error(
      "[P1治理阻擋] 舊版原地補登路徑已停用：原始觀測紀錄不可覆寫，請改透過受控追加集合 researchDirectionSupplements（APPLY/REVOKE）執行。",
    );
  }

  async deleteRecord(recordId: string): Promise<void> {
    const uid = this.assertAuthorized();
    await this.repository.deleteRecord(recordId);
    if (this.cachedRecords) {
      this.cachedRecords = this.cachedRecords.filter((item) => item.id !== recordId);
      this.touchSyncMeta(uid, this.cachedRecords, false);
      this.notifyListeners(this.cachedRecords);
    }
  }

  async deleteGroup(groupId: string): Promise<number> {
    const uid = this.assertAuthorized();
    const deleted = await this.repository.deleteGroup(groupId);
    this.cachedGroups = null;
    this.cachedGroupsAtMs = 0;
    if (this.cachedRecords) {
      this.cachedRecords = this.cachedRecords.filter((item) => item.groupId !== groupId);
      this.touchSyncMeta(uid, this.cachedRecords, false);
      this.notifyListeners(this.cachedRecords);
    }
    return deleted;
  }
}

let defaultService: TarotRecordService | undefined;

export function getTarotRecordService(): TarotRecordService {
  if (!defaultService) {
    defaultService = new TarotRecordService(
      getFirebaseAuth(),
      new TarotRecordRepository(getFirestoreDatabase()),
    );
  }
  return defaultService;
}
