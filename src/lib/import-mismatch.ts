// src/lib/import-mismatch.ts
// Ticket #225 (owner, 2026-12-20): a Google event that no longer matches its imported visit ("No coincide con la
// cita") offers two fixes, and the person chooses: "Usar la hora de tu calendario" moves the visit to the event's time
// (the same question and save as a drag), "Regresar tu calendario a la hora de la cita" puts the event back.
// Pure and client-safe. The event's real end comes from the server (importEventEnd): its durationMinutes is rounded
// up to 15 for the list, so it is never used here (arch).
import type { DragKind, DragTimes } from "@/lib/agenda-drag";
import { clinicDateKeyOf } from "@/lib/clinic-time";
import { isValidVisitMinutes } from "@/lib/visit-length";

const MINUTE_MS = 60_000;
/** The statuses "Editar" offers (the same list as the card). */
const EDITABLE: readonly string[] = ["PENDING", "CONFIRMED"];

export interface MismatchEvent {
  /** ISO instant: the event's real start. */
  readonly appointmentDate: string;
  /** ISO instant: the event's real end. */
  readonly importEventEnd?: string;
  readonly importMismatch?: boolean;
  readonly allDay?: unknown;
  /** On the business's main calendar: the only one the server reads and writes. */
  readonly onPrimary?: boolean;
}

export interface MismatchVisit {
  readonly appointmentDate: string;
  readonly durationMinutes: number;
  readonly status: string;
}

/** Why "Usar la hora de tu calendario" is not offered, said on the card. */
export type CalendarTimeBlock = "all_day" | "other_calendar" | "event_past" | "length_invalid" | "crosses_day";

export interface MismatchFixes {
  readonly useCalendarTime: boolean;
  readonly restoreCalendar: boolean;
  readonly useCalendarBlock: CalendarTimeBlock | null;
}

const NO_FIX: MismatchFixes = { useCalendarTime: false, restoreCalendar: false, useCalendarBlock: null };

/** The event's real length in minutes, or null without a usable end. */
function eventMinutes(event: MismatchEvent): number | null {
  if (!event.importEventEnd) return null;
  const minutes = (Date.parse(event.importEventEnd) - Date.parse(event.appointmentDate)) / MINUTE_MS;
  return Number.isFinite(minutes) ? minutes : null;
}

/**
 * The length is checked only when it changes (arch): a visit of 10 minutes, or of two days, whose event only moved
 * keeps its length, as a drag does. Without a real end nothing can be compared: blocked.
 */
function calendarTimeBlockOf(event: MismatchEvent, visit: MismatchVisit, now: Date, zone: string): CalendarTimeBlock | null {
  const start = new Date(event.appointmentDate);
  if (start.getTime() <= now.getTime()) return "event_past";
  const minutes = eventMinutes(event);
  if (minutes === null) return "length_invalid";
  if (minutes === visit.durationMinutes) return null;
  if (!isValidVisitMinutes(minutes)) return "length_invalid";
  // An end at midnight sharp still belongs to the day (the server's endsSameDay).
  const lastMinute = new Date(start.getTime() + minutes * MINUTE_MS - 1);
  return clinicDateKeyOf(lastMinute, zone) === clinicDateKeyOf(start, zone) ? null : "crosses_day";
}

/**
 * The fixes a person who may edit visits gets on a mismatched event. Nothing for a visit that already started or is
 * not booked or confirmed. An all-day event gets neither (a time is never written over a date, arch), and neither does
 * an event on another of the business's calendars (the server reads and writes only the main one: it would not find
 * the event and would clear the link, arch).
 */
export function mismatchFixesOf(
  event: MismatchEvent,
  visit: MismatchVisit | null | undefined,
  canEdit: boolean,
  now: Date,
  zone: string,
): MismatchFixes {
  if (!canEdit || event.importMismatch !== true || !visit) return NO_FIX;
  if (!EDITABLE.includes(visit.status) || new Date(visit.appointmentDate).getTime() <= now.getTime()) return NO_FIX;
  if (event.allDay) return { ...NO_FIX, useCalendarBlock: "all_day" };
  if (event.onPrimary !== true) return { ...NO_FIX, useCalendarBlock: "other_calendar" };
  const block = calendarTimeBlockOf(event, visit, now, zone);
  return { useCalendarTime: block === null, restoreCalendar: true, useCalendarBlock: block };
}

export interface CalendarTimeMove {
  readonly kind: DragKind;
  readonly before: DragTimes;
  readonly after: DragTimes;
  readonly body: Readonly<Record<string, unknown>>;
}

/**
 * What "Usar la hora de tu calendario" sends: the start and the length, each only when it changed (arch). Both
 * changed: both go, so the server finds the event already there and writes nothing to Google. Only the length:
 * no start, so no WhatsApp notice.
 */
export function calendarTimeMoveOf(event: MismatchEvent, visit: Pick<MismatchVisit, "appointmentDate" | "durationMinutes">): CalendarTimeMove | null {
  const minutes = eventMinutes(event);
  if (minutes === null) return null;
  const before = { start: new Date(visit.appointmentDate).toISOString(), minutes: visit.durationMinutes };
  const after = { start: new Date(event.appointmentDate).toISOString(), minutes };
  const startChanged = after.start !== before.start;
  const lengthChanged = after.minutes !== before.minutes;
  if (!startChanged && !lengthChanged) return null;
  const body = {
    ...(startChanged ? { appointmentDate: after.start } : {}),
    ...(lengthChanged ? { durationMinutes: after.minutes } : {}),
  };
  return { kind: startChanged ? "move" : "resize", before, after, body };
}
