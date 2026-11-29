import { describe, expect, it } from "vitest";
import { RNG_AUDIT_VERSION, type RngAuditEntry } from "./rngAuditStorage";
import {
  buildRngAuditIncrementPayload,
  enqueuePendingRngAuditEntry,
  loadPendingRngAuditEntries,
  parseCloudRngAuditSummary,
} from "./rngAuditCloudSync";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  };
}

const sampleEntries: RngAuditEntry[] = [
  {
    id: "e1",
    timestamp: "2026-11-29T14:00:00.000Z",
    mode: "five",
    position: 1,
    coinSide: "heads",
    orientation: "upright",
    rngVersion: RNG_AUDIT_VERSION,
  },
  {
    id: "e2",
    timestamp: "2026-11-29T14:00:02.000Z",
    mode: "five",
    position: 3,
    coinSide: "tails",
    orientation: "reversed",
    rngVersion: RNG_AUDIT_VERSION,
  },
];

describe("rngAuditCloudSync helpers", () => {
  it("deduplicates pending queue entries in storage", () => {
    const storage = createMemoryStorage();
    expect(enqueuePendingRngAuditEntry(sampleEntries[0], storage)).toBe(1);
    expect(enqueuePendingRngAuditEntry(sampleEntries[0], storage)).toBe(1);
    expect(enqueuePendingRngAuditEntry(sampleEntries[1], storage)).toBe(2);
    expect(loadPendingRngAuditEntries(storage)).toHaveLength(2);
  });

  it("builds atomic increment payload and parses cloud summary document", () => {
    const payload = buildRngAuditIncrementPayload(sampleEntries);
    expect(payload.schemaVersion).toBe(1);
    expect(payload.rngVersion).toBe(RNG_AUDIT_VERSION);
    expect(payload.total).toBeDefined();
    expect(payload.pos1Upright).toBeDefined();
    expect(payload.pos3Reversed).toBeDefined();

    const parsed = parseCloudRngAuditSummary({
      upright: 12,
      reversed: 8,
      pos1Upright: 4,
      pos1Reversed: 1,
      pos3Upright: 2,
      pos3Reversed: 3,
      updatedAt: "2026-11-29T14:05:00.000Z",
    });
    expect(parsed.total).toBe(20);
    expect(parsed.uprightRate).toBe(60);
    expect(parsed.reversedRate).toBe(40);
    expect(parsed.byPosition[0]).toEqual({ position: 1, total: 5, upright: 4, reversed: 1 });
    expect(parsed.byPosition[2]).toEqual({ position: 3, total: 5, upright: 2, reversed: 3 });
  });
});
