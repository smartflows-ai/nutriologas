// src/components/crm/dashboard/shared.ts
// What the three dashboard sections share: series colors, grids and how a number or a bucket is written.
import { deltaPercent, type Count } from "@/lib/dashboard/metrics";
import type { Period } from "@/lib/dashboard/period";
import type { Translations } from "@/i18n/types";
import type { BarItem } from "./BarList";

export const BRAND = "var(--chart-brand)";
export const BRAND_MID = "color-mix(in srgb, var(--chart-brand) 65%, var(--chart-surface))";
export const BRAND_SOFT = "color-mix(in srgb, var(--chart-brand) 35%, var(--chart-surface))";

export const GRID = "grid grid-cols-1 lg:grid-cols-2 gap-4";
export const TILES = "grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 mb-4";
/** Five tiles in one row from desktop: the store row. */
export const TILES_FIVE = "grid grid-cols-2 lg:grid-cols-5 gap-4 mb-4";

export interface Words {
  t: Translations;
  d: Translations["crm"]["dashboard"];
  locale: string;
}

// A bucket is named by its first day; months by month and year. The key is a calendar date: read it as UTC.
export function bucketLabel(key: string, period: Period, locale: string): string {
  const options: Intl.DateTimeFormatOptions =
    period.granularity === "month" ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" };
  return new Date(`${key}T12:00:00Z`).toLocaleDateString(locale, { ...options, timeZone: "UTC" });
}

export const percent = (value: number | null, fallback: string): string =>
  value === null ? fallback : `${Math.round(value * 100)}%`;

export const change = (current: number, previous: number | null | undefined): number | null =>
  previous === null || previous === undefined ? null : deltaPercent(current, previous);

// A change in a rate, in points: 61% against 55% is +6 pts. Null when either period has no rate.
export const pointsChange = (current: number | null, previous: number | null | undefined): number | null =>
  current === null || previous === null || previous === undefined ? null : Math.round((current - previous) * 100);

export const items = (counts: readonly Count[], label: (key: string) => string): BarItem[] =>
  counts.map((c) => ({ label: label(c.key), value: c.count }));
