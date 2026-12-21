// src/lib/native-calendar-mismatch-sync.ts
// Ticket #245, D2: the real calls behind the agenda's warning "the Google event is not this visit any more".
// Read only: it reads events and never writes to a calendar. The rules are pure (native-calendar-mismatch-marks.ts).
import { getAppToken } from "@/lib/connected-apps";
import { getCalendarEvent } from "@/lib/google-calendar";
import { nativeMismatchMarks, type MarkableVisit } from "@/lib/native-calendar-mismatch-marks";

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
