// src/lib/calendar-native-restore.ts
// Ticket #245, D3 and D5: "Regresar tu calendario a la hora de la cita" on a visit made in the app (bot, panel, web)
// whose Google event was moved or shortened. The person chose the visit's time over the change made in Google. The same
// write as an imported visit (start and end only, on the primary calendar) with two differences: the guests are told
// (sendUpdates=all: the patient with an email may get Google's notice), and the link is never cleared. An event that is
// gone is for "Crear el evento de nuevo" (D6), never silently dropped. Pure rule with injected I/O (real deps in
// calendar-import-move-sync.ts); the imported rule (calendar-import-move.ts) is not changed.
import type { ImportMoveDeps, ImportMoveResult, ImportMoveVisit } from "@/lib/calendar-import-move";
import { eventMatchesVisit } from "@/lib/native-calendar-mismatch";

const MINUTE_MS = 60_000;

/** allDay: a date, not a time, is never given an hour. gone: no event on the main calendar, or cancelled in Google. */
export type NativeRestoreResult =
  | ImportMoveResult
  | { readonly synced: false; readonly allDay: true }
  | { readonly synced: false; readonly gone: true };

const errorName = (err: unknown) => (err instanceof Error ? err.message : "error");

/** Puts the event of a visit made in the app back at the visit's stored time. Best effort: a failure keeps the link. */
export async function restoreNativeEventCore(deps: ImportMoveDeps, tenantId: string, visit: ImportMoveVisit): Promise<NativeRestoreResult> {
  const isNative = visit.bookingChannel !== "IMPORT";
  if (!isNative || !visit.externalEventId || visit.externalProvider !== "GOOGLE") return { synced: false };
  const eventId = visit.externalEventId;
  try {
    const token = await deps.googleToken(tenantId);
    if (!token) {
      deps.log(`[calendar-native-restore] Visit ${visit.id}: no Google token; the event was not put back`);
      return { synced: false };
    }
    const event = await deps.readEvent(token, eventId);
    if (!event || event.status === "cancelled") return { synced: false, gone: true };
    if (!event.start?.dateTime) return { synced: false, allDay: true };
    // The same criterion as the warning and the busy lookup (to the second): what the warning calls a match is not rewritten.
    if (eventMatchesVisit(visit, event)) return { synced: true };
    const start = visit.appointmentDate;
    await deps.patchTimes(token, eventId, { start, end: new Date(start.getTime() + visit.durationMinutes * MINUTE_MS) }, "all");
    return { synced: true };
  } catch (err) {
    deps.log(`[calendar-native-restore] Visit ${visit.id}: could not put the event back: ${errorName(err)}`);
    return { synced: false };
  }
}
