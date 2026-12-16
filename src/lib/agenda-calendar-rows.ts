// src/lib/agenda-calendar-rows.ts
// Ticket #210: in /admin/citas a calendar event that is not a visit of the app carries no clinical status. It reads
// "En tu calendario" (or "Cancelado en tu calendario"), counts only in "Todas" and "En tu calendario", and never in the
// visit counters (status tabs and KPI cards). Importing it makes it a visit with its real status. These two statuses
// live only in the agenda response: they are never stored. Pure and browser-safe.

import { shownStatusOf } from "@/lib/confirmation-state";

export const IN_CALENDAR = "IN_CALENDAR";
export const CANCELLED_IN_CALENDAR = "CANCELLED_IN_CALENDAR";
export type CalendarEventStatus = typeof IN_CALENDAR | typeof CANCELLED_IN_CALENDAR;

/** The visit statuses the agenda counts and filters by (Appointment.status). */
const VISIT_STATUSES = ["PENDING", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"] as const;
type VisitStatusKey = (typeof VISIT_STATUSES)[number];

/** The status of a calendar event: only whether the calendar itself cancelled it. Its hour never makes it a visit. */
export function calendarEventStatus(event: { readonly cancelled: boolean }): CalendarEventStatus {
  return event.cancelled ? CANCELLED_IN_CALENDAR : IN_CALENDAR;
}

/** A row read from a connected calendar (Google or Outlook), as opposed to a visit stored by the app. */
export function isCalendarEvent(row: { readonly source?: string }): boolean {
  return row.source === "google" || row.source === "microsoft";
}

export interface AgendaRow {
  readonly source?: string;
  readonly status: string;
  /** The tabs "Por confirmar" and "Confirmadas" follow this fact, not `status`. */
  readonly customerConfirmedAt?: Date | string | null;
}

/** ALL: every row. VISITS: visits only (the TOTAL card). IN_CALENDAR: events only. The rest: visits by status. */
export type AgendaCounts = Record<"ALL" | "VISITS" | typeof IN_CALENDAR | VisitStatusKey, number>;

function isVisitStatus(status: string): status is VisitStatusKey {
  return (VISIT_STATUSES as readonly string[]).includes(status);
}

export function agendaCounts(rows: readonly AgendaRow[]): AgendaCounts {
  const events = rows.filter(isCalendarEvent);
  const visits = rows.filter((row) => !isCalendarEvent(row));
  const byStatus = (status: VisitStatusKey) => visits.filter((row) => shownStatusOf(row) === status).length;
  return {
    ALL: rows.length,
    VISITS: visits.length,
    IN_CALENDAR: events.length,
    PENDING: byStatus("PENDING"),
    CONFIRMED: byStatus("CONFIRMED"),
    COMPLETED: byStatus("COMPLETED"),
    CANCELLED: byStatus("CANCELLED"),
    NO_SHOW: byStatus("NO_SHOW"),
  };
}

/**
 * Whether a row belongs to the chosen status tab. "ALL" lists everything; "IN_CALENDAR" lists calendar events only;
 * a visit status lists visits only ("CANCELLED" also lists no-shows, as before). Anything else lists nothing.
 */
export function matchesAgendaFilter(row: AgendaRow, filter: string): boolean {
  if (filter === "ALL") return true;
  if (filter === IN_CALENDAR) return isCalendarEvent(row);
  if (isCalendarEvent(row) || !isVisitStatus(filter)) return false;
  if (filter === "CANCELLED") return row.status === "CANCELLED" || row.status === "NO_SHOW";
  return shownStatusOf(row) === filter;
}
