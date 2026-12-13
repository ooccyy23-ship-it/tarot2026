import { describe, expect, it } from "vitest";
import { RNG_AUDIT_VERSION, type RngAuditSummary } from "../../draw/storage/rngAuditStorage";
import type { ParsedTarotRecord, TarotRecordGroupSummary } from "../types/tarotRecord";
import {
  buildGroupSummariesFromRecords,
  createSelectedErasResearchJsonPayload,
  createTarotBackupPayload,
  serializeTarotBackupJson,
  tarotBackupFilename,
  tarotSelectedErasJsonFilename,
} from "./tarotRecordBackup";

const emptyRng: RngAuditSummary = {
  rngVersion: RNG_AUDIT_VERSION,
  updatedAt: "",
  total: 0,
  upright: 0,
  reversed: 0,
  uprightRate: 0,
  reversedRate: 0,
  byPosition: [1, 2, 3, 4, 5].map((position) => ({ position, total: 0, upright: 0, reversed: 0 })),
  recentEntryCount: 0,
};

const groups: TarotRecordGroupSummary[] = [
  {
    groupId: "GRP-20261128-1000",
    groupTitle: "題組測試",
    observationDate: "2026-11-28",
    observationTime: "10:00",
    observationDateTime: "2026-11-28T10:00:00",
    recordCount: 5,
    importSource: "manual_text",
    recordType: "questioned",
    createdAt: "2026-11-28T10:01:00.000Z",
  },
  {
    groupId: "OBS-20261129-0339",
    groupTitle: "",
    observationDate: "2026-11-29",
    observationTime: "03:39",
    observationDateTime: "2026-11-29T03:39:00",
    recordCount: 5,
    importSource: "draw_result",
    recordType: "open_observation",
    observationCode: "OBS-20261129-0339",
    createdAt: "2026-11-29T03:40:00.000Z",
  },
];

const records: ParsedTarotRecord[] = [
  {
    id: "GRP-20261128-1000-01",
    groupId: "GRP-20261128-1000",
    observationDate: "2026-11-28",
    observationTime: "10:00",
    observationDateTime: "2026-11-28T10:00:00",
    groupTitle: "題組測試",
    questionOrder: 1,
    questionText: "測試問題",
    importSource: "manual_text",
    cardName: "愚者",
    normalizedCardName: "愚者",
    arcanaType: "major",
    suit: "major",
    rank: "愚者",
    orientation: "upright",
    orientationLabel: "正位",
    createdAt: "2026-11-28T10:01:00.000Z",
  },
];

describe("tarotRecordBackup", () => {
  it("builds a complete JSON backup payload with summary, groups, records, and rngAudit", () => {
    const payload = createTarotBackupPayload({
      groups,
      records,
      localRngAudit: emptyRng,
      exportedAt: new Date("2026-11-29T14:00:00.000Z"),
    });

    expect(payload.schemaVersion).toBe(1);
    expect(payload.app).toBe("tarot2026");
    expect(payload.summary).toEqual({
      groupCount: 2,
      recordCount: 1,
      questionedGroupCount: 1,
      openObservationGroupCount: 1,
      timeAnalysisCount: 0,
      dateFrom: "2026-11-28",
      dateTo: "2026-11-28",
    });
    expect(payload.timeAnalyses).toEqual([]);
    expect(payload.groups[0].groupId).toBe("OBS-20261129-0339");

    const parsed = JSON.parse(serializeTarotBackupJson(payload));
    expect(parsed.records).toHaveLength(1);
    expect(parsed.rngAudit.local.rngVersion).toBe(RNG_AUDIT_VERSION);
  });

  it("formats a stable date-based JSON backup filename", () => {
    expect(tarotBackupFilename(new Date(2026, 10, 29))).toBe("tarot-backup-20261129.json");
    expect(tarotSelectedErasJsonFilename(new Date(2026, 11, 5))).toBe("tarot-research-20261205.json");
  });

  it("includes imported archive counts, eraBreakdown, and failedArchiveSetIds in full backup summary", () => {
    const importedRecord: ParsedTarotRecord = {
      ...records[0],
      id: "ARC-20260212-0119-01",
      groupId: "ARC-20260212-0119",
      observationDate: "2026-02-12",
      observationTime: "01:19",
      observationDateTime: "2026-02-12T01:19:00",
      archiveSetId: "arc-p1-planb",
    };
    const payload = createTarotBackupPayload({
      groups,
      records,
      localRngAudit: emptyRng,
      archiveSettings: {
        schemaVersion: 1,
        cutoffEnabled: true,
        legacyCutoffDate: "2026-11-30",
        activeEraStartDate: "2026-12-01",
        activeEraLabel: "第三期 Plan B",
        legacyEraLabel: "第二期舊公式",
        archivedSets: [
          {
            id: "arc-p1-planb",
            label: "第一期 Plan B",
            groupCount: 1,
            recordCount: 1,
            dateFrom: "2026-02-12",
            dateTo: "2026-02-12",
            hasInterpretations: false,
            chunkCount: 1,
            importedAt: "2026-12-01T00:00:00.000Z",
          },
        ],
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
      importedArchiveRecords: {
        "arc-p1-planb": [importedRecord],
      },
      failedArchiveSetIds: ["arc-failed"],
      exportedAt: new Date("2026-12-05T12:00:00.000Z"),
    });

    expect(payload.exportScope).toBe("full_backup");
    expect(payload.summary.importedArchiveSetCount).toBe(1);
    expect(payload.summary.importedArchiveGroupCount).toBe(1);
    expect(payload.summary.importedArchiveRecordCount).toBe(1);
    expect(payload.summary.totalGroupCount).toBe(3);
    expect(payload.summary.totalRecordCount).toBe(2);
    expect(payload.summary.allDataDateFrom).toBe("2026-02-12");
    expect(payload.summary.allDataDateTo).toBe("2026-11-28");
    expect(payload.summary.failedArchiveSetIds).toEqual(["arc-failed"]);
    expect(payload.summary.eraBreakdown?.map((item) => item.eraId)).toEqual([
      "active",
      "legacy_firestore",
      "archiveSet:arc-p1-planb",
    ]);
  });

  it("builds a clean selected-eras research JSON with synthesized groups and matched timeAnalyses", () => {
    const p3Record: ParsedTarotRecord = {
      ...records[0],
      id: "GRP-20261205-1253-01",
      groupId: "GRP-20261205-1253",
      observationDate: "2026-12-05",
      observationTime: "12:53",
      observationDateTime: "2026-12-05T12:53:00",
    };
    const p1ArchiveRecord: ParsedTarotRecord = {
      ...records[0],
      id: "ARC-20260212-0119-01",
      groupId: "ARC-20260212-0119",
      observationDate: "2026-02-12",
      observationTime: "01:19",
      observationDateTime: "2026-02-12T01:19:00",
      archiveSetId: "arc-p1-planb",
    };

    const synthesized = buildGroupSummariesFromRecords([p1ArchiveRecord, p3Record]);
    expect(synthesized.map((g) => g.groupId)).toEqual(["GRP-20261205-1253", "ARC-20260212-0119"]);

    const payload = createSelectedErasResearchJsonPayload({
      records: [p1ArchiveRecord, p3Record],
      selectedEraIds: ["active", "archiveSet:arc-p1-planb"],
      selectionLabel: "第三期 Plan B ＋ 第一期 Plan B",
      eraLabels: ["第三期 Plan B", "第一期 Plan B"],
      localRngAudit: emptyRng,
      timeAnalyses: [
        {
          groupId: "GRP-20261205-1253",
          ruleVersion: "T-v1.0",
          spreadType: "five_condition",
          title: "匹配到的時間分析",
          observationDate: "2026-12-05",
          observationTime: "12:53",
          observationDateTime: "2026-12-05T12:53:00",
          windows: [],
          reserveCards: [],
          overallSummary: "",
          analysisSource: "system",
          rawInput: "",
          linkedToTarotRecords: true,
          createdAt: "2026-12-05T12:53:00.000Z",
          updatedAt: "2026-12-05T12:53:00.000Z",
        },
        {
          groupId: "GRP-UNSELECTED",
          ruleVersion: "T-v1.0",
          spreadType: "five_condition",
          title: "未選中的時間分析",
          observationDate: "2026-11-12",
          observationTime: "17:04",
          observationDateTime: "2026-11-12T17:04:00",
          windows: [],
          reserveCards: [],
          overallSummary: "",
          analysisSource: "system",
          rawInput: "",
          linkedToTarotRecords: true,
          createdAt: "2026-11-12T17:04:00.000Z",
          updatedAt: "2026-11-12T17:04:00.000Z",
        },
      ],
      exportedAt: new Date("2026-12-05T12:55:00.000Z"),
    });

    expect(payload.exportScope).toBe("selected_eras");
    expect(payload.selection?.selectedEraIds).toEqual(["active", "archiveSet:arc-p1-planb"]);
    expect(payload.summary.groupCount).toBe(2);
    expect(payload.summary.recordCount).toBe(2);
    expect(payload.summary.timeAnalysisCount).toBe(1);
    expect(payload.summary.dateFrom).toBe("2026-02-12");
    expect(payload.summary.dateTo).toBe("2026-12-05");
    expect(payload.timeAnalyses.map((item) => item.groupId)).toEqual(["GRP-20261205-1253"]);
  });

  it("preserves 12-dimension research directions in synthesized group summaries", () => {
    const recWithDir: ParsedTarotRecord = {
      ...records[0],
      id: "GRP-20261208-1343-01",
      groupId: "GRP-20261208-1343",
      primaryResearchDirection: "D02",
      secondaryResearchDirections: ["D09", "D05", "D02"],
      researchDirectionCodingSource: "POST_HOC",
    };

    const synthesized = buildGroupSummariesFromRecords([recWithDir]);
    expect(synthesized[0]).toMatchObject({
      groupId: "GRP-20261208-1343",
      primaryResearchDirection: "D02",
      secondaryResearchDirections: ["D05", "D09"],
      researchDirectionCodingSource: "POST_HOC",
    });
  });

  it("supports 3-tier research JSON export (chatgpt / gemini / dual_shared)", () => {
    const recA: ParsedTarotRecord = { ...records[0], id: "GRP-A-01", groupId: "GRP-A" };
    const recB: ParsedTarotRecord = { ...records[0], id: "GRP-B-01", groupId: "GRP-B" };
    const baseAc = {
      schemaVersion: 1 as const,
      archiveSetId: null,
      functionalRole: "STATE" as const,
      secondaryResearchDirections: [],
      coverageCode: "AC-F" as const,
      answeredContent: "ok",
      unansweredContent: "",
      limitationReasonCodes: [],
      rationale: "ok",
      verificationContent: "",
      handlingRecommendation: "",
      reviewStatus: "INITIAL" as const,
      originalRegistrationQualification: "PRE_REGISTERED" as const,
      assessmentStage: "STANDARD_NEW_OBSERVATION" as const,
      ruleVersion: "AC-0.1-draft",
      revisionNumber: 1,
      isInitialAssessment: true,
      supersedesAssessmentId: null,
      contentFingerprint: "fp",
      assessedAt: "2026-12-14T00:00:00.000Z",
      createdAt: "2026-12-14T00:00:00.000Z",
    };
    const acList = [
      { ...baseAc, assessmentId: "ac-1", observationId: "GRP-A", recordId: "GRP-A-01", groupId: "GRP-A", questionOrder: 1, evaluator: "chatgpt" as const },
      { ...baseAc, assessmentId: "ac-2", observationId: "GRP-A", recordId: "GRP-A-01", groupId: "GRP-A", questionOrder: 1, evaluator: "gemini" as const },
      { ...baseAc, assessmentId: "ac-3", observationId: "GRP-B", recordId: "GRP-B-01", groupId: "GRP-B", questionOrder: 1, evaluator: "chatgpt" as const },
    ];

    const chatgptOnly = createSelectedErasResearchJsonPayload({
      records: [recA, recB],
      selectedEraIds: ["active"],
      selectionLabel: "本期",
      eraLabels: ["本期"],
      localRngAudit: emptyRng,
      answerCoverageAssessments: acList,
      acExportTier: "chatgpt",
    });
    expect(chatgptOnly.summary.groupCount).toBe(2);
    expect(chatgptOnly.answerCoverageAssessments?.map((a) => a.assessmentId)).toEqual(["ac-1", "ac-3"]);

    const geminiOnly = createSelectedErasResearchJsonPayload({
      records: [recA, recB],
      selectedEraIds: ["active"],
      selectionLabel: "本期",
      eraLabels: ["本期"],
      localRngAudit: emptyRng,
      answerCoverageAssessments: acList,
      acExportTier: "gemini",
    });
    expect(geminiOnly.summary.groupCount).toBe(2);
    expect(geminiOnly.answerCoverageAssessments?.map((a) => a.assessmentId)).toEqual(["ac-2"]);

    const dualShared = createSelectedErasResearchJsonPayload({
      records: [recA, recB],
      selectedEraIds: ["active"],
      selectionLabel: "本期",
      eraLabels: ["本期"],
      localRngAudit: emptyRng,
      answerCoverageAssessments: acList,
      acExportTier: "dual_shared",
    });
    expect(dualShared.summary.groupCount).toBe(1);
    expect(dualShared.groups.map((g) => g.groupId)).toEqual(["GRP-A"]);
    expect(dualShared.answerCoverageAssessments?.map((a) => a.assessmentId)).toEqual(["ac-1", "ac-2"]);
  });
});
