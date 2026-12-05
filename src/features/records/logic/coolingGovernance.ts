import type { ParsedTarotRecord } from "../types/tarotRecord";

export const COOLING_GOVERNANCE_THRESHOLDS = {
  /** 儲存本筆後，當日累計組數達此值以上開始提醒 */
  dailyGroupCountMin: 5,
  /** 與同日任一既有組的時間差小於此分鐘數開始提醒 */
  shortIntervalMinutesMax: 15,
  /** 同日既有組中至少有幾題正規化題目完全一致時視為重複題組 */
  duplicateQuestionMinMatch: 3,
} as const;

export type CoolingGovernanceSignalCode =
  | "daily_high_density"
  | "short_interval"
  | "same_day_duplicate_theme";

export type CoolingGovernanceSignal = {
  code: CoolingGovernanceSignalCode;
  label: string;
  message: string;
  relatedGroupIds: string[];
};

export type CoolingGovernanceReport = {
  hasSignals: boolean;
  observationDate: string;
  sameDayExistingGroupCount: number;
  projectedDailyCount: number;
  closestIntervalMinutes: number | null;
  signals: CoolingGovernanceSignal[];
};

const GENERIC_GROUP_TITLES = new Set([
  "一般五抽",
  "一般單抽",
  "無題觀測",
  "未命名題組",
  "自由觀測",
]);

type SameDayExistingGroup = {
  groupId: string;
  groupTitle: string;
  normalizedTitle: string;
  observationTime: string;
  timeMinutes: number | null;
  normalizedQuestions: string[];
};

export function normalizeGovernanceText(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\s\u3000【】[\]()（）「」『』：:，,。.？?！!、\-—_｜|/／]+/g, "");
}

export function parseTimeToMinutes(timeText: string): number | null {
  const match = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(timeText);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  return hour * 60 + minute;
}

function groupSameDayRecords(records: ParsedTarotRecord[], observationDate: string): SameDayExistingGroup[] {
  const byGroupId = new Map<string, ParsedTarotRecord[]>();
  for (const record of records) {
    if (record.observationDate !== observationDate) continue;
    const list = byGroupId.get(record.groupId);
    if (list) list.push(record);
    else byGroupId.set(record.groupId, [record]);
  }

  const groups: SameDayExistingGroup[] = [];
  for (const [groupId, items] of byGroupId.entries()) {
    const first = items[0];
    const normalizedQuestions = items
      .map((item) => normalizeGovernanceText(item.questionText ?? ""))
      .filter((value) => value.length > 0);
    groups.push({
      groupId,
      groupTitle: first.groupTitle,
      normalizedTitle: normalizeGovernanceText(first.groupTitle),
      observationTime: first.observationTime,
      timeMinutes: parseTimeToMinutes(first.observationTime),
      normalizedQuestions,
    });
  }

  groups.sort((a, b) => (a.timeMinutes ?? -1) - (b.timeMinutes ?? -1));
  return groups;
}

function countSharedQuestions(draftQuestions: string[], existingQuestions: string[]): number {
  if (draftQuestions.length === 0 || existingQuestions.length === 0) return 0;
  const existingSet = new Set(existingQuestions);
  const matched = new Set<string>();
  for (const question of draftQuestions) {
    if (existingSet.has(question)) matched.add(question);
  }
  return matched.size;
}

export type CoolingGovernanceDraftInput = {
  groupTitle: string;
  observationDate: string;
  observationTime: string;
  records: ReadonlyArray<{ questionText: string }>;
};

export function evaluateCoolingGovernance(
  draft: CoolingGovernanceDraftInput,
  existingRecords: ParsedTarotRecord[],
): CoolingGovernanceReport {
  const observationDate = draft.observationDate?.trim() ?? "";
  if (!observationDate) {
    return {
      hasSignals: false,
      observationDate: "",
      sameDayExistingGroupCount: 0,
      projectedDailyCount: 1,
      closestIntervalMinutes: null,
      signals: [],
    };
  }

  const sameDayGroups = groupSameDayRecords(existingRecords, observationDate);
  const sameDayExistingGroupCount = sameDayGroups.length;
  const projectedDailyCount = sameDayExistingGroupCount + 1;
  const signals: CoolingGovernanceSignal[] = [];

  // 1. 單日高密度提醒：累計達 5 組以上（含本筆）
  if (projectedDailyCount >= COOLING_GOVERNANCE_THRESHOLDS.dailyGroupCountMin) {
    signals.push({
      code: "daily_high_density",
      label: `單日累計 ${projectedDailyCount} 組`,
      message: `該日已記錄 ${sameDayExistingGroupCount} 組，儲存本筆後當日將達 ${projectedDailyCount} 組（單日達 ${COOLING_GOVERNANCE_THRESHOLDS.dailyGroupCountMin} 組以上易形成高密度事件簇）。`,
      relatedGroupIds: sameDayGroups.slice(-3).map((group) => group.groupId),
    });
  }

  // 2. 短間隔連抽提醒：與同日任一既有組間隔 < 15 分鐘
  const draftMinutes = parseTimeToMinutes(draft.observationTime ?? "");
  let closestIntervalMinutes: number | null = null;
  let closestGroup: SameDayExistingGroup | null = null;
  if (draftMinutes !== null) {
    for (const group of sameDayGroups) {
      if (group.timeMinutes === null) continue;
      const diff = Math.abs(draftMinutes - group.timeMinutes);
      if (closestIntervalMinutes === null || diff < closestIntervalMinutes) {
        closestIntervalMinutes = diff;
        closestGroup = group;
      }
    }
  }
  if (
    closestGroup !== null
    && closestIntervalMinutes !== null
    && closestIntervalMinutes < COOLING_GOVERNANCE_THRESHOLDS.shortIntervalMinutesMax
  ) {
    const timeDetail = closestIntervalMinutes === 0
      ? `與同日既有紀錄「${closestGroup.groupTitle}」（${closestGroup.observationTime}）觀測時間相同（間隔 0 分鐘，小於 ${COOLING_GOVERNANCE_THRESHOLDS.shortIntervalMinutesMax} 分鐘冷卻門檻）。`
      : `距離同日既有紀錄「${closestGroup.groupTitle}」（${closestGroup.observationTime}）僅間隔 ${closestIntervalMinutes} 分鐘（小於 ${COOLING_GOVERNANCE_THRESHOLDS.shortIntervalMinutesMax} 分鐘冷卻門檻）。`;
    signals.push({
      code: "short_interval",
      label: `間隔 ${closestIntervalMinutes} 分鐘`,
      message: timeDetail,
      relatedGroupIds: [closestGroup.groupId],
    });
  }

  // 3. 同日相同主題或重複題目提醒
  const draftNormalizedTitle = normalizeGovernanceText(draft.groupTitle ?? "");
  const isGenericTitle = !draftNormalizedTitle || GENERIC_GROUP_TITLES.has(draft.groupTitle.trim());
  const draftNormalizedQuestions = (draft.records ?? [])
    .map((record) => normalizeGovernanceText(record.questionText ?? ""))
    .filter((value) => value.length > 0);

  const titleMatchedGroups = !isGenericTitle
    ? sameDayGroups.filter((group) => group.normalizedTitle === draftNormalizedTitle)
    : [];

  if (titleMatchedGroups.length > 0) {
    const times = titleMatchedGroups.map((group) => group.observationTime).join("、");
    signals.push({
      code: "same_day_duplicate_theme",
      label: "同日相同主題",
      message: `同日已有相同主題「${titleMatchedGroups[0].groupTitle}」（${times}），短時間重複同題易造成語義重疊。`,
      relatedGroupIds: titleMatchedGroups.map((group) => group.groupId),
    });
  } else if (draftNormalizedQuestions.length >= COOLING_GOVERNANCE_THRESHOLDS.duplicateQuestionMinMatch) {
    let bestOverlap = 0;
    let bestGroup: SameDayExistingGroup | null = null;
    for (const group of sameDayGroups) {
      const overlap = countSharedQuestions(draftNormalizedQuestions, group.normalizedQuestions);
      if (overlap >= COOLING_GOVERNANCE_THRESHOLDS.duplicateQuestionMinMatch && overlap > bestOverlap) {
        bestOverlap = overlap;
        bestGroup = group;
      }
    }
    if (bestGroup) {
      signals.push({
        code: "same_day_duplicate_theme",
        label: `同日 ${bestOverlap} 題重複`,
        message: `與同日紀錄「${bestGroup.groupTitle}」（${bestGroup.observationTime}）有 ${bestOverlap} 題題目文字相同，重複提問易造成語義重疊。`,
        relatedGroupIds: [bestGroup.groupId],
      });
    }
  }

  return {
    hasSignals: signals.length > 0,
    observationDate,
    sameDayExistingGroupCount,
    projectedDailyCount,
    closestIntervalMinutes,
    signals,
  };
}
