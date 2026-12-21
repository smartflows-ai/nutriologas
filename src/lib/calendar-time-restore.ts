// src/lib/calendar-time-restore.ts
// Ticket #225 (owner, 2026-12-20): which visit may have its Google event put back at the visit's time
// ("Regresar tu calendario a la hora de la cita"). Pure rule with injected I/O (real calls in
// calendar-time-restore-sync.ts), so the tests need no network and no database. The time written is always the
// stored one: the browser sends nothing but the visit id.
import { isImported } from "@/lib/calendar-import-rule";
import { isEditableStatus } from "@/lib/appointment-admin-rules";
import type { ImportMoveVisit, RestoreResult } from "@/lib/calendar-import-move";
import type { NativeRestoreResult } from "@/lib/calendar-native-restore";

/** The stored visit, read with the session's tenant and deletedAt: null. */
export interface CalendarTimeVisit extends ImportMoveVisit {
  readonly status: string;
}

export interface CalendarTimeDeps {
  findVisit(tenantId: string, id: string): Promise<CalendarTimeVisit | null>;
  restore(tenantId: string, visit: CalendarTimeVisit): Promise<RestoreResult>;
  /** A visit made in the app (#245): guests are told and the link is never cleared. */
  restoreNative(tenantId: string, visit: CalendarTimeVisit): Promise<NativeRestoreResult>;
}

export type CalendarTimeOutcome =
  | { readonly ok: true; readonly linkCleared: boolean }
  | {
      readonly ok: false;
      readonly code:
        | "appointment_not_found"
        | "appointment_not_editable"
        | "date_in_past"
        | "calendar_event_not_linked"
        | "calendar_event_all_day"
        | "calendar_event_gone"
        | "calendar_time_failed";
      readonly status: number;
    };

/**
 * Only a live visit linked to a Google event, still to happen, booked or confirmed (the mismatch mark can also reach an
 * attended or no-show visit: arch). An imported visit goes through its own rule (#225); a visit made in the app through
 * the one of #245 (D3). Everything is checked before Google is touched.
 */
export async function calendarTimeCore(
  deps: CalendarTimeDeps,
  tenantId: string,
  id: string,
  now: Date,
): Promise<CalendarTimeOutcome> {
  const visit = await deps.findVisit(tenantId, id);
  if (!visit) return { ok: false, code: "appointment_not_found", status: 404 };
  if (!isEditableStatus(visit.status)) return { ok: false, code: "appointment_not_editable", status: 409 };
  if (visit.appointmentDate.getTime() <= now.getTime()) return { ok: false, code: "date_in_past", status: 400 };
  if (!visit.externalEventId || visit.externalProvider !== "GOOGLE") {
    return { ok: false, code: "calendar_event_not_linked", status: 409 };
  }
  const result = isImported(visit) ? await deps.restore(tenantId, visit) : await deps.restoreNative(tenantId, visit);
  if ("gone" in result) return { ok: false, code: "calendar_event_gone", status: 409 };
  if ("allDay" in result) return { ok: false, code: "calendar_event_all_day", status: 409 };
  if (!result.synced) return { ok: false, code: "calendar_time_failed", status: 502 };
  return { ok: true, linkCleared: result.linkCleared === true };
}
