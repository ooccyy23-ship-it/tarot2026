import type { AnswerCoverageAssessment } from "../../answerCoverage/types/answerCoverage";
import type { ParsedTarotRecord, ResearchDirectionSupplementRecord } from "../types/tarotRecord";

/** 既有 18 欄原牌 CSV（零變動，確保既有分析腳本 100% 向後相容） */
const csvColumns: (keyof ParsedTarotRecord)[] = [
  "id",
  "groupId",
  "recordType",
  "observationCode",
  "observationDate",
  "observationTime",
  "observationDateTime",
  "groupTitle",
  "questionOrder",
  "questionText",
  "cardName",
  "arcanaType",
  "suit",
  "rank",
  "orientation",
  "orientationLabel",
  "importSource",
  "createdAt",
];

function csvCell(value: unknown): string {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

/** 共用 18 欄列值產生器：確保 18 欄原版與 22 欄研究擴充版欄位與資料 100% 對齊（修正 P4-R10） */
function buildBaseTarotRecordCsvCells(record: ParsedTarotRecord): string[] {
  return csvColumns.map((column) => {
    if (column === "recordType") return csvCell(record.recordType ?? "questioned");
    return csvCell(record[column]);
  });
}

export function createTarotRecordsCsv(records: ParsedTarotRecord[]): string {
  const header = csvColumns.join(",");
  const rows = records.map((record) => buildBaseTarotRecordCsvCells(record).join(","));
  return `\uFEFF${[header, ...rows].join("\r\n")}`;
}

/** P4-R10：選用 22 欄研究擴充 CSV（重用 18 欄生成器後追加 4 欄；原始值永遠優先於追加值） */
const researchExtendedExtraColumns = [
  "originalResearchDirection",
  "supplementedResearchDirection",
  "effectiveResearchDirection",
  "drawProvenanceSummary",
] as const;

export function createTarotRecordsResearchCsv(
  records: ParsedTarotRecord[],
  activeSupplementByGroupScopeKey: ReadonlyMap<string, ResearchDirectionSupplementRecord>,
): string {
  const header = [...csvColumns, ...researchExtendedExtraColumns].join(",");
  const rows = records.map((record) => {
    const hasLegalOriginalDirection = Boolean(
      record.primaryResearchDirection
      && /^D(0[1-9]|1[0-2])$/.test(record.primaryResearchDirection)
      && (record.researchDirectionCodingSource === "PRE_REGISTERED" || record.researchDirectionCodingSource === "POST_HOC"),
    );
    const origDir = record.primaryResearchDirection
      ? `${record.primaryResearchDirection}${record.secondaryResearchDirections?.length ? "+" + record.secondaryResearchDirections.join("/") : ""}|${record.researchDirectionCodingSource ?? "UNSPECIFIED"}`
      : "";
    const supp = activeSupplementByGroupScopeKey.get(`${record.archiveSetId ?? "main"}::${record.groupId}`);
    const suppDir = supp?.primaryResearchDirection
      ? `${supp.primaryResearchDirection}${supp.secondaryResearchDirections.length ? "+" + supp.secondaryResearchDirections.join("/") : ""}|${supp.codingSource ?? "UNSPECIFIED"}`
      : "";
    // P4-R05 & P4-R10：僅完整合法原值優先於追加值；無題觀測維持空值
    const effectiveDir = record.recordType === "open_observation"
      ? ""
      : (hasLegalOriginalDirection ? origDir : (origDir ? "" : suppDir));
    const prov = record.drawProvenance;
    const provenanceSummary = prov
      ? `${prov.provenanceType}|${prov.operationMode}|${prov.formulaMode ?? "null"}|${prov.algorithmVersion ?? "null"}`
      : `unverified_source|unknown|null|${record.drawMethod ?? "null"}`;
    return [
      ...buildBaseTarotRecordCsvCells(record),
      csvCell(origDir),
      csvCell(suppDir),
      csvCell(effectiveDir),
      csvCell(provenanceSummary),
    ].join(",");
  });
  return `\uFEFF${[header, ...rows].join("\r\n")}`;
}

/** P4-R10：獨立 AC 歷史版本 CSV（保留全部 33 個持久化欄位含 5 大文本，不壓縮為單一末端） */
const acHistoryCsvColumns: ReadonlyArray<keyof AnswerCoverageAssessment> = [
  "assessmentId",
  "schemaVersion",
  "archiveSetId",
  "observationId",
  "recordId",
  "groupId",
  "questionOrder",
  "evaluator",
  "evaluatorModelLabel",
  "ruleVersion",
  "drawFormulaSnapshot",
  "revisionNumber",
  "isInitialAssessment",
  "reviewStatus",
  "supersedesAssessmentId",
  "revisionNote",
  "crossAiReviewConfirmation",
  "originalRegistrationQualification",
  "assessmentStage",
  "functionalRole",
  "postHocFunctionalRole",
  "primaryResearchDirection",
  "secondaryResearchDirections",
  "researchDirectionCodingSource",
  "coverageCode",
  "limitationReasonCodes",
  "answeredContent",
  "unansweredContent",
  "rationale",
  "verificationContent",
  "handlingRecommendation",
  "contentFingerprint",
  "assessedAt",
  "createdAt",
];

export function createAnswerCoverageHistoryCsv(assessments: ReadonlyArray<AnswerCoverageAssessment>): string {
  const header = acHistoryCsvColumns.join(",");
  const rows = assessments.map((item) =>
    acHistoryCsvColumns
      .map((col) => {
        const val = item[col];
        if (Array.isArray(val)) return csvCell(val.join("|"));
        if (val && typeof val === "object") return csvCell(JSON.stringify(val));
        return csvCell(val);
      })
      .join(","),
  );
  return `\uFEFF${[header, ...rows].join("\r\n")}`;
}

export function tarotRecordsCsvFilename(date = new Date()): string {
  const dateKey = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => index === 0 ? String(part) : String(part).padStart(2, "0"))
    .join("");
  return `tarot-records-${dateKey}.csv`;
}
