import { describe, expect, it } from "vitest";
import { createTarotBackupPayload, serializeTarotBackupJson } from "./tarotRecordBackup";
import { inspectTarotBackupJson } from "./inspectBackupJson";
import { evaluateBackupReminder } from "../storage/backupReminderStorage";

describe("inspectTarotBackupJson & backupReminder", () => {
  it("validates a genuine tarot2026 backup JSON and rejects invalid JSON", () => {
    const payload = createTarotBackupPayload({
      groups: [],
      records: [],
      localRngAudit: {
        rngVersion: "crypto_uint32_parity_v1",
        updatedAt: "",
        total: 10,
        upright: 5,
        reversed: 5,
        uprightRate: 50,
        reversedRate: 50,
        byPosition: [],
        recentEntryCount: 10,
      },
      exportedAt: new Date("2026-12-01T12:00:00Z"),
    });

    const ok = inspectTarotBackupJson(serializeTarotBackupJson(payload));
    expect(ok.valid).toBe(true);
    expect(ok.localRngTotal).toBe(10);
    expect(ok.schemaVersion).toBe(1);

    const bad = inspectTarotBackupJson("{not json");
    expect(bad.valid).toBe(false);
    expect(bad.errors.length).toBeGreaterThan(0);

    const wrongApp = inspectTarotBackupJson(JSON.stringify({ app: "other", schemaVersion: 1 }));
    expect(wrongApp.valid).toBe(false);
  });

  it("triggers backup reminder after 14 days or 15 new groups and respects snooze", () => {
    const now = new Date("2026-12-20T00:00:00Z");

    const stale = evaluateBackupReminder(20, {
      lastBackupAt: "2026-12-01T00:00:00Z",
      lastBackupGroupCount: 18,
    }, now);
    expect(stale.shouldRemind).toBe(true);
    expect(stale.reason).toBe("stale_days");

    const manyNew = evaluateBackupReminder(40, {
      lastBackupAt: "2026-12-18T00:00:00Z",
      lastBackupGroupCount: 20,
    }, now);
    expect(manyNew.shouldRemind).toBe(true);
    expect(manyNew.reason).toBe("new_groups");

    const snoozed = evaluateBackupReminder(40, {
      lastBackupAt: "2026-12-01T00:00:00Z",
      lastBackupGroupCount: 10,
      snoozedUntil: "2026-12-25T00:00:00Z",
    }, now);
    expect(snoozed.shouldRemind).toBe(false);
  });
});
