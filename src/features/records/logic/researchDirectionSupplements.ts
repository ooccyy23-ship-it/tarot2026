import type {
  ParsedTarotRecord,
  ResearchDirectionSupplementRecord,
  TarotRecordGroupSummary,
  TarotResearchDirectionCode,
  TarotResearchDirectionCodingSource,
} from "../types/tarotRecord";

export type SecondaryComparisonDiagnostic = {
  sameSet: boolean;
  sameOrder: boolean;
  hasDuplicateInLeft: boolean;
  hasDuplicateInRight: boolean;
};

/**
 * P1 / Addendum TASK-04 規則 8–10：
 * 純唯讀次方向比對：以集合比較相等性，另行回報順序差異與重複值警示，絕不改動輸入原陣列。
 */
export function compareSecondaryReadOnly(
  left: ReadonlyArray<string>,
  right: ReadonlyArray<string>,
): SecondaryComparisonDiagnostic {
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  const sameSet = leftSet.size === rightSet.size && [...leftSet].every((code) => rightSet.has(code));
  const sameOrder = left.length === right.length && left.every((code, idx) => code === right[idx]);
  return {
    sameSet,
    sameOrder,
    hasDuplicateInLeft: leftSet.size !== left.length,
    hasDuplicateInRight: rightSet.size !== right.length,
  };
}

export type EffectiveGroupDirectionResult = {
  valueOrigin:
    | "EMPTY_GROUP"
    | "GROUP_RECORD_MISMATCH"
    | "MULTIPLE_ACTIVE_SUPPLEMENTS_CONFLICT"
    | "ORIGINAL_RECORD"
    | "APPROVED_POST_HOC_SUPPLEMENT"
    | "UNCLASSIFIED";
  eligibleForFormalBackfill: boolean;
  effectivePrimary: TarotResearchDirectionCode | null;
  effectiveSecondary: TarotResearchDirectionCode[];
  effectiveSource: TarotResearchDirectionCodingSource | null;
  activeSupplements: ResearchDirectionSupplementRecord[];
  diagnostics: {
    firestoreGroupAvailable: boolean;
    secondaryOrderDiffWarnings: string[];
    secondaryDuplicateWarnings: string[];
    outOfScopeSupplementIds: string[];
    invalidRevokeSupplementIds: string[];
  };
};

/**
 * P4-R05 / Addendum TASK-04（10 項規則完整實作）：
 * - 原始合法值永遠優先於追加層，絕不以追加值覆寫原始值。
 * - 空群組、組內牌卡不一致、實存群組不一致、多筆未撤銷 APPLY 衝突皆明確回報，絕不靜默歸為 UNCLASSIFIED。
 * - 無題觀測（open_observation）維持未分類且不可正式補登。
 */
export function resolveEffectiveGroupDirectionV12(params: {
  targetGroupId: string;
  targetArchiveSetId: string | null;
  firestoreGroupState:
    | { available: true; group: TarotRecordGroupSummary }
    | { available: false; reason: string };
  groupRecords: ReadonlyArray<ParsedTarotRecord>;
  supplements: ReadonlyArray<ResearchDirectionSupplementRecord>;
}): EffectiveGroupDirectionResult {
  const diagnostics = {
    firestoreGroupAvailable: params.firestoreGroupState.available,
    secondaryOrderDiffWarnings: [] as string[],
    secondaryDuplicateWarnings: [] as string[],
    outOfScopeSupplementIds: [] as string[],
    invalidRevokeSupplementIds: [] as string[],
  };

  if (params.groupRecords.length === 0) {
    return {
      valueOrigin: "EMPTY_GROUP",
      eligibleForFormalBackfill: false,
      effectivePrimary: null,
      effectiveSecondary: [],
      effectiveSource: null,
      activeSupplements: [],
      diagnostics,
    };
  }

  const baseRec = params.groupRecords[0];
  const isOpenObs = baseRec.recordType === "open_observation";
  // P4-R05：先判定無題觀測，無題觀測強制維持未分類，絕不套用任何追加值
  if (isOpenObs) {
    const anyHasDirection = params.groupRecords.some(
      (r) => Boolean(r.primaryResearchDirection) || (r.secondaryResearchDirections?.length ?? 0) > 0 || Boolean(r.researchDirectionCodingSource),
    );
    return {
      valueOrigin: anyHasDirection ? "GROUP_RECORD_MISMATCH" : "UNCLASSIFIED",
      eligibleForFormalBackfill: false,
      effectivePrimary: null,
      effectiveSecondary: [],
      effectiveSource: null,
      activeSupplements: [],
      diagnostics,
    };
  }

  const basePrimary = baseRec.primaryResearchDirection ?? null;
  const baseSecondary = [...(baseRec.secondaryResearchDirections ?? [])];
  const baseSource = baseRec.researchDirectionCodingSource ?? null;

  let allUniform = true;
  for (const rec of params.groupRecords) {
    if (rec.groupId !== params.targetGroupId || (rec.archiveSetId ?? null) !== params.targetArchiveSetId) {
      allUniform = false;
      break;
    }
    const sec = rec.secondaryResearchDirections ?? [];
    const cmp = compareSecondaryReadOnly(baseSecondary, sec);
    if (cmp.hasDuplicateInRight) {
      diagnostics.secondaryDuplicateWarnings.push(`紀錄 ${rec.id} 次方向含重複值：${sec.join(",")}`);
    }
    if (cmp.sameSet && !cmp.sameOrder) {
      diagnostics.secondaryOrderDiffWarnings.push(`紀錄 ${rec.id} 次方向集合相同但排列順序不同（保留原序）。`);
    }
    if (
      (rec.primaryResearchDirection ?? null) !== basePrimary
      || !cmp.sameSet
      || (rec.researchDirectionCodingSource ?? null) !== baseSource
    ) {
      allUniform = false;
    }
  }

  if (params.firestoreGroupState.available) {
    const fg = params.firestoreGroupState.group;
    if (fg.groupId !== params.targetGroupId) {
      allUniform = false;
    } else {
      const fgSec = fg.secondaryResearchDirections ?? [];
      const cmp = compareSecondaryReadOnly(baseSecondary, fgSec);
      if (cmp.hasDuplicateInRight) {
        diagnostics.secondaryDuplicateWarnings.push(`實存群組 ${fg.groupId} 次方向含重複值。`);
      }
      if (cmp.sameSet && !cmp.sameOrder) {
        diagnostics.secondaryOrderDiffWarnings.push(`實存群組 ${fg.groupId} 與牌卡次方向順序不同（保留原序）。`);
      }
      if (
        (fg.primaryResearchDirection ?? null) !== basePrimary
        || !cmp.sameSet
        || (fg.researchDirectionCodingSource ?? null) !== baseSource
      ) {
        allUniform = false;
      }
    }
  }

  if (!allUniform) {
    return {
      valueOrigin: "GROUP_RECORD_MISMATCH",
      eligibleForFormalBackfill: false,
      effectivePrimary: null,
      effectiveSecondary: [],
      effectiveSource: null,
      activeSupplements: [],
      diagnostics,
    };
  }

  // P4-R05：僅「完整合法」之原始值（有效 D01–D12 主方向＋合法 codingSource）才視為 ORIGINAL_RECORD；
  // 部分缺漏或非法原值視為 GROUP_RECORD_MISMATCH，不得誤當已分類或覆寫
  const hasAnyOriginalField = Boolean(basePrimary) || baseSecondary.length > 0 || Boolean(baseSource);
  const isCompleteValidOriginal = Boolean(
    basePrimary
    && /^D(0[1-9]|1[0-2])$/.test(basePrimary)
    && (baseSource === "PRE_REGISTERED" || baseSource === "POST_HOC"),
  );
  if (hasAnyOriginalField) {
    if (!isCompleteValidOriginal) {
      return {
        valueOrigin: "GROUP_RECORD_MISMATCH",
        eligibleForFormalBackfill: false,
        effectivePrimary: null,
        effectiveSecondary: [],
        effectiveSource: null,
        activeSupplements: [],
        diagnostics,
      };
    }
    return {
      valueOrigin: "ORIGINAL_RECORD",
      eligibleForFormalBackfill: false,
      effectivePrimary: basePrimary,
      effectiveSecondary: baseSecondary,
      effectiveSource: baseSource,
      activeSupplements: [],
      diagnostics,
    };
  }

  const expectedRecordIdSet = new Set(params.groupRecords.map((r) => r.id));
  const inScopeApplies = new Map<string, ResearchDirectionSupplementRecord>();
  const inScopeRevokes: ResearchDirectionSupplementRecord[] = [];

  for (const sup of params.supplements) {
    const sameGroup = sup.groupId === params.targetGroupId && (sup.archiveSetId ?? null) === params.targetArchiveSetId;
    // P4-R05：禁止重複 recordIds 冒充完整牌位集合
    const supRecordSet = new Set(sup.recordIds);
    const sameRecords = sup.recordIds.length === expectedRecordIdSet.size
      && supRecordSet.size === expectedRecordIdSet.size
      && sup.recordIds.every((id) => expectedRecordIdSet.has(id));
    if (!sameGroup || !sameRecords) {
      diagnostics.outOfScopeSupplementIds.push(sup.supplementId);
      continue;
    }
    if (sup.action === "APPLY") inScopeApplies.set(sup.supplementId, sup);
    else if (sup.action === "REVOKE") inScopeRevokes.push(sup);
  }

  const validRevokedApplyIds = new Set<string>();
  for (const rev of inScopeRevokes) {
    const target = rev.targetSupplementId ? inScopeApplies.get(rev.targetSupplementId) : undefined;
    if (!target) {
      diagnostics.invalidRevokeSupplementIds.push(rev.supplementId);
      continue;
    }
    validRevokedApplyIds.add(target.supplementId);
  }

  const activeApplies = [...inScopeApplies.values()].filter((s) => !validRevokedApplyIds.has(s.supplementId));
  if (activeApplies.length > 1) {
    return {
      valueOrigin: "MULTIPLE_ACTIVE_SUPPLEMENTS_CONFLICT",
      eligibleForFormalBackfill: false,
      effectivePrimary: null,
      effectiveSecondary: [],
      effectiveSource: null,
      activeSupplements: activeApplies,
      diagnostics,
    };
  }

  if (activeApplies.length === 1 && activeApplies[0].primaryResearchDirection) {
    const active = activeApplies[0];
    return {
      valueOrigin: "APPROVED_POST_HOC_SUPPLEMENT",
      eligibleForFormalBackfill: false,
      effectivePrimary: active.primaryResearchDirection,
      effectiveSecondary: [...active.secondaryResearchDirections],
      effectiveSource: active.codingSource,
      activeSupplements: [active],
      diagnostics,
    };
  }

  return {
    valueOrigin: "UNCLASSIFIED",
    eligibleForFormalBackfill: params.firestoreGroupState.available,
    effectivePrimary: null,
    effectiveSecondary: [],
    effectiveSource: null,
    activeSupplements: [],
    diagnostics,
  };
}
