// src/lib/calendar-import-move.ts
// Moving an imported visit also moves its Google event (plan importadas-mover-google, part 1 v14; owner, 2026-12-19).
// One path for the panel and the bot. Only the time is written (start and end), on the primary calendar (the import
// reads only "primary"), with sendUpdates=none: the event's guests belong to the business. Color, marks, title,
// description and guests are left as they are. The event is read first: it is written only when it is where the app
// left it (the time before the move) or nobody touched it in Google since the import; otherwise someone changed it
// there and it is never written over. Pure rule plus injected I/O (real deps in calendar-import-move-sync.ts), so the
// tests need no network and no database. Also used by the browser (calendarNoticeOf): no server imports here.
import { isImported } from "@/lib/calendar-import-rule";

const MINUTE_MS = 60_000;

/** A visit's time. */
export interface VisitTimes {
  readonly appointmentDate: Date;
  readonly durationMinutes: number;
}

/** The imported visit as stored before the move. `createdAt` is when it was imported. */
export interface ImportMoveVisit extends VisitTimes {
  readonly id: string;
  readonly externalProvider: string | null;
  readonly externalEventId: string | null;
  readonly bookingChannel: string | null;
  readonly createdAt?: Date;
}

/**
 * skip: same time and duration. gone: no event any more, or cancelled in Google. already_there: the event is at the new
 * time. move: write the new time. changed_there: someone changed the event in Google, never written over.
 */
export type ImportMoveDecision = "skip" | "gone" | "already_there" | "move" | "changed_there";

function instantOf(value: unknown): number | null {
  if (typeof value !== "string" || !value) return null;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : at;
}

function sameTimes(a: VisitTimes, b: VisitTimes): boolean {
  return a.appointmentDate.getTime() === b.appointmentDate.getTime() && a.durationMinutes === b.durationMinutes;
}

/** The event starts and ends exactly at these times. */
export function eventIsAt(event: any, times: VisitTimes): boolean {
  const start = instantOf(event?.start?.dateTime ?? event?.start?.date);
  const end = instantOf(event?.end?.dateTime ?? event?.end?.date);
  const at = times.appointmentDate.getTime();
  return start === at && end === at + times.durationMinutes * MINUTE_MS;
}

/** Google's last change is not after the import. No usable `updated` or import date is not a safe signal. */
function untouchedSinceImport(visit: ImportMoveVisit, event: any): boolean {
  const updated = instantOf(event?.updated);
  return updated !== null && visit.createdAt !== undefined && updated <= visit.createdAt.getTime();
}

/**
 * What to do with the event when an imported visit moves (plan v14, V4, with arch's review): write when the event is
 * at the time before the move (a second move of the same visit) OR untouched in Google since the import (a visit left
 * out of step before this change). Neither: changed in Google, not written.
 */
export function importMoveDecision(before: ImportMoveVisit, after: VisitTimes, event: any | null): ImportMoveDecision {
  if (sameTimes(before, after)) return "skip";
  if (!event || event.status === "cancelled") return "gone";
  if (eventIsAt(event, after)) return "already_there";
  if (eventIsAt(event, before) || untouchedSinceImport(before, event)) return "move";
  return "changed_there";
}

export interface ImportMoveDeps {
  googleToken(tenantId: string): Promise<string | null>;
  /** The raw Google event on the primary calendar, or null when it is gone (404, 410). Other failures throw. */
  readEvent(token: string, eventId: string): Promise<any | null>;
  /**
   * Writes only start and end, on the primary calendar. `sendUpdates` is "none" unless said otherwise: an imported
   * event's guests belong to the business. A visit made in the app says "all" (#245, D5). Throws on failure.
   */
  patchTimes(token: string, eventId: string, range: { start: Date; end: Date }, sendUpdates?: "all" | "none"): Promise<void>;
  clearLink(tenantId: string, visitId: string): Promise<void>;
  log(message: string): void;
}

/** synced false: the event was not moved. note: it was changed in Google. linkCleared: the event is gone. */
export interface ImportMoveResult {
  readonly synced: boolean;
  readonly note?: "calendar_changed";
  readonly linkCleared?: true;
}

const errorName = (err: unknown) => (err instanceof Error ? err.message : "error");

/** Moves the event of an imported visit to its new time. Best effort: a failure is logged and keeps the link. */
export async function moveImportedEventCore(
  deps: ImportMoveDeps,
  tenantId: string,
  before: ImportMoveVisit,
  after: VisitTimes,
): Promise<ImportMoveResult> {
  if (!isImported(before) || sameTimes(before, after) || !before.externalEventId) return { synced: true };
  if (before.externalProvider !== "GOOGLE") {
    // There is no Outlook import today: nothing to move.
    deps.log(`[calendar-import-move] Visit ${before.id}: not a Google event; left as it is`);
    return { synced: true };
  }
  const eventId = before.externalEventId;
  try {
    const token = await deps.googleToken(tenantId);
    if (!token) {
      deps.log(`[calendar-import-move] Visit ${before.id}: no Google token; the event was not moved`);
      return { synced: false };
    }
    const event = await deps.readEvent(token, eventId);
    const decision = importMoveDecision(before, after, event);
    if (decision === "gone") {
      // Like reopen (owner, Q29): no new event; the card says "Sin evento en tu calendario".
      await deps.clearLink(tenantId, before.id);
      return { synced: true, linkCleared: true };
    }
    if (decision === "changed_there") {
      deps.log(`[calendar-import-move] Visit ${before.id}: the event was changed in the calendar; not written over`);
      return { synced: false, note: "calendar_changed" };
    }
    if (decision === "move") {
      const start = after.appointmentDate;
      await deps.patchTimes(token, eventId, { start, end: new Date(start.getTime() + after.durationMinutes * MINUTE_MS) });
    }
    return { synced: true };
  } catch (err) {
    deps.log(`[calendar-import-move] Visit ${before.id}: could not move the event: ${errorName(err)}`);
    return { synced: false };
  }
}

/** allDay: the event has a date, not a time; it is never given one (arch: not proven that Google accepts it). */
export type RestoreResult = ImportMoveResult | { readonly synced: false; readonly allDay: true };

/**
 * "Regresar tu calendario a la hora de la cita" (#225, owner 2026-12-20): the person chose the visit's time over a
 * change made in Google. The one exception to "never written over": the event is written even when it was changed
 * there, because someone asked for it with the button. Same write as a move (start and end only, sendUpdates=none);
 * nothing is written when the event is already at the visit's time. Gone or cancelled in Google: the link is cleared.
 */
export async function restoreImportedEventCore(deps: ImportMoveDeps, tenantId: string, visit: ImportMoveVisit): Promise<RestoreResult> {
  if (!isImported(visit) || !visit.externalEventId || visit.externalProvider !== "GOOGLE") return { synced: false };
  const eventId = visit.externalEventId;
  try {
    const token = await deps.googleToken(tenantId);
    if (!token) {
      deps.log(`[calendar-import-move] Visit ${visit.id}: no Google token; the event was not put back`);
      return { synced: false };
    }
    const event = await deps.readEvent(token, eventId);
    if (!event || event.status === "cancelled") {
      await deps.clearLink(tenantId, visit.id);
      return { synced: true, linkCleared: true };
    }
    if (!event.start?.dateTime) return { synced: false, allDay: true };
    if (eventIsAt(event, visit)) return { synced: true };
    const start = visit.appointmentDate;
    await deps.patchTimes(token, eventId, { start, end: new Date(start.getTime() + visit.durationMinutes * MINUTE_MS) });
    return { synced: true };
  } catch (err) {
    deps.log(`[calendar-import-move] Visit ${visit.id}: could not put the event back: ${errorName(err)}`);
    return { synced: false };
  }
}

/** What the panel tells the person after a save: the "changed there" notice wins over the generic one. */
export function calendarNoticeOf(synced: boolean, note: "calendar_changed" | undefined): "none" | "not_updated" | "changed_there" {
  if (note === "calendar_changed") return "changed_there";
  return synced ? "none" : "not_updated";
}
