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

function recordsSignature(records: ParsedTarotRecord[]): string {
  if (records.length === 0) return "0";
  const head = records[0];
  const tail = records[records.length - 1];
  return `${records.length}|${head.id}|${head.updatedAt ?? head.createdAt}|${tail.id}`;
}

export class TarotRecordService {
  private cachedRecords: ParsedTarotRecord[] | null = null;
  private cachedUid: string | null = null;
  private inFlightRecords: Promise<ParsedTarotRecord[]> | null = null;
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
    this.assertAuthorized();
    const saved = await this.repository.saveGroup(group);
    this.invalidateCache();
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

  private triggerBackgroundServerRefresh(): void {
    if (this.backgroundSyncStarted) return;
    this.backgroundSyncStarted = true;
    const prevSignature = this.cachedRecords ? recordsSignature(this.cachedRecords) : "";
    void this.repository.listRecords()
      .then((fresh) => {
        const nextSignature = recordsSignature(fresh);
        this.cachedRecords = fresh;
        if (nextSignature !== prevSignature) {
          this.notifyListeners(fresh);
        }
      })
      .catch(() => {
        // Offline or transient network error — keep cached records smoothly.
      });
  }

  async listRecords(options?: { forceRefresh?: boolean }): Promise<ParsedTarotRecord[]> {
    this.assertAuthorized();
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
        this.triggerBackgroundServerRefresh();
        return localCached;
      }
    }

    const request = this.repository.listRecords()
      .then((records) => {
        this.cachedRecords = records;
        this.backgroundSyncStarted = true;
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

  listGroups(): Promise<TarotRecordGroupSummary[]> {
    this.assertAuthorized();
    return this.repository.listGroups();
  }

  async updateRecord(recordId: string, fields: TarotRecordEditableFields): Promise<ParsedTarotRecord> {
    this.assertAuthorized();
    const updated = await this.repository.updateRecord(recordId, fields);
    if (this.cachedRecords) {
      this.cachedRecords = this.cachedRecords.map((item) => (item.id === recordId ? updated : item));
      this.notifyListeners(this.cachedRecords);
    }
    return updated;
  }

  async updateOpenObservationNote(groupId: string, note: string): Promise<void> {
    this.assertAuthorized();
    await this.repository.updateOpenObservationNote(groupId, note);
    if (this.cachedRecords) {
      const trimmed = note.trim();
      this.cachedRecords = this.cachedRecords.map((item) => (
        item.groupId === groupId ? { ...item, note: trimmed } : item
      ));
      this.notifyListeners(this.cachedRecords);
    }
  }

  async backfillGroupResearchDirections(input: {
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
    const result = await this.repository.backfillGroupResearchDirections(input);
    if (this.cachedRecords && result.updatedRecordIds.length > 0) {
      const updatedSet = new Set(result.updatedRecordIds);
      const secondary = [...new Set(
        input.secondaryResearchDirections.filter((code) => code !== input.primaryResearchDirection),
      )].sort();
      const nowIso = new Date().toISOString();
      this.cachedRecords = this.cachedRecords.map((item) => (
        updatedSet.has(item.id)
          ? {
              ...item,
              primaryResearchDirection: input.primaryResearchDirection,
              secondaryResearchDirections: secondary,
              researchDirectionCodingSource: "POST_HOC",
              updatedAt: nowIso,
            }
          : item
      ));
      this.notifyListeners(this.cachedRecords);
    }
    return result;
  }

  async deleteRecord(recordId: string): Promise<void> {
    this.assertAuthorized();
    await this.repository.deleteRecord(recordId);
    if (this.cachedRecords) {
      this.cachedRecords = this.cachedRecords.filter((item) => item.id !== recordId);
      this.notifyListeners(this.cachedRecords);
    }
  }

  async deleteGroup(groupId: string): Promise<number> {
    this.assertAuthorized();
    const deleted = await this.repository.deleteGroup(groupId);
    if (this.cachedRecords) {
      this.cachedRecords = this.cachedRecords.filter((item) => item.groupId !== groupId);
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
