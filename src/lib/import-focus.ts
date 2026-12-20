// src/lib/import-focus.ts
// Ticket #225 (owner, 2026-12-20): "Importar" on a calendar event in the agenda opens the import screen on that
// event's day with that row marked. The event id travels in the address only to be compared with the ids the screen
// reads: it is never shown and never used in a query. Bad or out-of-limit values open the screen as always.
// Pure: runs in the browser.
import { clinicDateKeyOf } from "@/lib/clinic-time";
import { resolveImportRange } from "@/lib/import-range";
import { IN_CALENDAR } from "@/lib/agenda-calendar-rows";

/** Longer than any calendar id; a longer value is not one. */
export const MAX_EVENT_ID_LENGTH = 1024;

export interface ImportFocus {
  readonly day: string;
  readonly eventId: string;
}

/** The day and event from the address, or null when either is missing, malformed or outside the import's limits. */
export function parseImportFocus(day: unknown, event: unknown, now: Date, zone: string): ImportFocus | null {
  if (typeof day !== "string" || typeof event !== "string") return null;
  if (event.length === 0 || event.length > MAX_EVENT_ID_LENGTH) return null;
  if (!resolveImportRange({ from: day, to: day, now, zone }).ok) return null;
  return { day, eventId: event };
}

/** The page (from 0) the event is on, or null when the list does not show it. */
export function focusPage(visibleIds: readonly string[], eventId: string, pageSize: number): number | null {
  const index = visibleIds.indexOf(eventId);
  return index < 0 || pageSize <= 0 ? null : Math.floor(index / pageSize);
}

/** The shape filters that keep the event in sight: a series without phone or a row already in Citas is shown. */
export function filtersShowing<F extends { showAllDay: boolean; showSeries: boolean; onlyPending: boolean }>(
  filters: F,
  row: { readonly hidden: string | null },
  isInCitas: boolean,
): F {
  const next = {
    ...filters,
    showAllDay: filters.showAllDay || row.hidden === "all_day",
    showSeries: filters.showSeries || row.hidden === "series",
    onlyPending: filters.onlyPending && !isInCitas,
  };
  const same = next.showAllDay === filters.showAllDay && next.showSeries === filters.showSeries && next.onlyPending === filters.onlyPending;
  return same ? filters : next;
}

/** A calendar row of the agenda, as far as the "Importar" button reads it. */
export interface ImportableEventRow {
  readonly source?: string;
  readonly status: string;
  readonly externalEventId?: string | null;
  readonly appointmentDate: string;
  readonly allDay?: unknown;
  readonly onPrimary?: boolean;
  readonly importLinked?: boolean;
  readonly importMismatch?: boolean;
}

/**
 * Where "Importar" leads for a calendar event, or null when the button does not show: only a Google event on the
 * main calendar (the one the import reads), in your calendar and not cancelled there, not all day, linked to no visit,
 * on a day the import can reach (one year back or ahead).
 */
export function importLinkOf(row: ImportableEventRow, now: Date, zone: string): string | null {
  if (row.source !== "google" || row.status !== IN_CALENDAR) return null;
  if (row.allDay || row.onPrimary !== true || row.importLinked || row.importMismatch) return null;
  const eventId = row.externalEventId;
  if (!eventId) return null;
  const day = clinicDateKeyOf(new Date(row.appointmentDate), zone);
  if (!parseImportFocus(day, eventId, now, zone)) return null;
  return `/admin/citas/importar?${new URLSearchParams({ day, event: eventId }).toString()}`;
}
