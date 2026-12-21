// src/lib/native-mismatch-fix.ts
// Ticket #245, D3: the two fixes of a visit made in the app whose Google event no longer is the visit reuse the rules
// of the imported fixes (import-mismatch.ts, #225) without changing them. The row is shown to those rules twice: as
// "the event" (the time Google holds now) and as "the visit" (the time stored in the app). Pure and client-safe.
import { mismatchFixesOf, type MismatchEvent, type MismatchFixes, type MismatchVisit } from "@/lib/import-mismatch";
import type { NativeMismatch } from "@/lib/native-calendar-mismatch";

/** A visit of the agenda with the warning of its event (#245). */
export interface NativeFixVisit extends MismatchVisit {
  readonly calendarMismatch?: NativeMismatch;
}

const NO_FIX: MismatchFixes = { useCalendarTime: false, restoreCalendar: false, useCalendarBlock: null };

/**
 * The event as the imported fixes read it, with the visit nested as they expect; null when there is no event to fix:
 * no warning, or an event that is gone (that one has "Crear el evento de nuevo").
 */
export function nativeFixEventOf<T extends NativeFixVisit>(visit: T): (MismatchEvent & { readonly importVisit: T }) | null {
  const mismatch = visit.calendarMismatch;
  if (!mismatch || mismatch.kind === "absent") return null;
  if (mismatch.kind === "all_day") {
    return { appointmentDate: visit.appointmentDate, importMismatch: true, allDay: true, onPrimary: true, importVisit: visit };
  }
  return { appointmentDate: mismatch.eventStart, importEventEnd: mismatch.eventEnd, importMismatch: true, onPrimary: true, importVisit: visit };
}

/** The fixes a person who may move visits gets on this visit. */
export function nativeFixesOf(visit: NativeFixVisit, canEdit: boolean, now: Date, zone: string): MismatchFixes {
  const event = nativeFixEventOf(visit);
  return event ? mismatchFixesOf(event, visit, canEdit, now, zone) : NO_FIX;
}
