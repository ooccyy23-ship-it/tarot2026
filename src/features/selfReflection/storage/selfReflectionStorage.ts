import type {
  SelfReflectionCriterion,
  SelfReflectionDraftInput,
  SelfReflectionOriginalAcSnapshot,
  SelfReflectionSummary,
  SelfReflectionSupplement,
  SelfReflectionWindowSnapshot,
} from "../types/selfReflection";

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
    obs: draft.relatedObservationId.trim(),
    dt: draft.assessmentDate.trim(),
    stage: draft.assessmentStage.trim(),
    src: draft.dataSource.trim(),
    dir: draft.researchDirection ?? null,
    win: draft.window ?? null,
    crit: draft.criteria.map((c) => [c.questionOrder, c.content.trim(), c.result.trim()]),
    interp: draft.provisionalInterpretation.trim(),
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
    const recordType = typeof obj.recordType === "string" ? obj.recordType.trim() : "";
    if (recordType !== "SELF_REFLECTION_SUPPLEMENT") {
      errors.push(`${prefix}recordType 必須為 "SELF_REFLECTION_SUPPLEMENT"（目前為 "${recordType || "空"}"）。`);
    }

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
      const questionOrder = Number.isInteger(c.questionOrder) ? Number(c.questionOrder) : cIdx + 1;
      if (content) criteria.push({ questionOrder, content, result });
    });
    if (criteria.length === 0) {
      errors.push(`${prefix}criteria 至少須包含 1 項檢核項目。`);
    }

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
        achieved: Number(s.achieved ?? 0),
        partiallyAchieved: Number(s.partiallyAchieved ?? 0),
        notAchieved: Number(s.notAchieved ?? 0),
        uncertain: Number(s.uncertain ?? 0),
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

    const draft: SelfReflectionDraftInput = {
      relatedObservationId,
      recordType: "SELF_REFLECTION_SUPPLEMENT",
      assessmentDate,
      assessmentStage: typeof obj.assessmentStage === "string" && obj.assessmentStage.trim() ? obj.assessmentStage.trim() : "POST_HOC",
      dataSource: typeof obj.dataSource === "string" && obj.dataSource.trim() ? obj.dataSource.trim() : "USER_SELF_REPORT",
      independentlyVerified: Boolean(obj.independentlyVerified),
      researchDirection: typeof obj.researchDirection === "string" && obj.researchDirection.trim() ? obj.researchDirection.trim() : null,
      window: windowSnap,
      criteria,
      summary: summarySnap,
      originalAC: originalAcSnap,
      relatedObservations: Array.isArray(obj.relatedObservations)
        ? obj.relatedObservations.filter((v): v is string => typeof v === "string" && Boolean(v.trim())).map((v) => v.trim())
        : [],
      provisionalInterpretation: typeof obj.provisionalInterpretation === "string" ? obj.provisionalInterpretation.trim() : "",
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
  for (const draft of preview.drafts) {
    const fp = buildFingerprint(draft);
    if (existingFps.has(fp)) {
      duplicateSkipped += 1;
      continue;
    }
    existingFps.add(fp);
    next.push({
      ...draft,
      supplementId: generateSupplementId(),
      schemaVersion: 1,
      contentFingerprint: fp,
      createdAt: now,
    });
    added += 1;
  }

  if (added > 0) writeRawList(next);
  return { added, duplicateSkipped };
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
