export const BACKUP_REMINDER_STORAGE_KEY = "tarot2026:backup-reminder-state:v1";
export const BACKUP_REMINDER_DAYS_THRESHOLD = 14;
export const BACKUP_REMINDER_NEW_GROUPS_THRESHOLD = 15;
export const BACKUP_REMINDER_SNOOZE_DAYS = 7;

export type BackupReminderState = {
  lastBackupAt: string;
  lastBackupGroupCount: number;
  snoozedUntil?: string;
};

export type BackupReminderEvaluation = {
  shouldRemind: boolean;
  reason: "never" | "stale_days" | "new_groups" | "ok";
  daysSinceLastBackup: number | null;
  newGroupsSinceLastBackup: number;
  lastBackupAt: string;
  message: string;
};

function getStorage(): Pick<Storage, "getItem" | "setItem"> | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadBackupReminderState(storage = getStorage()): BackupReminderState {
  if (!storage) return { lastBackupAt: "", lastBackupGroupCount: 0 };
  try {
    const parsed = JSON.parse(storage.getItem(BACKUP_REMINDER_STORAGE_KEY) ?? "null") as Partial<BackupReminderState> | null;
    if (!parsed || typeof parsed !== "object") return { lastBackupAt: "", lastBackupGroupCount: 0 };
    return {
      lastBackupAt: typeof parsed.lastBackupAt === "string" ? parsed.lastBackupAt : "",
      lastBackupGroupCount: Math.max(0, Math.floor(Number(parsed.lastBackupGroupCount) || 0)),
      snoozedUntil: typeof parsed.snoozedUntil === "string" ? parsed.snoozedUntil : undefined,
    };
  } catch {
    return { lastBackupAt: "", lastBackupGroupCount: 0 };
  }
}

export function recordCompletedBackup(
  totalGroupCount: number,
  now = new Date(),
  storage = getStorage(),
): BackupReminderState {
  const next: BackupReminderState = {
    lastBackupAt: now.toISOString(),
    lastBackupGroupCount: Math.max(0, Math.floor(totalGroupCount)),
  };
  try {
    storage?.setItem(BACKUP_REMINDER_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage unavailability.
  }
  return next;
}

export function snoozeBackupReminder(
  days = BACKUP_REMINDER_SNOOZE_DAYS,
  now = new Date(),
  storage = getStorage(),
): BackupReminderState {
  const current = loadBackupReminderState(storage);
  const until = new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
  const next: BackupReminderState = {
    ...current,
    snoozedUntil: until,
  };
  try {
    storage?.setItem(BACKUP_REMINDER_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage unavailability.
  }
  return next;
}

export function evaluateBackupReminder(
  currentGroupCount: number,
  state: BackupReminderState = loadBackupReminderState(),
  now = new Date(),
): BackupReminderEvaluation {
  if (state.snoozedUntil && state.snoozedUntil > now.toISOString()) {
    return {
      shouldRemind: false,
      reason: "ok",
      daysSinceLastBackup: null,
      newGroupsSinceLastBackup: 0,
      lastBackupAt: state.lastBackupAt,
      message: "",
    };
  }

  if (!state.lastBackupAt) {
    if (currentGroupCount >= 10) {
      return {
        shouldRemind: true,
        reason: "never",
        daysSinceLastBackup: null,
        newGroupsSinceLastBackup: currentGroupCount,
        lastBackupAt: "",
        message: `目前已累積 ${currentGroupCount} 組抽牌紀錄，尚未在此裝置下載過 JSON 完整備份，建議定期留存一份本機備份。`,
      };
    }
    return {
      shouldRemind: false,
      reason: "ok",
      daysSinceLastBackup: null,
      newGroupsSinceLastBackup: currentGroupCount,
      lastBackupAt: "",
      message: "",
    };
  }

  const lastMs = Date.parse(state.lastBackupAt);
  const daysSince = Number.isNaN(lastMs)
    ? null
    : Math.max(0, Math.floor((now.getTime() - lastMs) / (24 * 60 * 60 * 1000)));
  const newGroups = Math.max(0, currentGroupCount - state.lastBackupGroupCount);

  if (daysSince !== null && daysSince >= BACKUP_REMINDER_DAYS_THRESHOLD) {
    return {
      shouldRemind: true,
      reason: "stale_days",
      daysSinceLastBackup: daysSince,
      newGroupsSinceLastBackup: newGroups,
      lastBackupAt: state.lastBackupAt,
      message: `距離上次下載完整 JSON 備份已過 ${daysSince} 天${newGroups > 0 ? `（期間新增 ${newGroups} 組）` : ""}，建議順手備份一份。`,
    };
  }

  if (newGroups >= BACKUP_REMINDER_NEW_GROUPS_THRESHOLD) {
    return {
      shouldRemind: true,
      reason: "new_groups",
      daysSinceLastBackup: daysSince,
      newGroupsSinceLastBackup: newGroups,
      lastBackupAt: state.lastBackupAt,
      message: `自上次備份以來已新增 ${newGroups} 組抽牌紀錄，建議下載最新的 JSON 完整備份。`,
    };
  }

  return {
    shouldRemind: false,
    reason: "ok",
    daysSinceLastBackup: daysSince,
    newGroupsSinceLastBackup: newGroups,
    lastBackupAt: state.lastBackupAt,
    message: "",
  };
}
