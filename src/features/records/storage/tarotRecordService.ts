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
} from "../types/tarotRecord";
import { TarotRecordRepository } from "./tarotRecordRepository";

export class TarotRecordService {
  private cachedRecords: ParsedTarotRecord[] | null = null;
  private cachedUid: string | null = null;
  private inFlightRecords: Promise<ParsedTarotRecord[]> | null = null;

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

  invalidateCache(): void {
    this.cachedRecords = null;
    this.inFlightRecords = null;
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

  listRecords(options?: { forceRefresh?: boolean }): Promise<ParsedTarotRecord[]> {
    this.assertAuthorized();
    if (!options?.forceRefresh && this.cachedRecords) {
      return Promise.resolve(this.cachedRecords);
    }
    if (!options?.forceRefresh && this.inFlightRecords) {
      return this.inFlightRecords;
    }
    const request = this.repository.listRecords()
      .then((records) => {
        this.cachedRecords = records;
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
    }
  }

  async deleteRecord(recordId: string): Promise<void> {
    this.assertAuthorized();
    await this.repository.deleteRecord(recordId);
    if (this.cachedRecords) {
      this.cachedRecords = this.cachedRecords.filter((item) => item.id !== recordId);
    }
  }

  async deleteGroup(groupId: string): Promise<number> {
    this.assertAuthorized();
    const deleted = await this.repository.deleteGroup(groupId);
    if (this.cachedRecords) {
      this.cachedRecords = this.cachedRecords.filter((item) => item.groupId !== groupId);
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
