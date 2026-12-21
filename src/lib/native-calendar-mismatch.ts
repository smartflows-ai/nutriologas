// src/lib/native-calendar-mismatch.ts
// Ticket #245: the Google event of a visit made in the app (bot, panel, web) is a copy of that visit's hour. If someone
// moves, shortens or deletes it in Google, the visit and its event no longer agree. This is the one criterion of
// "still the same": the exact start and the exact end. The busy-time lookup (calendar-mirror-rule.ts) and the agenda
// warning both read it, so they can never contradict each other. Pure: no database, no calendar call.
// Imported visits keep their own rule (calendar-import-rule.ts): this rule never touches them.

/** The hour a visit holds: a UTC instant and its length. */
export interface VisitHour {
  readonly appointmentDate: Date;
  readonly durationMinutes: number;
}

const MINUTE_MS = 60_000;

/** A timed value of a Google event as an instant, or null for a date with no time (all day) or an unreadable value. */
function timedInstant(point: { dateTime?: unknown } | null | undefined): number | null {
  if (typeof point?.dateTime !== "string") return null;
  const instant = new Date(point.dateTime).getTime();
  return Number.isNaN(instant) ? null : instant;
}

/**
 * The event still is the visit: not cancelled, with a time (never an all-day date) and the visit's exact start and
 * end. Instants are compared, so the zone and offset the event is written with do not matter. The caller reads only
 * the primary calendar, the only one the app writes. A missing event never matches.
 */
export function eventMatchesVisit(visit: VisitHour, event: any): boolean {
  if (!event || event.status === "cancelled") return false;
  const start = timedInstant(event.start);
  const end = timedInstant(event.end);
  if (start === null || end === null) return false;
  const visitStart = visit.appointmentDate.getTime();
  return start === visitStart && end === visitStart + visit.durationMinutes * MINUTE_MS;
}
