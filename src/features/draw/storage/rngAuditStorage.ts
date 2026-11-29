import type { OrientationResult } from "../../../types/tarot";

export const RNG_AUDIT_STORAGE_KEY = "tarot2026:rng-audit-log:v1";
export const RNG_AUDIT_VERSION = "crypto_uint32_parity_v1" as const;
export const RNG_AUDIT_MAX_ENTRIES = 5000;

export type RngAuditDrawMode = "five" | "single";

export type RngAuditEntry = {
  id: string;
  timestamp: string;
  mode: RngAuditDrawMode;
  position: number;
  coinSide: "heads" | "tails";
  orientation: "upright" | "reversed";
  rngVersion: typeof RNG_AUDIT_VERSION;
};

export type RngAuditPositionCounters = {
  position: number;
  total: number;
  upright: number;
  reversed: number;
};

export type RngAuditLogState = {
  schemaVersion: 1;
  rngVersion: typeof RNG_AUDIT_VERSION;
  updatedAt: string;
  totals: {
    total: number;
    upright: number;
    reversed: number;
  };
  byPosition: Record<string, { upright: number; reversed: number }>;
  entries: RngAuditEntry[];
};

export type RngAuditSummary = {
  rngVersion: typeof RNG_AUDIT_VERSION;
  updatedAt: string;
  total: number;
  upright: number;
  reversed: number;
  uprightRate: number;
  reversedRate: number;
  byPosition: RngAuditPositionCounters[];
  recentEntryCount: number;
};

function createEmptyState(updatedAt = ""): RngAuditLogState {
  return {
    schemaVersion: 1,
    rngVersion: RNG_AUDIT_VERSION,
    updatedAt,
    totals: { total: 0, upright: 0, reversed: 0 },
    byPosition: {},
    entries: [],
  };
}

function getDefaultStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseState(raw: string | null): RngAuditLogState {
  if (!raw) return createEmptyState();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.schemaVersion !== 1 || !isRecord(parsed.totals)) {
      return createEmptyState();
    }
    const upright = Math.max(0, Math.floor(Number(parsed.totals.upright) || 0));
    const reversed = Math.max(0, Math.floor(Number(parsed.totals.reversed) || 0));
    const byPosition: Record<string, { upright: number; reversed: number }> = {};
    if (isRecord(parsed.byPosition)) {
      for (const [key, value] of Object.entries(parsed.byPosition)) {
        if (!/^[1-5]$/.test(key) || !isRecord(value)) continue;
        byPosition[key] = {
          upright: Math.max(0, Math.floor(Number(value.upright) || 0)),
          reversed: Math.max(0, Math.floor(Number(value.reversed) || 0)),
        };
      }
    }
    const entries: RngAuditEntry[] = Array.isArray(parsed.entries)
      ? parsed.entries.filter((entry): entry is RngAuditEntry =>
          isRecord(entry)
          && typeof entry.id === "string"
          && typeof entry.timestamp === "string"
          && (entry.mode === "five" || entry.mode === "single")
          && typeof entry.position === "number"
          && (entry.coinSide === "heads" || entry.coinSide === "tails")
          && (entry.orientation === "upright" || entry.orientation === "reversed")
          && entry.rngVersion === RNG_AUDIT_VERSION,
        )
      : [];
    return {
      schemaVersion: 1,
      rngVersion: RNG_AUDIT_VERSION,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
      totals: {
        total: upright + reversed,
        upright,
        reversed,
      },
      byPosition,
      entries: entries.slice(-RNG_AUDIT_MAX_ENTRIES),
    };
  } catch {
    return createEmptyState();
  }
}

export function recordRngAuditEvent(
  input: {
    mode: RngAuditDrawMode;
    position: number;
    result: Pick<OrientationResult, "coinSide" | "orientation" | "stoppedAt">;
  },
  storage: Pick<Storage, "getItem" | "setItem"> | null = getDefaultStorage(),
): RngAuditEntry | null {
  if (!storage) return null;
  const safePosition = Math.min(5, Math.max(1, Math.floor(input.position) || 1));
  const timestamp = input.result.stoppedAt || new Date().toISOString();
  const state = parseState(storage.getItem(RNG_AUDIT_STORAGE_KEY));
  const entry: RngAuditEntry = {
    id: `${timestamp}-${input.mode}-${safePosition}-${state.totals.total + 1}`,
    timestamp,
    mode: input.mode,
    position: safePosition,
    coinSide: input.result.coinSide,
    orientation: input.result.orientation,
    rngVersion: RNG_AUDIT_VERSION,
  };

  const posKey = String(safePosition);
  const currentPos = state.byPosition[posKey] ?? { upright: 0, reversed: 0 };
  const nextPos = {
    upright: currentPos.upright + (entry.orientation === "upright" ? 1 : 0),
    reversed: currentPos.reversed + (entry.orientation === "reversed" ? 1 : 0),
  };

  const nextState: RngAuditLogState = {
    schemaVersion: 1,
    rngVersion: RNG_AUDIT_VERSION,
    updatedAt: timestamp,
    totals: {
      total: state.totals.total + 1,
      upright: state.totals.upright + (entry.orientation === "upright" ? 1 : 0),
      reversed: state.totals.reversed + (entry.orientation === "reversed" ? 1 : 0),
    },
    byPosition: {
      ...state.byPosition,
      [posKey]: nextPos,
    },
    entries: [...state.entries, entry].slice(-RNG_AUDIT_MAX_ENTRIES),
  };

  try {
    storage.setItem(RNG_AUDIT_STORAGE_KEY, JSON.stringify(nextState));
    return entry;
  } catch {
    return null;
  }
}

export function loadRngAuditSummary(
  storage: Pick<Storage, "getItem"> | null = getDefaultStorage(),
): RngAuditSummary {
  const state = storage ? parseState(storage.getItem(RNG_AUDIT_STORAGE_KEY)) : createEmptyState();
  const { total, upright, reversed } = state.totals;
  const byPosition: RngAuditPositionCounters[] = [1, 2, 3, 4, 5].map((position) => {
    const counts = state.byPosition[String(position)] ?? { upright: 0, reversed: 0 };
    return {
      position,
      total: counts.upright + counts.reversed,
      upright: counts.upright,
      reversed: counts.reversed,
    };
  });
  return {
    rngVersion: state.rngVersion,
    updatedAt: state.updatedAt,
    total,
    upright,
    reversed,
    uprightRate: total === 0 ? 0 : Math.round((upright / total) * 1000) / 10,
    reversedRate: total === 0 ? 0 : Math.round((reversed / total) * 1000) / 10,
    byPosition,
    recentEntryCount: state.entries.length,
  };
}

export function clearRngAuditLog(
  storage: Pick<Storage, "removeItem"> | null = getDefaultStorage(),
): void {
  try {
    storage?.removeItem(RNG_AUDIT_STORAGE_KEY);
  } catch {
    // Ignore storage unavailability.
  }
}
