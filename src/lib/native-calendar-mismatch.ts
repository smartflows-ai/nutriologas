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
const SECOND_MS = 1_000;

/** Google keeps an event's times to the second: a visit saved with milliseconds is compared at the second. */
const secondOf = (instant: number): number => Math.floor(instant / SECOND_MS);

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
  return secondOf(start) === secondOf(visitStart) && secondOf(end) === secondOf(visitStart + visit.durationMinutes * MINUTE_MS);
}

/** What the agenda says about a visit whose event no longer is the visit (D2). Instants are ISO strings. */
export type NativeMismatch =
  | { readonly kind: "time"; readonly eventStart: string; readonly eventEnd: string }
  | { readonly kind: "all_day" }
  | { readonly kind: "absent" };

/**
 * The warning for one visit, from its event on the primary calendar (null: gone, so "absent"). The event cancelled in
 * Google reads as absent too, as does one moved to another calendar of the account (it is not on the primary one any
 * more). An exact match, or an event whose times cannot be read, says nothing: never guess.
 */
export function nativeMismatchOf(visit: VisitHour, event: any): NativeMismatch | null {
  if (!event || event.status === "cancelled") return { kind: "absent" };
  if (eventMatchesVisit(visit, event)) return null;
  const start = timedInstant(event.start);
  const end = timedInstant(event.end);
  if (start !== null && end !== null) {
    return { kind: "time", eventStart: new Date(start).toISOString(), eventEnd: new Date(end).toISOString() };
  }
  return typeof event.start?.date === "string" ? { kind: "all_day" } : null;
}

/** The facts of a visit the agenda needs to decide whether to watch its event. */
export interface WatchableVisit extends VisitHour {
  readonly status: string;
  readonly deletedAt: Date | null;
  readonly bookingChannel: string | null;
  readonly externalProvider: string | null;
  readonly externalEventId: string | null;
}

const WATCHED_STATUSES: ReadonlySet<string> = new Set(["PENDING", "CONFIRMED"]);

/**
 * Only a visit made in the app, linked to a Google event, active, not deleted and still to come is watched. A cancelled,
 * attended, no-show, deleted or started visit, an imported one (its own rule, #225) and an Outlook link are not.
 */
export function isWatchedVisit(visit: WatchableVisit, now: Date): boolean {
  return (
    WATCHED_STATUSES.has(visit.status) &&
    visit.deletedAt === null &&
    visit.bookingChannel !== "IMPORT" &&
    visit.externalProvider === "GOOGLE" &&
    Boolean(visit.externalEventId) &&
    visit.appointmentDate.getTime() > now.getTime()
  );
}

/**
 * The warning a screen shows for a row: only a visit made in the app that is not deleted. The card, the panel and the
 * calendar's block all read it here, so they never disagree (client-safe: no server import).
 */
export function shownNativeMismatch(row: {
  readonly source?: string;
  readonly deletedAt?: string | null;
  readonly calendarMismatch?: NativeMismatch;
}): NativeMismatch | null {
  return row.source === "native" && !row.deletedAt && row.calendarMismatch ? row.calendarMismatch : null;
}

/** The short name of a warning: "absent" has its own; a different time and an all-day event share the other. */
export function nativeMismatchLabel(mismatch: NativeMismatch, words: { readonly label: string; readonly absentLabel: string }): string {
  return mismatch.kind === "absent" ? words.absentLabel : words.label;
}
