// src/lib/native-calendar-mismatch-sync.ts
// Ticket #245, D2: the real calls behind the agenda's warning "the Google event is not this visit any more".
// Read only: it reads events and never writes to a calendar. The rules are pure (native-calendar-mismatch-marks.ts).
import { getAppToken } from "@/lib/connected-apps";
import { getCalendarEvent } from "@/lib/google-calendar";
import { nativeMismatchMarks, type MarkableVisit } from "@/lib/native-calendar-mismatch-marks";
import { eventMatchesVisit } from "@/lib/native-calendar-mismatch";

/** A formatted visit of the agenda (the route sends its date as an ISO string). */
interface AgendaVisit {
  readonly id: string;
  readonly appointmentDate: string;
  readonly durationMinutes: number;
  readonly status: string;
  readonly deletedAt?: string | null;
  readonly bookingChannel?: string | null;
  readonly externalProvider?: string | null;
  readonly externalEventId?: string | null;
}

function visitOf(row: AgendaVisit): MarkableVisit {
  return {
    id: row.id,
    appointmentDate: new Date(row.appointmentDate),
    durationMinutes: row.durationMinutes,
    status: row.status,
    deletedAt: row.deletedAt ? new Date(row.deletedAt) : null,
    bookingChannel: row.bookingChannel ?? null,
    externalProvider: row.externalProvider ?? null,
    externalEventId: row.externalEventId ?? null,
  };
}

/**
 * Adds `calendarMismatch` to each visit of the agenda whose Google event no longer is the visit. Google not read, or
 * any failure: the rows go back as they were, with no warning and no error (the agenda never waits on this).
 */
export async function withNativeMismatches<T extends AgendaVisit>(
  tenantId: string,
  rows: readonly T[],
  facts: ReadonlyMap<string, unknown> | null,
  now: Date = new Date(),
): Promise<T[]> {
  if (!facts) return [...rows];
  try {
    let token: string | null | undefined;
    const readEvent = async (eventId: string) => {
      if (token === undefined) token = await getAppToken(tenantId, "GOOGLE");
      if (!token) throw new Error("no token");
      return getCalendarEvent(token, eventId);
    };
    const marks = await nativeMismatchMarks({ visits: rows.map(visitOf), facts, now, readEvent });
    return rows.map((row) => (marks.has(row.id) ? { ...row, calendarMismatch: marks.get(row.id) } : row));
  } catch (err) {
    console.warn("[native-calendar-mismatch] Could not mark the visits:", err instanceof Error ? err.message : "error");
    return [...rows];
  }
}

/**
 * Whether the Google event of a visit made in the app already starts and ends at `range` (#245, D7), so "Usar la hora de
 * tu calendario" writes nothing to Google. Read only. Any doubt (no link, not Google, no key, a failed read) is false:
 * the edit then writes as it always did.
 */
export async function eventAlreadyAt(
  tenantId: string,
  visit: { readonly externalProvider: string | null; readonly externalEventId: string | null },
  range: { readonly start: Date; readonly end: Date },
): Promise<boolean> {
  if (visit.externalProvider !== "GOOGLE" || !visit.externalEventId) return false;
  try {
    const token = await getAppToken(tenantId, "GOOGLE");
    if (!token) return false;
    const event = await getCalendarEvent(token, visit.externalEventId);
    const minutes = (range.end.getTime() - range.start.getTime()) / 60_000;
    return eventMatchesVisit({ appointmentDate: range.start, durationMinutes: minutes }, event);
  } catch {
    return false;
  }
}
