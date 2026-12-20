// src/lib/calendar-all-day.ts
// Ticket #225: an all-day event of a connected calendar keeps its own dates, so the agenda calendar paints it in the
// all-day row instead of a block of many hours. The row's appointmentDate and durationMinutes stay as before (the
// list and the counts do not change). Pure: dates are the calendar's own YYYY-MM-DD, end exclusive, as Google gives.
import { addClinicDays } from "@/lib/clinic-time";

/** The days an all-day event covers: `start` included, `endExclusive` excluded. */
export interface AllDaySpan {
  readonly start: string;
  readonly endExclusive: string;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function span(start: string | undefined, end: string | undefined): AllDaySpan | null {
  if (!start || !DAY_RE.test(start)) return null;
  const endExclusive = end && DAY_RE.test(end) && end > start ? end : addClinicDays(start, 1);
  return { start, endExclusive };
}

/** Google marks an all-day event with `start.date` (no time); its `end.date` is already exclusive. */
export function googleAllDaySpan(item: { start?: { date?: string }; end?: { date?: string } }): AllDaySpan | null {
  return item.start?.date ? span(item.start.date, item.end?.date) : null;
}

/** Outlook marks it with `isAllDay`; its start and end are midnights, the end already exclusive. */
export function outlookAllDaySpan(item: {
  isAllDay?: boolean;
  start?: { dateTime?: string };
  end?: { dateTime?: string };
}): AllDaySpan | null {
  if (item.isAllDay !== true) return null;
  return span(item.start?.dateTime?.slice(0, 10), item.end?.dateTime?.slice(0, 10));
}
