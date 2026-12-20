// src/lib/agenda-range.ts
// Ticket #225: the agenda reads a range of business days, so a week that crosses a month or a month view of six
// weeks comes back whole (before, only one calendar month and 100 rows per page). Client-safe and pure: the bounds
// go through src/lib/clinic-time.ts, the only module that converts a wall clock to an instant.
import { addClinicDays, clinicDateTime } from "@/lib/clinic-time";

/** The longest range one read accepts: a month view shows six weeks. */
export const MAX_RANGE_DAYS = 42;
/** A range read returns every row up to this cap (the answer says `truncated` past it). */
export const MAX_RANGE_ITEMS = 2000;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/** Business days, both included, as YYYY-MM-DD. */
export interface AgendaRange {
  readonly from: string;
  readonly to: string;
}

function isRealDay(day: string): boolean {
  if (!DAY_RE.test(day)) return false;
  const parsed = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** A valid range from query text, or null (missing, malformed, unreal, reversed or longer than MAX_RANGE_DAYS). */
export function parseAgendaRange(from: string | null | undefined, to: string | null | undefined): AgendaRange | null {
  if (!from || !to || !isRealDay(from) || !isRealDay(to) || from > to) return null;
  if (daysBetween(from, to) + 1 > MAX_RANGE_DAYS) return null;
  return { from, to };
}

/** The whole calendar month YYYY-MM as a range. */
export function monthRange(month: string): AgendaRange {
  const [year, monthIndex] = month.split("-").map(Number);
  const next = monthIndex === 12 ? `${year + 1}-01-01` : `${year}-${String(monthIndex + 1).padStart(2, "0")}-01`;
  return { from: `${month}-01`, to: addClinicDays(next, -1) };
}

/** From midnight of the first business day to the last millisecond of the last one, in the business zone. */
export function rangeBounds(range: AgendaRange, zone: string): { start: Date; end: Date } {
  const start = new Date(clinicDateTime(range.from, "00:00", zone));
  const nextMidnight = new Date(clinicDateTime(addClinicDays(range.to, 1), "00:00", zone));
  return { start, end: new Date(nextMidnight.getTime() - 1) };
}
