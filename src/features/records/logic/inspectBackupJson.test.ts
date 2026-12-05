import { describe, expect, it } from "vitest";
import {
  createSelectedErasResearchJsonPayload,
  createTarotBackupPayload,
  serializeTarotBackupJson,
} from "./tarotRecordBackup";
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

  it("inspects selected_eras research JSON and flags missing archive records in full_backup", () => {
    const emptyRng = {
      rngVersion: "crypto_uint32_parity_v1" as const,
      updatedAt: "",
      total: 0,
      upright: 0,
      reversed: 0,
      uprightRate: 0,
      reversedRate: 0,
      byPosition: [],
      recentEntryCount: 0,
    };

    const researchPayload = createSelectedErasResearchJsonPayload({
      records: [],
      selectedEraIds: ["active"],
      selectionLabel: "第三期 Plan B",
      eraLabels: ["第三期 Plan B"],
      localRngAudit: emptyRng,
      exportedAt: new Date("2026-12-05T12:00:00Z"),
    });
    const resCheck = inspectTarotBackupJson(serializeTarotBackupJson(researchPayload));
    expect(resCheck.valid).toBe(true);
    expect(resCheck.exportScope).toBe("selected_eras");
    expect(resCheck.selectionLabel).toBe("第三期 Plan B");

    const brokenArchiveFull = createTarotBackupPayload({
      groups: [],
      records: [],
      localRngAudit: emptyRng,
      archiveSettings: {
        schemaVersion: 1,
        cutoffEnabled: true,
        legacyCutoffDate: "2026-11-30",
        activeEraStartDate: "2026-12-01",
        activeEraLabel: "第三期",
        legacyEraLabel: "第二期",
        archivedSets: [
          {
            id: "arc-1",
            label: "第一期 Plan B",
            groupCount: 132,
            recordCount: 660,
            dateFrom: "2026-02-12",
            dateTo: "2026-03-23",
            hasInterpretations: false,
            chunkCount: 9,
            importedAt: "2026-12-01T00:00:00Z",
          },
        ],
        updatedAt: "2026-12-01T00:00:00Z",
      },
      importedArchiveRecords: {},
      failedArchiveSetIds: ["arc-1"],
      exportedAt: new Date("2026-12-05T12:00:00Z"),
    });
    const fullCheck = inspectTarotBackupJson(serializeTarotBackupJson(brokenArchiveFull));
    expect(fullCheck.valid).toBe(true);
    expect(fullCheck.warnings.some((w) => w.includes("未包含任何封存單牌內容"))).toBe(true);
    expect(fullCheck.warnings.some((w) => w.includes("讀取失敗"))).toBe(true);
  });
});
