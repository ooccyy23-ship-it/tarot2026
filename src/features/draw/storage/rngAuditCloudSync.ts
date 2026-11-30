import {
  doc,
  getDocFromServer,
  increment,
  serverTimestamp,
  setDoc,
  Timestamp,
  type DocumentData,
  type Firestore,
} from "firebase/firestore";
import { getAllowedUid, isAllowedUid } from "../../auth/authAccess";
import { getFirebaseAuth } from "../../../lib/firebase";
import { getFirestoreDatabase } from "../../../lib/firestore";
import {
  RNG_AUDIT_VERSION,
  type RngAuditEntry,
  type RngAuditPositionCounters,
  type RngAuditSummary,
} from "./rngAuditStorage";

export const RNG_AUDIT_PENDING_KEY = "tarot2026:rng-audit-pending-sync:v1";

export type CloudRngAuditFetchResult =
  | { status: "ready"; summary: RngAuditSummary }
  | { status: "empty" }
  | { status: "rules_required" }
  | { status: "unavailable"; message: string };

function getDefaultStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadPendingRngAuditEntries(
  storage: Pick<Storage, "getItem"> | null = getDefaultStorage(),
): RngAuditEntry[] {
  if (!storage) return [];
  try {
    const parsed: unknown = JSON.parse(storage.getItem(RNG_AUDIT_PENDING_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is RngAuditEntry =>
      typeof item === "object"
      && item !== null
      && typeof (item as RngAuditEntry).id === "string"
      && typeof (item as RngAuditEntry).position === "number"
      && ((item as RngAuditEntry).orientation === "upright" || (item as RngAuditEntry).orientation === "reversed"),
    );
  } catch {
    return [];
  }
}

function savePendingRngAuditEntries(
  entries: RngAuditEntry[],
  storage: Pick<Storage, "setItem" | "removeItem"> | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    if (entries.length === 0) storage.removeItem(RNG_AUDIT_PENDING_KEY);
    else storage.setItem(RNG_AUDIT_PENDING_KEY, JSON.stringify(entries.slice(-5000)));
  } catch {
    // Ignore localStorage quota or privacy errors.
  }
}

export function enqueuePendingRngAuditEntry(
  entry: RngAuditEntry,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null = getDefaultStorage(),
): number {
  const current = loadPendingRngAuditEntries(storage);
  if (current.some((item) => item.id === entry.id)) return current.length;
  const next = [...current, entry];
  savePendingRngAuditEntries(next, storage);
  return next.length;
}

export function buildRngAuditIncrementPayload(entries: RngAuditEntry[]): Record<string, unknown> {
  let upright = 0;
  let reversed = 0;
  const posCounts: Record<number, { upright: number; reversed: number }> = {
    1: { upright: 0, reversed: 0 },
    2: { upright: 0, reversed: 0 },
    3: { upright: 0, reversed: 0 },
    4: { upright: 0, reversed: 0 },
    5: { upright: 0, reversed: 0 },
  };

  for (const entry of entries) {
    const pos = Math.min(5, Math.max(1, Math.floor(entry.position) || 1));
    if (entry.orientation === "upright") {
      upright += 1;
      posCounts[pos].upright += 1;
    } else {
      reversed += 1;
      posCounts[pos].reversed += 1;
    }
  }

  const payload: Record<string, unknown> = {
    schemaVersion: 1,
    rngVersion: RNG_AUDIT_VERSION,
    total: increment(upright + reversed),
    upright: increment(upright),
    reversed: increment(reversed),
    updatedAt: serverTimestamp(),
  };

  for (let pos = 1; pos <= 5; pos += 1) {
    payload[`pos${pos}Upright`] = increment(posCounts[pos].upright);
    payload[`pos${pos}Reversed`] = increment(posCounts[pos].reversed);
  }

  return payload;
}

export function parseCloudRngAuditSummary(data: DocumentData): RngAuditSummary {
  const upright = Math.max(0, Math.floor(Number(data.upright) || 0));
  const reversed = Math.max(0, Math.floor(Number(data.reversed) || 0));
  const total = upright + reversed;
  const byPosition: RngAuditPositionCounters[] = [1, 2, 3, 4, 5].map((position) => {
    const posUpright = Math.max(0, Math.floor(Number(data[`pos${position}Upright`]) || 0));
    const posReversed = Math.max(0, Math.floor(Number(data[`pos${position}Reversed`]) || 0));
    return {
      position,
      total: posUpright + posReversed,
      upright: posUpright,
      reversed: posReversed,
    };
  });
  const updatedAt = data.updatedAt instanceof Timestamp
    ? data.updatedAt.toDate().toISOString()
    : typeof data.updatedAt === "string"
      ? data.updatedAt
      : "";

  return {
    rngVersion: RNG_AUDIT_VERSION,
    updatedAt,
    total,
    upright,
    reversed,
    uprightRate: total === 0 ? 0 : Math.round((upright / total) * 1000) / 10,
    reversedRate: total === 0 ? 0 : Math.round((reversed / total) * 1000) / 10,
    byPosition,
    recentEntryCount: total,
  };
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

function summaryDocRef(db: Firestore, userId: string) {
  return doc(db, "users", userId, "rngAudit", "summary");
}

export async function flushPendingRngAuditToCloud(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null = getDefaultStorage(),
): Promise<{ syncedCount: number; status: "synced" | "idle" | "rules_required" | "unavailable" }> {
  const pending = loadPendingRngAuditEntries(storage);
  if (pending.length === 0) return { syncedCount: 0, status: "idle" };

  const uid = getAuthorizedUid();
  if (!uid) return { syncedCount: 0, status: "unavailable" };

  try {
    const db = getFirestoreDatabase();
    await setDoc(summaryDocRef(db, uid), buildRngAuditIncrementPayload(pending), { merge: true });
    const latestPending = loadPendingRngAuditEntries(storage);
    const flushedIds = new Set(pending.map((item) => item.id));
    savePendingRngAuditEntries(
      latestPending.filter((item) => !flushedIds.has(item.id)),
      storage,
    );
    return { syncedCount: pending.length, status: "synced" };
  } catch (reason) {
    if (isPermissionDeniedError(reason)) return { syncedCount: 0, status: "rules_required" };
    return { syncedCount: 0, status: "unavailable" };
  }
}

export function queueAndSyncRngAuditEntry(entry: RngAuditEntry | null): void {
  if (!entry) return;
  enqueuePendingRngAuditEntry(entry);
  void flushPendingRngAuditToCloud();
}

export async function fetchCloudRngAuditSummary(): Promise<CloudRngAuditFetchResult> {
  const uid = getAuthorizedUid();
  if (!uid) return { status: "unavailable", message: "尚未登入授權帳號。" };

  try {
    const db = getFirestoreDatabase();
    const snapshot = await getDocFromServer(summaryDocRef(db, uid));
    if (!snapshot.exists()) return { status: "empty" };
    return { status: "ready", summary: parseCloudRngAuditSummary(snapshot.data()) };
  } catch (reason) {
    if (isPermissionDeniedError(reason)) return { status: "rules_required" };
    return {
      status: "unavailable",
      message: reason instanceof Error ? reason.message : "無法讀取雲端 RNG 稽核資料。",
    };
  }
}

export async function resetCloudRngAuditSummary(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null = getDefaultStorage(),
): Promise<{ status: "reset" | "rules_required" | "unavailable" }> {
  savePendingRngAuditEntries([], storage);
  const uid = getAuthorizedUid();
  if (!uid) return { status: "unavailable" };

  try {
    const db = getFirestoreDatabase();
    const zeroPayload: Record<string, unknown> = {
      schemaVersion: 1,
      rngVersion: RNG_AUDIT_VERSION,
      total: 0,
      upright: 0,
      reversed: 0,
      updatedAt: serverTimestamp(),
    };
    for (let pos = 1; pos <= 5; pos += 1) {
      zeroPayload[`pos${pos}Upright`] = 0;
      zeroPayload[`pos${pos}Reversed`] = 0;
    }
    await setDoc(summaryDocRef(db, uid), zeroPayload);
    return { status: "reset" };
  } catch (reason) {
    if (isPermissionDeniedError(reason)) return { status: "rules_required" };
    return { status: "unavailable" };
  }
}
