// src/lib/import-range.ts
// Ticket #201: the dates the import screen reads (owner, 30-nov; replaces the fixed 100-day window). The person picks
// calendar days in the business zone and the end day is included whole. On entry: today and the next 30 days. A
// search reaches at most one year back and one year ahead of today, and covers at most 6 months. Instants are built
// on the business clock (clinicDateTime). Pure: runs in the browser (to check before asking) and in the server.
import { addClinicDays, clinicDateKeyOf, clinicDateTime } from "@/lib/clinic-time";

/** Days after today the screen shows on entry (today included). */
export const DEFAULT_RANGE_DAYS = 30;
/** Longest search, in calendar months. */
export const MAX_RANGE_MONTHS = 6;
/** How far back and ahead of today a search may reach, in years. */
export const MAX_YEARS_BACK = 1;
export const MAX_YEARS_AHEAD = 1;

export type ImportRangeError =
  | "import_range_invalid"
  | "import_range_reversed"
  | "import_range_too_long"
  | "import_range_too_early"
  | "import_range_too_late";

export type ImportRange =
  | { readonly ok: true; readonly fromDay: string; readonly toDay: string; readonly timeMin: string; readonly timeMax: string }
  | { readonly ok: false; readonly error: ImportRangeError };

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar day written as YYYY-MM-DD. */
function isDayKey(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = DAY_KEY.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Adds calendar months to a YYYY-MM-DD day; a day past the end of the target month becomes its last day. */
export function addCalendarMonths(dayKey: string, months: number): string {
  const [year, month, day] = dayKey.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

/** Today on the business calendar. */
export function todayKey(now: Date, zone: string): string {
  return clinicDateKeyOf(now, zone);
}

/** The earliest and latest day a search may reach, for the date fields' limits. */
export function rangeLimits(now: Date, zone: string): { readonly min: string; readonly max: string } {
  const today = todayKey(now, zone);
  return { min: addCalendarMonths(today, -12 * MAX_YEARS_BACK), max: addCalendarMonths(today, 12 * MAX_YEARS_AHEAD) };
}

export function resolveImportRange(input: {
  readonly from?: string | null;
  readonly to?: string | null;
  readonly now: Date;
  readonly zone: string;
}): ImportRange {
  const today = todayKey(input.now, input.zone);
  const noDates = !input.from && !input.to;
  const fromDay = noDates ? today : input.from;
  const toDay = noDates ? addClinicDays(today, DEFAULT_RANGE_DAYS) : input.to;
  if (!isDayKey(fromDay) || !isDayKey(toDay)) return { ok: false, error: "import_range_invalid" };
  if (fromDay > toDay) return { ok: false, error: "import_range_reversed" };
  const limits = rangeLimits(input.now, input.zone);
  if (fromDay < limits.min) return { ok: false, error: "import_range_too_early" };
  if (toDay > limits.max) return { ok: false, error: "import_range_too_late" };
  if (toDay >= addCalendarMonths(fromDay, MAX_RANGE_MONTHS)) return { ok: false, error: "import_range_too_long" };
  return {
    ok: true,
    fromDay,
    toDay,
    timeMin: clinicDateTime(fromDay, "00:00", input.zone),
    timeMax: clinicDateTime(addClinicDays(toDay, 1), "00:00", input.zone),
  };
}
