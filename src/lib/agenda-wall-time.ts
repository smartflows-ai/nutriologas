// src/lib/agenda-wall-time.ts
// Ticket #225: the agenda calendar (FullCalendar v6, no time zone plugin) runs with timeZone "UTC". With a named
// zone and no plugin it would treat every time as UTC anyway and shift any ISO text that carries an offset. So the
// calendar is given the business's wall clock written without an offset ("2026-12-21T10:00:00"), and every Date it
// hands back is read with UTC getters. This module is the only bridge between that wall clock and the stored
// instants; it converts through src/lib/clinic-time.ts. Client-safe and pure.
import { addClinicDays, clinicDateKeyOf, clinicDateTime, clinicTimeOf } from "@/lib/clinic-time";
import { WEEKDAYS, type BusinessHours } from "@/lib/business-hours";
import type { AgendaRange } from "@/lib/agenda-range";

const MINUTE_MS = 60_000;

/** The business wall clock of an instant, as the calendar reads it: "YYYY-MM-DDTHH:mm:00", no offset. */
export function wallOf(instant: Date | string, zone: string): string {
  const date = typeof instant === "string" ? new Date(instant) : instant;
  return `${clinicDateKeyOf(date, zone)}T${clinicTimeOf(date, zone)}:00`;
}

/**
 * The wall clock at which a visit ends: its wall start plus its minutes, measured on the wall clock like
 * durationMinutesOf, so a visit over a daylight saving change keeps its length on screen and back.
 */
export function wallEndOf(instant: Date | string, durationMinutes: number, zone: string): string {
  const start = new Date(`${wallOf(instant, zone)}Z`);
  return new Date(start.getTime() + durationMinutes * MINUTE_MS).toISOString().slice(0, 19);
}

/** YYYY-MM-DD of a Date the calendar handed back (its UTC fields are the wall clock). */
export function wallDateKeyOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** HH:mm of a Date the calendar handed back. */
export function wallTimeOf(date: Date): string {
  return date.toISOString().slice(11, 16);
}

/** The ISO instant of a time dropped or picked on the calendar, in the business zone. */
export function instantOfWall(date: Date, zone: string): string {
  return clinicDateTime(wallDateKeyOf(date), wallTimeOf(date), zone);
}

/** The business days a view shows; the calendar's end is exclusive. */
export function rangeOfView(start: Date, endExclusive: Date): AgendaRange {
  return { from: wallDateKeyOf(start), to: addClinicDays(wallDateKeyOf(endExclusive), -1) };
}

/** Whole minutes between two calendar Dates (a resize). Measured on the wall clock. */
export function durationMinutesOf(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / MINUTE_MS);
}

export interface CalendarHoursBlock {
  readonly daysOfWeek: number[];
  readonly startTime: string;
  readonly endTime: string;
}

/** The weekly hours as the calendar's open hours: one entry per block; a closed day has none. */
export function calendarBusinessHours(hours: BusinessHours): CalendarHoursBlock[] {
  return WEEKDAYS.flatMap((weekday, index) =>
    (hours[weekday] ?? []).map((block) => ({ daysOfWeek: [index], startTime: block.start, endTime: block.end })),
  );
}
