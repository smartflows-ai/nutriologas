// src/lib/dashboard/period.ts
// The dashboard's date range, on the business calendar: its days, the instants that bound them, the period before it
// and the buckets the charts draw. Pure: "now" and the zone come in.
import { addClinicDays, clinicDateKeyOf, clinicDateTime } from "@/lib/clinic-time";

export const RANGES = ["7d", "30d", "thisMonth", "allTime"] as const;
export type RangeKey = (typeof RANGES)[number];
export type Granularity = "day" | "week" | "month";

export interface DateWindow {
  /** First and last business day, both included (YYYY-MM-DD). */
  readonly fromKey: string;
  readonly toKey: string;
  /** The same window as instants: from `start`, before `end`. */
  readonly start: Date;
  readonly end: Date;
}

export interface Period extends DateWindow {
  readonly range: RangeKey;
  readonly granularity: Granularity;
  /** null for "all time": there is nothing before it. */
  readonly previous: DateWindow | null;
  /** The first day of each bucket, in order. */
  readonly bucketKeys: readonly string[];
}

const DAILY_MAX_DAYS = 31;
const WEEKLY_MAX_DAYS = 182;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function parseRange(value: unknown): RangeKey {
  return RANGES.find((range) => range === value) ?? "7d";
}

export function daysBetween(fromKey: string, toKey: string): number {
  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / MS_PER_DAY);
}

/** Every day of a window, in order. */
export function dayKeys(window: { fromKey: string; toKey: string }): string[] {
  return Array.from({ length: daysBetween(window.fromKey, window.toKey) + 1 }, (_, i) => addClinicDays(window.fromKey, i));
}

function windowOf(fromKey: string, toKey: string, zone: string): DateWindow {
  return {
    fromKey,
    toKey,
    start: new Date(clinicDateTime(fromKey, "00:00", zone)),
    end: new Date(clinicDateTime(addClinicDays(toKey, 1), "00:00", zone)),
  };
}

function mondayOf(dateKey: string): string {
  const weekday = new Date(`${dateKey}T00:00:00Z`).getUTCDay();
  return addClinicDays(dateKey, -((weekday + 6) % 7));
}

function bucketStart(dateKey: string, granularity: Granularity): string {
  if (granularity === "week") return mondayOf(dateKey);
  if (granularity === "month") return `${dateKey.slice(0, 7)}-01`;
  return dateKey;
}

// The same days of the month before, clamped to that month's length.
function previousMonth(toKey: string, zone: string): DateWindow {
  const lastOfPrevious = addClinicDays(`${toKey.slice(0, 7)}-01`, -1);
  const fromKey = `${lastOfPrevious.slice(0, 7)}-01`;
  const sameDay = `${lastOfPrevious.slice(0, 7)}-${toKey.slice(8)}`;
  return windowOf(fromKey, sameDay < lastOfPrevious ? sameDay : lastOfPrevious, zone);
}

/** `firstKey` is the day of the business's oldest record; only "all time" reads it. */
export function buildPeriod(range: RangeKey, zone: string, now: Date, firstKey: string | null): Period {
  const toKey = clinicDateKeyOf(now, zone);
  const lastWeek = addClinicDays(toKey, -6);
  let fromKey = lastWeek;
  if (range === "30d") fromKey = addClinicDays(toKey, -29);
  if (range === "thisMonth") fromKey = `${toKey.slice(0, 7)}-01`;
  if (range === "allTime") fromKey = firstKey !== null && firstKey < lastWeek ? firstKey : lastWeek;

  const current = windowOf(fromKey, toKey, zone);
  let previous: DateWindow | null = null;
  if (range === "thisMonth") previous = previousMonth(toKey, zone);
  else if (range !== "allTime") {
    const length = daysBetween(fromKey, toKey) + 1;
    previous = windowOf(addClinicDays(fromKey, -length), addClinicDays(fromKey, -1), zone);
  }

  const days = daysBetween(fromKey, toKey) + 1;
  const granularity: Granularity = days <= DAILY_MAX_DAYS ? "day" : days <= WEEKLY_MAX_DAYS ? "week" : "month";
  const bucketKeys = Array.from(new Set(dayKeys(current).map((day) => bucketStart(day, granularity))));
  return { ...current, range, granularity, previous, bucketKeys };
}

/** The bucket a business day falls in, or null outside the period. */
export function bucketOf(dateKey: string, period: Period): string | null {
  if (dateKey < period.fromKey || dateKey > period.toKey) return null;
  return bucketStart(dateKey, period.granularity);
}
