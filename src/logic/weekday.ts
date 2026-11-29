import type { WeekdayKey } from "../types/tarot";

export const weekdayOptions: Array<{ key: WeekdayKey; label: string }> = [
  { key: "monday", label: "星期一" },
  { key: "tuesday", label: "星期二" },
  { key: "wednesday", label: "星期三" },
  { key: "thursday", label: "星期四" },
  { key: "friday", label: "星期五" },
  { key: "saturday", label: "星期六" },
  { key: "sunday", label: "星期日" },
];

const dayIndexToWeekday: WeekdayKey[] = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

export function getSystemWeekday(date = new Date()): WeekdayKey {
  return dayIndexToWeekday[date.getDay()];
}

export function formatLocalDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseLocalDateKey(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const candidate = new Date(year, month - 1, day);
  if (
    candidate.getFullYear() !== year
    || candidate.getMonth() !== month - 1
    || candidate.getDate() !== day
  ) {
    return null;
  }
  return candidate;
}

export function getWeekdayFromDateKey(dateKey: string): WeekdayKey | null {
  const parsed = parseLocalDateKey(dateKey);
  return parsed ? getSystemWeekday(parsed) : null;
}

export function getWeekdayLabel(weekday: WeekdayKey): string {
  return weekdayOptions.find((option) => option.key === weekday)?.label ?? weekday;
}
