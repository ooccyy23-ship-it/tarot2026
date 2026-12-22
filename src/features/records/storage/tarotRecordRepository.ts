import {
  collection,
  doc,
  getCountFromServer,
  getDocFromServer,
  getDocsFromCache,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Firestore,
} from "firebase/firestore";
import { getTarotCardMetadata } from "../../../data/tarotCardCatalog";
import { getAllCachedImportedArchiveRecords } from "../../archive/storage/archiveService";
import { resolveUniqueGroupId } from "../logic/tarotRecordCollection";
import { createTarotRecordCompatibilityFingerprint } from "../logic/tarotRecordFingerprint";
import type {
  ParsedTarotGroup,
  ParsedTarotRecord,
  TarotRecordEditableFields,
  TarotRecordGroupSummary,
  TarotRecordDuplicate,
  TarotOrientationLabel,
  TarotResearchDirectionCode,
} from "../types/tarotRecord";

const RECORD_COLLECTION = "tarotRecords";
const GROUP_COLLECTION = "tarotRecordGroups";

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  return typeof value === "string" ? value : "";
}

function toRecord(data: DocumentData, id: string): ParsedTarotRecord {
  if (data.id !== id || typeof data.groupId !== "string") {
    throw new Error(`抽牌紀錄 ${id} 的資料格式不正確。`);
  }
  return {
    ...data,
    id,
    recordType: data.recordType === "open_observation" ? "open_observation" : "questioned",
    questionText: typeof data.questionText === "string" ? data.questionText : "",
    position: Number(data.position ?? data.questionOrder ?? 0) || undefined,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  } as ParsedTarotRecord;
}

function toGroupSummary(data: DocumentData, id: string): TarotRecordGroupSummary {
  return {
    groupId: id,
    groupTitle: String(data.groupTitle ?? ""),
    observationDate: String(data.observationDate ?? ""),
    observationTime: String(data.observationTime ?? ""),
    observationDateTime: String(data.observationDateTime ?? ""),
    recordCount: Number(data.recordCount ?? 0),
    importSource: data.importSource,
    drawResultId: typeof data.drawResultId === "string" ? data.drawResultId : undefined,
    fingerprint: typeof data.fingerprint === "string" ? data.fingerprint : undefined,
    recordType: data.recordType === "open_observation" ? "open_observation" : "questioned",
    observationCode: typeof data.observationCode === "string" ? data.observationCode : undefined,
    drawMethod: typeof data.drawMethod === "string" ? data.drawMethod : undefined,
    drawProvenance: data.drawProvenance && typeof data.drawProvenance === "object"
      ? (data.drawProvenance as TarotRecordGroupSummary["drawProvenance"])
      : undefined,
    note: typeof data.note === "string" ? data.note : undefined,
    primaryResearchDirection:
      typeof data.primaryResearchDirection === "string" && /^D(0[1-9]|1[0-2])$/.test(data.primaryResearchDirection)
        ? (data.primaryResearchDirection as TarotResearchDirectionCode)
        : null,
    secondaryResearchDirections: Array.isArray(data.secondaryResearchDirections)
      ? data.secondaryResearchDirections.filter(
          (item): item is TarotResearchDirectionCode => typeof item === "string" && /^D(0[1-9]|1[0-2])$/.test(item),
        )
      : [],
    researchDirectionCodingSource:
      data.researchDirectionCodingSource === "PRE_REGISTERED" || data.researchDirectionCodingSource === "POST_HOC"
        ? data.researchDirectionCodingSource
        : null,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function validateGroup(group: ParsedTarotGroup): void {
  const count = group.records.length;
  if (count !== 3 && count !== 5) throw new Error("每個題組必須正好包含 3 筆（三牌陣）或 5 筆（五牌陣）抽牌紀錄。");
  const orders = group.records.map((record) => record.questionOrder);
  const expectedOrders = Array.from({ length: count }, (_, index) => index + 1);
  if (new Set(orders).size !== count || !expectedOrders.every((order) => orders.includes(order))) {
    throw new Error(`題序必須完整且固定為 1 至 ${count}。`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(group.observationDate) || !/^\d{2}:\d{2}$/.test(group.observationTime)) {
    throw new Error("日期時間格式無效，無法儲存。");
  }
  if (!group.records.every((record) => record.groupId === group.groupId)) {
    throw new Error("同一題組的紀錄必須共用同一個 groupId。");
  }
  if (new Set(group.records.map((record) => record.id)).size !== count) {
    throw new Error("同一題組內各筆紀錄的 id 必須各自唯一。");
  }
  const recordType = group.recordType ?? "questioned";
  if (recordType === "open_observation") {
    if (!group.observationCode?.trim()) throw new Error("無題觀測缺少觀測編號。");
    if (!group.records.every((record) => !record.questionText.trim())) {
      throw new Error("無題觀測不得包含題目文字。");
    }
  } else if (!group.records.every((record) => record.questionText.trim())) {
    throw new Error("題組觀測的題目文字不可空白。");
  }
  if (!group.records.every((record) => getTarotCardMetadata(record.cardName))) {
    throw new Error("所有牌卡都必須是標準78張牌中的有效牌名。");
  }
}

export class TarotRecordRepository {
  constructor(private readonly database: Firestore) {}

  private groupRef(groupId: string) {
    return doc(this.database, GROUP_COLLECTION, groupId);
  }

  private recordRef(recordId: string) {
    return doc(this.database, RECORD_COLLECTION, recordId);
  }

  async saveGroup(group: ParsedTarotGroup): Promise<ParsedTarotGroup> {
    validateGroup(group);
    const archivedGroupIds = new Set<string>();
    const cachedArchives = getAllCachedImportedArchiveRecords();
    for (const records of Object.values(cachedArchives)) {
      for (const item of records) {
        if (item.groupId) archivedGroupIds.add(item.groupId);
      }
    }
    const resolvedGroupId = await resolveUniqueGroupId(group.groupId, async (candidate) => (
      archivedGroupIds.has(candidate)
      || (await getDocFromServer(this.groupRef(candidate))).exists()
    ));
    const batch = writeBatch(this.database);
    const timestamp = serverTimestamp();
    const recordType = group.recordType ?? "questioned";
    // P1 / P4-R05：無題觀測強制維持未分類；次方向保留原序不排序
    const primaryResearchDirection = recordType === "open_observation" ? null : (group.primaryResearchDirection ?? null);
    const secondaryResearchDirections = recordType === "open_observation"
      ? []
      : [...new Set((group.secondaryResearchDirections ?? []).filter((code) => code && code !== primaryResearchDirection))];
    const hasResearchDirection = Boolean(primaryResearchDirection) || secondaryResearchDirections.length > 0;
    const researchDirectionCodingSource = hasResearchDirection
      ? (group.researchDirectionCodingSource ?? null)
      : null;
    const storedRecords = group.records.map((record) => ({
      ...record,
      id: `${resolvedGroupId}-${String(record.questionOrder).padStart(2, "0")}`,
      groupId: resolvedGroupId,
      recordType,
      observationCode: group.observationCode ?? null,
      position: record.questionOrder,
      weekdayLabel: group.weekdayLabel ?? null,
      drawMethod: record.drawMethod ?? group.drawMethod ?? null,
      drawProvenance: record.drawProvenance ?? group.drawProvenance ?? null,
      note: group.note ?? "",
      primaryResearchDirection,
      secondaryResearchDirections,
      researchDirectionCodingSource,
      cardName: record.normalizedCardName,
      importSource: group.importSource ?? "manual_text",
      drawResultId: record.drawResultId ?? group.drawResultId ?? null,
      fingerprint: group.fingerprint ?? null,
      createdAt: timestamp,
      updatedAt: timestamp,
    }));
    batch.set(this.groupRef(resolvedGroupId), {
      groupId: resolvedGroupId,
      groupTitle: group.groupTitle,
      recordType,
      observationCode: group.observationCode ?? null,
      observationDate: group.observationDate,
      observationTime: group.observationTime,
      observationDateTime: group.observationDateTime,
      recordCount: storedRecords.length,
      importSource: group.importSource ?? "manual_text",
      drawResultId: group.drawResultId ?? null,
      sourceQuestionGroupId: group.sourceQuestionGroupId ?? null,
      drawMode: group.drawMode ?? null,
      weekdayLabel: group.weekdayLabel ?? null,
      sequences: group.sequences ?? null,
      drawMethod: group.drawMethod ?? null,
      drawProvenance: group.drawProvenance ?? null,
      note: group.note ?? "",
      primaryResearchDirection,
      secondaryResearchDirections,
      researchDirectionCodingSource,
      fingerprint: group.fingerprint ?? null,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    for (const record of storedRecords) batch.set(this.recordRef(record.id), record);
    await batch.commit();

    const now = new Date().toISOString();
    return {
      ...group,
      groupId: resolvedGroupId,
      records: group.records.map((record) => ({
        ...record,
        id: `${resolvedGroupId}-${String(record.questionOrder).padStart(2, "0")}`,
        groupId: resolvedGroupId,
        cardName: record.normalizedCardName,
        createdAt: now,
        updatedAt: now,
      })),
    };
  }

  async findDuplicateGroup(group: ParsedTarotGroup): Promise<TarotRecordDuplicate | null> {
    const checks: Array<["drawResultId" | "fingerprint", string | undefined]> = [
      ["drawResultId", group.drawResultId],
      ["fingerprint", group.fingerprint],
    ];
    for (const [field, value] of checks) {
      if (!value) continue;
      const snapshot = await getDocsFromServer(query(
        collection(this.database, GROUP_COLLECTION),
        where(field, "==", value),
        limit(1),
      ));
      const match = snapshot.docs[0];
      if (match) return toGroupSummary(match.data(), match.id);
    }
    const sameTime = await getDocsFromServer(query(
      collection(this.database, GROUP_COLLECTION),
      where("observationDateTime", "==", group.observationDateTime),
    ));
    const expectedCompatibilityFingerprint = createTarotRecordCompatibilityFingerprint(group);
    for (const groupDocument of sameTime.docs) {
      const summary = toGroupSummary(groupDocument.data(), groupDocument.id);
      if (summary.groupTitle !== group.groupTitle) continue;
      const recordSnapshot = await getDocsFromServer(query(
        collection(this.database, RECORD_COLLECTION),
        where("groupId", "==", summary.groupId),
      ));
      const storedRecords = recordSnapshot.docs.map((item) => toRecord(item.data(), item.id));
      // P4-R09：以實際組內牌數比對（支援三牌與五牌）；若兩者皆有明確操作模式且不同，不視為重複（不以 GRP/OBS 前綴推斷抽法）
      if (storedRecords.length !== group.records.length) continue;
      if (
        group.drawProvenance?.operationMode
        && group.drawProvenance.operationMode !== "unknown"
        && summary.drawProvenance?.operationMode
        && summary.drawProvenance.operationMode !== "unknown"
        && group.drawProvenance.operationMode !== summary.drawProvenance.operationMode
      ) {
        continue;
      }
      const compatibilityFingerprint = createTarotRecordCompatibilityFingerprint({
        observationDate: summary.observationDate,
        observationTime: summary.observationTime,
        groupTitle: summary.groupTitle,
        records: storedRecords,
      });
      if (compatibilityFingerprint === expectedCompatibilityFingerprint) return summary;
    }
    return null;
  }

  async getRecord(recordId: string): Promise<ParsedTarotRecord | null> {
    const snapshot = await getDocFromServer(this.recordRef(recordId));
    return snapshot.exists() ? toRecord(snapshot.data(), snapshot.id) : null;
  }

  async listRecordsFromCache(): Promise<ParsedTarotRecord[]> {
    try {
      const snapshot = await getDocsFromCache(query(
        collection(this.database, RECORD_COLLECTION),
        orderBy("observationDateTime", "desc"),
      ));
      return snapshot.docs.map((item) => toRecord(item.data(), item.id));
    } catch {
      return [];
    }
  }

  async listRecords(): Promise<ParsedTarotRecord[]> {
    const snapshot = await getDocsFromServer(query(
      collection(this.database, RECORD_COLLECTION),
      orderBy("observationDateTime", "desc"),
    ));
    return snapshot.docs.map((item) => toRecord(item.data(), item.id));
  }

  /** OPT-01: Incremental server fetch for records updated after `sinceIso` (single-field index). */
  async listRecordsUpdatedSince(sinceIso: string): Promise<ParsedTarotRecord[]> {
    const sinceDate = new Date(sinceIso);
    if (Number.isNaN(sinceDate.getTime())) {
      return this.listRecords();
    }
    const snapshot = await getDocsFromServer(query(
      collection(this.database, RECORD_COLLECTION),
      where("updatedAt", ">", Timestamp.fromDate(sinceDate)),
      orderBy("updatedAt", "asc"),
    ));
    return snapshot.docs.map((item) => toRecord(item.data(), item.id));
  }

  /** OPT-01: Lightweight server count (~1 Read per 1,000 docs) to detect cross-device deletes. */
  async countRecordsOnServer(): Promise<number> {
    const snapshot = await getCountFromServer(collection(this.database, RECORD_COLLECTION));
    return snapshot.data().count;
  }

  async listRecordsByGroup(groupId: string): Promise<ParsedTarotRecord[]> {
    const snapshot = await getDocsFromServer(query(
      collection(this.database, RECORD_COLLECTION),
      where("groupId", "==", groupId),
    ));
    return snapshot.docs.map((item) => toRecord(item.data(), item.id));
  }

  async listGroups(): Promise<TarotRecordGroupSummary[]> {
    const snapshot = await getDocsFromServer(query(
      collection(this.database, GROUP_COLLECTION),
      orderBy("observationDateTime", "desc"),
    ));
    return snapshot.docs.map((item) => toGroupSummary(item.data(), item.id));
  }

  async updateRecord(recordId: string, fields: TarotRecordEditableFields): Promise<ParsedTarotRecord> {
    const metadata = getTarotCardMetadata(fields.cardName);
    if (!metadata) throw new Error(`牌名「${fields.cardName}」不在標準78張牌中。`);
    const reference = this.recordRef(recordId);
    const snapshot = await getDocFromServer(reference);
    if (!snapshot.exists()) throw new Error("找不到要修改的抽牌紀錄。");
    const current = toRecord(snapshot.data(), snapshot.id);
    const questionText = current.recordType === "open_observation" ? "" : fields.questionText.trim();
    if (current.recordType !== "open_observation" && !questionText) throw new Error("題目文字不可空白。");
    const orientationLabel: TarotOrientationLabel = fields.orientation === "upright" ? "正位" : "逆位";
    const patch = {
      questionText,
      cardName: metadata.name,
      normalizedCardName: metadata.name,
      arcanaType: metadata.arcanaType,
      suit: metadata.suit,
      rank: metadata.rank,
      orientation: fields.orientation,
      orientationLabel,
      updatedAt: serverTimestamp(),
    };
    await updateDoc(reference, patch);
    return { ...current, ...patch, updatedAt: new Date().toISOString() };
  }

  async updateOpenObservationNote(groupId: string, note: string): Promise<void> {
    const reference = this.groupRef(groupId);
    const snapshot = await getDocFromServer(reference);
    if (!snapshot.exists()) throw new Error("找不到這筆無題觀測。");
    const summary = toGroupSummary(snapshot.data(), snapshot.id);
    if (summary.recordType !== "open_observation") throw new Error("只有無題觀測可以在此修改備註。");
    const trimmed = note.trim();
    const records = await getDocsFromServer(query(collection(this.database, RECORD_COLLECTION), where("groupId", "==", groupId)));
    const batch = writeBatch(this.database);
    batch.update(reference, { note: trimmed, updatedAt: serverTimestamp() });
    records.docs.forEach((item) => batch.update(item.ref, { note: trimmed, updatedAt: serverTimestamp() }));
    await batch.commit();
  }

  /**
   * 受控事後補登研究面向（僅限原始分類為空之有題觀測）：
   * - 僅更新 primaryResearchDirection / secondaryResearchDirections / researchDirectionCodingSource('POST_HOC') / updatedAt
   * - 絕不覆寫已有非空白分類之文件，絕不寫入無題觀測
   * - 單一題組以單筆 writeBatch 原子提交
   */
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
    const primary = input.primaryResearchDirection;
    if (!/^D(0[1-9]|1[0-2])$/.test(primary)) {
      throw new Error(`無效的主要研究面向代碼：${String(primary)}`);
    }
    const secondary = [...new Set(
      input.secondaryResearchDirections.filter(
        (code): code is TarotResearchDirectionCode => /^D(0[1-9]|1[0-2])$/.test(code) && code !== primary,
      ),
    )].sort();

    const groupRef = this.groupRef(input.groupId);
    const groupSnap = await getDocFromServer(groupRef);
    if (!groupSnap.exists()) {
      throw new Error(`找不到題組文件：${input.groupId}`);
    }
    const groupData = groupSnap.data();
    if (groupData.recordType === "open_observation") {
      throw new Error(`無題觀測（${input.groupId}）禁止補登研究面向。`);
    }

    const batch = writeBatch(this.database);
    const timestamp = serverTimestamp();
    const patch = {
      primaryResearchDirection: primary,
      secondaryResearchDirections: secondary,
      researchDirectionCodingSource: "POST_HOC" as const,
      updatedAt: timestamp,
    };

    let updatedGroupSummary = false;
    const hasExistingGroupDir =
      Boolean(groupData.primaryResearchDirection)
      || (Array.isArray(groupData.secondaryResearchDirections) && groupData.secondaryResearchDirections.length > 0)
      || Boolean(groupData.researchDirectionCodingSource);
    if (input.updateGroupSummary !== false && !hasExistingGroupDir) {
      batch.update(groupRef, patch);
      updatedGroupSummary = true;
    }

    const updatedRecordIds: string[] = [];
    const skippedExistingRecordIds: string[] = [];
    for (const recordId of input.recordIds) {
      const recRef = this.recordRef(recordId);
      const recSnap = await getDocFromServer(recRef);
      if (!recSnap.exists()) {
        throw new Error(`找不到原始牌卡紀錄：${recordId}`);
      }
      const recData = recSnap.data();
      if (recData.groupId !== input.groupId) {
        throw new Error(`紀錄 ${recordId} 所屬題組（${String(recData.groupId)}）與目標 ${input.groupId} 不符。`);
      }
      if (recData.recordType === "open_observation") {
        throw new Error(`無題觀測紀錄（${recordId}）禁止補登研究面向。`);
      }
      const hasExistingRecDir =
        Boolean(recData.primaryResearchDirection)
        || (Array.isArray(recData.secondaryResearchDirections) && recData.secondaryResearchDirections.length > 0)
        || Boolean(recData.researchDirectionCodingSource);
      if (hasExistingRecDir) {
        skippedExistingRecordIds.push(recordId);
        continue;
      }
      batch.update(recRef, patch);
      updatedRecordIds.push(recordId);
    }

    if (updatedGroupSummary || updatedRecordIds.length > 0) {
      await batch.commit();
    }

    return {
      groupId: input.groupId,
      updatedGroupSummary,
      updatedRecordIds,
      skippedExistingRecordIds,
    };
  }

  async deleteRecord(recordId: string): Promise<void> {
    const recordRef = this.recordRef(recordId);
    const recordSnapshot = await getDocFromServer(recordRef);
    if (!recordSnapshot.exists()) return;
    const record = toRecord(recordSnapshot.data(), recordSnapshot.id);
    const groupRef = this.groupRef(record.groupId);
    const groupSnapshot = await getDocFromServer(groupRef);
    const batch = writeBatch(this.database);
    batch.delete(recordRef);
    if (groupSnapshot.exists()) {
      batch.update(groupRef, {
        recordCount: Math.max(0, Number(groupSnapshot.data().recordCount ?? 1) - 1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }

  async deleteGroup(groupId: string): Promise<number> {
    const snapshot = await getDocsFromServer(query(
      collection(this.database, RECORD_COLLECTION),
      where("groupId", "==", groupId),
    ));
    const batch = writeBatch(this.database);
    snapshot.docs.forEach((item) => batch.delete(item.ref));
    batch.delete(this.groupRef(groupId));
    await batch.commit();
    return snapshot.size;
  }
}

export const tarotRecordFirestorePaths = {
  records: "tarotRecords/{recordId}",
  groups: "tarotRecordGroups/{groupId}",
} as const;
