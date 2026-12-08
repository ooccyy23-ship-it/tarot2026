import type {
  RealityAdditionalScenario,
  RealityScenarioAssessment,
  SelfReflectionCriterion,
  SelfReflectionDraftInput,
  SelfReflectionOriginalAcSnapshot,
  SelfReflectionSummary,
  SelfReflectionSupplement,
  SelfReflectionWindowSnapshot,
  SupplementExploratoryFinding,
  SupplementRecordType,
} from "../types/selfReflection";

const SUPPORTED_RECORD_TYPES = new Set<SupplementRecordType>([
  "SELF_REFLECTION_SUPPLEMENT",
  "REALITY_VERIFICATION_SUPPLEMENT",
  "REALITY_VERIFICATION_SUPPLEMENT_ADDENDUM",
  "SELF_REFLECTION_SUPPLEMENT_ADDENDUM",
]);

function isAddendumType(type: SupplementRecordType): boolean {
  return type === "REALITY_VERIFICATION_SUPPLEMENT_ADDENDUM"
    || type === "SELF_REFLECTION_SUPPLEMENT_ADDENDUM";
}

const STORAGE_KEY = "tarot2026:self-reflection-supplements:v1";
export const SELF_REFLECTION_CHANGED_EVENT = "tarot:self-reflection-changed";

function canUseLocalStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function readRawList(): SelfReflectionSupplement[] {
  if (!canUseLocalStorage()) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SelfReflectionSupplement[]) : [];
  } catch {
    return [];
  }
}

function writeRawList(items: SelfReflectionSupplement[]): void {
  if (!canUseLocalStorage()) return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  window.dispatchEvent(new CustomEvent(SELF_REFLECTION_CHANGED_EVENT));
}

function buildFingerprint(draft: SelfReflectionDraftInput): string {
  const canonical = JSON.stringify({
    type: draft.recordType,
    obs: draft.relatedObservationId.trim(),
    dt: draft.assessmentDate.trim(),
    stage: draft.assessmentStage.trim(),
    src: draft.dataSource.trim(),
    dir: draft.researchDirection ?? null,
    pdir: draft.primaryResearchDirection ?? null,
    sdir: draft.secondaryResearchDirections ?? [],
    win: draft.window ?? null,
    crit: draft.criteria.map((c) => [c.questionOrder, c.content.trim(), c.result.trim(), c.evidenceType ?? ""]),
    addOrder: draft.criterionOrder ?? null,
    addContent: (draft.criterionContent ?? "").trim(),
    addOrig: (draft.originalResult ?? "").trim(),
    addSupp: (draft.supplementedResult ?? "").trim(),
    addDetails: (draft.additionalDetails ?? "").trim(),
    updSum: draft.updatedSummary ?? null,
    exp: draft.exploratoryFinding ?? null,
    altExp: draft.alternativeExplanations ?? [],
    scen: draft.scenarioAssessment ?? [],
    addScen: draft.additionalScenario ?? null,
    interp: draft.provisionalInterpretation.trim(),
    conc: (draft.realityConclusion ?? "").trim(),
    rec: draft.handlingRecommendation.trim(),
  });
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < canonical.length; i += 1) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `srf_${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

function generateSupplementId(): string {
  const random = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `srf_${Date.now()}_${random}`;
}

export function listSelfReflectionSupplements(): SelfReflectionSupplement[] {
  return readRawList().sort((a, b) =>
    b.assessmentDate.localeCompare(a.assessmentDate) || b.createdAt.localeCompare(a.createdAt));
}

export function listSelfReflectionsForObservation(
  groupId: string,
  observationCode?: string | null,
): SelfReflectionSupplement[] {
  const targets = new Set([groupId.trim(), (observationCode ?? "").trim()].filter(Boolean));
  return listSelfReflectionSupplements().filter((item) => targets.has(item.relatedObservationId.trim()));
}

export type SelfReflectionImportPreview = {
  valid: boolean;
  errors: string[];
  drafts: SelfReflectionDraftInput[];
  newCount: number;
  duplicateCount: number;
};

export function previewSelfReflectionJsonImport(
  rawText: string,
  allowedObservationIds: ReadonlyArray<string> = [],
  existing: ReadonlyArray<SelfReflectionSupplement> = listSelfReflectionSupplements(),
): SelfReflectionImportPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { valid: false, errors: ["JSON 語法解析失敗，請確認貼上內容為完整合法的 JSON。"], drafts: [], newCount: 0, duplicateCount: 0 };
  }

  const rawList = Array.isArray(parsed) ? parsed : [parsed];
  if (rawList.length === 0) {
    return { valid: false, errors: ["匯入內容為空。"], drafts: [], newCount: 0, duplicateCount: 0 };
  }

  const errors: string[] = [];
  const drafts: SelfReflectionDraftInput[] = [];
  const allowedSet = new Set(allowedObservationIds.map((id) => id.trim()).filter(Boolean));
  const existingFps = new Set(existing.map((item) => item.contentFingerprint));
  let newCount = 0;
  let duplicateCount = 0;

  rawList.forEach((entry, idx) => {
    const prefix = rawList.length > 1 ? `第 ${idx + 1} 筆：` : "";
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      errors.push(`${prefix}不是有效的 JSON 物件。`);
      return;
    }
    const obj = entry as Record<string, unknown>;
    const rawType = typeof obj.recordType === "string" ? obj.recordType.trim() : "";
    if (!SUPPORTED_RECORD_TYPES.has(rawType as SupplementRecordType)) {
      errors.push(`${prefix}recordType 不受支援（目前為 "${rawType || "空"}"），請使用 SELF_REFLECTION_SUPPLEMENT / REALITY_VERIFICATION_SUPPLEMENT 或其 _ADDENDUM 類型。`);
    }
    const recordType: SupplementRecordType = SUPPORTED_RECORD_TYPES.has(rawType as SupplementRecordType)
      ? (rawType as SupplementRecordType)
      : "SELF_REFLECTION_SUPPLEMENT";
    const isAddendum = isAddendumType(recordType);

    const relatedObservationId = typeof obj.relatedObservationId === "string" ? obj.relatedObservationId.trim() : "";
    if (!relatedObservationId) {
      errors.push(`${prefix}缺少 relatedObservationId（對應觀測編號）。`);
    } else if (allowedSet.size > 0 && !allowedSet.has(relatedObservationId)) {
      errors.push(`${prefix}relatedObservationId（${relatedObservationId}）與目前檢視的觀測編號（${[...allowedSet].join(" / ")}）不符，已阻擋匯入。`);
    }

    const assessmentDate = typeof obj.assessmentDate === "string" ? obj.assessmentDate.trim() : "";
    if (!assessmentDate) {
      errors.push(`${prefix}缺少 assessmentDate（檢核日期）。`);
    }

    const rawCriteria = Array.isArray(obj.criteria) ? obj.criteria : [];
    const criteria: SelfReflectionCriterion[] = [];
    rawCriteria.forEach((item, cIdx) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return;
      const c = item as Record<string, unknown>;
      const content = typeof c.content === "string" ? c.content.trim() : "";
      const result = typeof c.result === "string" ? c.result.trim() : "";
      const evidenceType = typeof c.evidenceType === "string" && c.evidenceType.trim() ? c.evidenceType.trim() : undefined;
      const questionOrder = Number.isInteger(c.questionOrder) ? Number(c.questionOrder) : cIdx + 1;
      if (content) criteria.push({ questionOrder, content, result, ...(evidenceType ? { evidenceType } : {}) });
    });
    const criterionOrder = Number.isInteger(obj.criterionOrder) ? Number(obj.criterionOrder) : null;
    const criterionContent = typeof obj.criterionContent === "string" ? obj.criterionContent.trim() : "";
    const originalResult = typeof obj.originalResult === "string" ? obj.originalResult.trim() : "";
    const supplementedResult = typeof obj.supplementedResult === "string" ? obj.supplementedResult.trim() : "";
    const additionalDetails = typeof obj.additionalDetails === "string" && obj.additionalDetails.trim()
      ? obj.additionalDetails.trim()
      : null;
    const preserveOriginalRecord = obj.preserveOriginalRecord !== false;

    if (isAddendum) {
      if (criteria.length === 0 && (!criterionContent || !supplementedResult)) {
        errors.push(`${prefix}追加補遺紀錄須提供 criterionContent 與 supplementedResult（或 criteria）。`);
      }
    } else if (criteria.length === 0) {
      errors.push(`${prefix}criteria 至少須包含 1 項檢核項目。`);
    }

    let updatedSummary: Record<string, number> | null = null;
    if (obj.updatedSummary && typeof obj.updatedSummary === "object" && !Array.isArray(obj.updatedSummary)) {
      const entries: Array<[string, number]> = [];
      for (const [k, v] of Object.entries(obj.updatedSummary as Record<string, unknown>)) {
        if (typeof v === "number" && Number.isFinite(v)) entries.push([k, v]);
      }
      if (entries.length > 0) updatedSummary = Object.fromEntries(entries);
    }

    let exploratoryFinding: SupplementExploratoryFinding | null = null;
    if (obj.exploratoryFinding && typeof obj.exploratoryFinding === "object" && !Array.isArray(obj.exploratoryFinding)) {
      const e = obj.exploratoryFinding as Record<string, unknown>;
      exploratoryFinding = {
        name: typeof e.name === "string" ? e.name.trim() : "",
        status: typeof e.status === "string" ? e.status.trim() : "EXPLORATORY",
        registrationSource: typeof e.registrationSource === "string" ? e.registrationSource.trim() : "POST_HOC",
        description: typeof e.description === "string" ? e.description.trim() : "",
        causalityEstablished: Boolean(e.causalityEstablished),
        isFixedNConstruct: Boolean(e.isFixedNConstruct),
      };
    }

    const alternativeExplanations = Array.isArray(obj.alternativeExplanations)
      ? obj.alternativeExplanations.filter((v): v is string => typeof v === "string" && Boolean(v.trim())).map((v) => v.trim())
      : [];

    const unverifiedDimensions = {
      ...(typeof obj.currentPsychologicalState === "string" ? { currentPsychologicalState: obj.currentPsychologicalState.trim() } : {}),
      ...(typeof obj.currentRepairIntention === "string" ? { currentRepairIntention: obj.currentRepairIntention.trim() } : {}),
      ...(typeof obj.behavioralTransformation === "string" ? { behavioralTransformation: obj.behavioralTransformation.trim() } : {}),
    };

    let windowSnap: SelfReflectionWindowSnapshot | null = null;
    if (obj.window && typeof obj.window === "object" && !Array.isArray(obj.window)) {
      const w = obj.window as Record<string, unknown>;
      windowSnap = {
        number: Number(w.number ?? 1),
        startDate: typeof w.startDate === "string" ? w.startDate : "",
        endDate: typeof w.endDate === "string" ? w.endDate : "",
        status: typeof w.status === "string" ? w.status : "",
        modified: Boolean(w.modified),
      };
    }

    let summarySnap: SelfReflectionSummary | null = null;
    if (obj.summary && typeof obj.summary === "object" && !Array.isArray(obj.summary)) {
      const s = obj.summary as Record<string, unknown>;
      summarySnap = {
        total: Number(s.total ?? criteria.length),
        ...(typeof s.achieved === "number" ? { achieved: s.achieved } : {}),
        ...(typeof s.partiallyAchieved === "number" ? { partiallyAchieved: s.partiallyAchieved } : {}),
        ...(typeof s.notAchieved === "number" ? { notAchieved: s.notAchieved } : {}),
        ...(typeof s.uncertain === "number" ? { uncertain: s.uncertain } : {}),
        ...(typeof s.reportedPresent === "number" ? { reportedPresent: s.reportedPresent } : {}),
        ...(typeof s.reportedAbsent === "number" ? { reportedAbsent: s.reportedAbsent } : {}),
        ...(typeof s.unknown === "number" ? { unknown: s.unknown } : {}),
      };
    }

    const scenarioAssessment: RealityScenarioAssessment[] = Array.isArray(obj.scenarioAssessment)
      ? obj.scenarioAssessment
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item)))
          .map((item) => ({
            scenarioId: typeof item.scenarioId === "string" ? item.scenarioId.trim() : "",
            scenarioName: typeof item.scenarioName === "string" ? item.scenarioName.trim() : "",
            realityStatus: typeof item.realityStatus === "string" ? item.realityStatus.trim() : "",
            symbolicDiscrimination: typeof item.symbolicDiscrimination === "string" ? item.symbolicDiscrimination.trim() : "",
          }))
          .filter((item) => Boolean(item.scenarioId || item.scenarioName))
      : [];

    let additionalScenario: RealityAdditionalScenario | null = null;
    if (obj.additionalScenario && typeof obj.additionalScenario === "object" && !Array.isArray(obj.additionalScenario)) {
      const a = obj.additionalScenario as Record<string, unknown>;
      additionalScenario = {
        scenarioId: typeof a.scenarioId === "string" ? a.scenarioId.trim() : "",
        registrationSource: typeof a.registrationSource === "string" ? a.registrationSource.trim() : "",
        scenarioName: typeof a.scenarioName === "string" ? a.scenarioName.trim() : "",
        status: typeof a.status === "string" ? a.status.trim() : "",
        causalityEstablished: Boolean(a.causalityEstablished),
      };
    }

    let originalAcSnap: SelfReflectionOriginalAcSnapshot | null = null;
    if (obj.originalAC && typeof obj.originalAC === "object" && !Array.isArray(obj.originalAC)) {
      const a = obj.originalAC as Record<string, unknown>;
      originalAcSnap = {
        "AC-F": Number(a["AC-F"] ?? 0),
        "AC-P": Number(a["AC-P"] ?? 0),
        "AC-N": Number(a["AC-N"] ?? 0),
        "AC-U": Number(a["AC-U"] ?? 0),
        "AC-X": Number(a["AC-X"] ?? 0),
        fullCoverageRate: typeof a.fullCoverageRate === "number" ? a.fullCoverageRate : null,
        modified: Boolean(a.modified),
      };
    }

    const primaryResearchDirection = typeof obj.primaryResearchDirection === "string" && obj.primaryResearchDirection.trim()
      ? obj.primaryResearchDirection.trim()
      : null;
    const secondaryResearchDirections = Array.isArray(obj.secondaryResearchDirections)
      ? obj.secondaryResearchDirections.filter((v): v is string => typeof v === "string" && Boolean(v.trim())).map((v) => v.trim())
      : [];
    const singleResearchDirection = typeof obj.researchDirection === "string" && obj.researchDirection.trim()
      ? obj.researchDirection.trim()
      : primaryResearchDirection;

    const draft: SelfReflectionDraftInput = {
      relatedObservationId,
      recordType,
      assessmentDate,
      assessmentStage: typeof obj.assessmentStage === "string" && obj.assessmentStage.trim() ? obj.assessmentStage.trim() : "POST_HOC",
      dataSource: typeof obj.dataSource === "string" && obj.dataSource.trim() ? obj.dataSource.trim() : "USER_SELF_REPORT",
      independentlyVerified: Boolean(obj.independentlyVerified),
      researchDirection: singleResearchDirection,
      primaryResearchDirection,
      secondaryResearchDirections,
      window: windowSnap,
      criteria,
      summary: summarySnap,
      ...(isAddendum ? {
        criterionOrder,
        criterionContent,
        originalResult,
        supplementedResult,
        additionalDetails,
        preserveOriginalRecord,
      } : {}),
      ...(updatedSummary ? { updatedSummary } : {}),
      ...(exploratoryFinding ? { exploratoryFinding } : {}),
      ...(alternativeExplanations.length > 0 ? { alternativeExplanations } : {}),
      ...(Object.keys(unverifiedDimensions).length > 0 ? { unverifiedDimensions } : {}),
      ...(scenarioAssessment.length > 0 ? { scenarioAssessment } : {}),
      ...(additionalScenario ? { additionalScenario } : {}),
      originalAC: originalAcSnap,
      relatedObservations: Array.isArray(obj.relatedObservations)
        ? obj.relatedObservations.filter((v): v is string => typeof v === "string" && Boolean(v.trim())).map((v) => v.trim())
        : [],
      provisionalInterpretation: typeof obj.provisionalInterpretation === "string" ? obj.provisionalInterpretation.trim() : "",
      realityConclusion: typeof obj.realityConclusion === "string" ? obj.realityConclusion.trim() : "",
      limitations: Array.isArray(obj.limitations)
        ? obj.limitations.filter((v): v is string => typeof v === "string" && Boolean(v.trim())).map((v) => v.trim())
        : [],
      handlingRecommendation: typeof obj.handlingRecommendation === "string" ? obj.handlingRecommendation.trim() : "",
    };

    const fp = buildFingerprint(draft);
    if (existingFps.has(fp)) {
      duplicateCount += 1;
    } else {
      existingFps.add(fp);
      newCount += 1;
      drafts.push(draft);
    }
  });

  return {
    valid: errors.length === 0,
    errors,
    drafts,
    newCount,
    duplicateCount,
  };
}

export function commitSelfReflectionJsonImport(preview: SelfReflectionImportPreview): {
  added: number;
  duplicateSkipped: number;
} {
  if (!preview.valid || preview.drafts.length === 0) {
    return { added: 0, duplicateSkipped: preview.duplicateCount };
  }
  const existing = readRawList();
  const existingFps = new Set(existing.map((item) => item.contentFingerprint));
  const now = new Date().toISOString();
  let added = 0;
  let duplicateSkipped = preview.duplicateCount;

  const next = [...existing];
  const createdItems: SelfReflectionSupplement[] = [];
  for (const draft of preview.drafts) {
    const fp = buildFingerprint(draft);
    if (existingFps.has(fp)) {
      duplicateSkipped += 1;
      continue;
    }
    existingFps.add(fp);
    const created: SelfReflectionSupplement = {
      ...draft,
      supplementId: generateSupplementId(),
      schemaVersion: 1,
      contentFingerprint: fp,
      createdAt: now,
    };
    next.push(created);
    createdItems.push(created);
    added += 1;
  }

  if (added > 0) {
    writeRawList(next);
    void import("./selfReflectionCloudSync")
      .then((module) => Promise.all(createdItems.map((item) => module.pushSelfReflectionSupplementToCloud(item))))
      .catch(() => undefined);
  }
  return { added, duplicateSkipped };
}

/** 供 Firestore 雙向雲端同步合併結果回寫本機快取 */
export function replaceLocalSelfReflectionsFromCloudMerge(merged: SelfReflectionSupplement[]): void {
  writeRawList(merged);
}

export function deleteSelfReflectionSupplement(supplementId: string): void {
  const existing = readRawList();
  const next = existing.filter((item) => item.supplementId !== supplementId);
  if (next.length !== existing.length) writeRawList(next);
}

export function resetLocalSelfReflectionsForTests(): void {
  if (canUseLocalStorage()) {
    window.localStorage.removeItem(STORAGE_KEY);
  }
}
