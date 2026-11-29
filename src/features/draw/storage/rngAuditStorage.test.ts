import { describe, expect, it } from "vitest";
import {
  clearRngAuditLog,
  loadRngAuditSummary,
  recordRngAuditEvent,
  RNG_AUDIT_VERSION,
} from "./rngAuditStorage";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  };
}

describe("rngAuditStorage", () => {
  it("records upright and reversed flip events and aggregates by position", () => {
    const storage = createMemoryStorage();
    recordRngAuditEvent({
      mode: "five",
      position: 1,
      result: { coinSide: "heads", orientation: "upright", stoppedAt: "2026-11-29T13:00:00.000Z" },
    }, storage);
    recordRngAuditEvent({
      mode: "five",
      position: 3,
      result: { coinSide: "tails", orientation: "reversed", stoppedAt: "2026-11-29T13:00:02.000Z" },
    }, storage);
    recordRngAuditEvent({
      mode: "single",
      position: 1,
      result: { coinSide: "tails", orientation: "reversed", stoppedAt: "2026-11-29T13:00:05.000Z" },
    }, storage);

    const summary = loadRngAuditSummary(storage);
    expect(summary.rngVersion).toBe(RNG_AUDIT_VERSION);
    expect(summary.total).toBe(3);
    expect(summary.upright).toBe(1);
    expect(summary.reversed).toBe(2);
    expect(summary.byPosition[0]).toEqual({ position: 1, total: 2, upright: 1, reversed: 1 });
    expect(summary.byPosition[2]).toEqual({ position: 3, total: 1, upright: 0, reversed: 1 });
    expect(summary.recentEntryCount).toBe(3);

    clearRngAuditLog(storage);
    expect(loadRngAuditSummary(storage).total).toBe(0);
  });

  it("recovers safely from corrupted JSON in storage", () => {
    const storage = createMemoryStorage();
    storage.setItem("tarot2026:rng-audit-log:v1", "{bad-json");
    expect(loadRngAuditSummary(storage).total).toBe(0);
  });
});
