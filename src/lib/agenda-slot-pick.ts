// src/lib/agenda-slot-pick.ts
// Ticket #225 (owner, 2026-12-20: "ser más consciente" of what a tap takes): a tap on an empty spot of the agenda
// calendar marks it and a small card says the day and time before "Nueva cita" opens. This rule says what the card
// offers: a past spot offers no new visit, and a spot outside the opening hours says so (the form still decides who
// may book there). Pure: runs in the browser; times are the business's wall clock.
import { WEEKDAYS, type BusinessHours } from "@/lib/business-hours";
import { clinicDateKeyOf, clinicTimeOf } from "@/lib/clinic-time";

/** How long the mark on a tapped time lasts on screen: one row of the grid. */
export const PICK_MARK_MINUTES = 30;

/** A tapped spot: a time on a day, or a whole day (month view). */
export interface SlotPick {
  readonly day: string;
  /** "HH:mm", or null for the whole day. */
  readonly time: string | null;
}

export interface SlotPickFacts {
  readonly isPast: boolean;
  /** Outside the opening hours (a time), or a day the business does not open (a whole day). */
  readonly outsideHours: boolean;
  /** The card offers "Crear cita": the person may book and the spot has not passed. */
  readonly canCreate: boolean;
}

function blocksOf(hours: BusinessHours, day: string): readonly { start: string; end: string }[] {
  const weekday = WEEKDAYS[new Date(`${day}T12:00:00Z`).getUTCDay()];
  return hours[weekday] ?? [];
}

export function slotPickFacts(pick: SlotPick, hours: BusinessHours | null, now: Date, zone: string, canBook: boolean): SlotPickFacts {
  const today = clinicDateKeyOf(now, zone);
  const isPast = pick.day < today || (pick.time !== null && pick.day === today && pick.time < clinicTimeOf(now, zone));
  const blocks = hours ? blocksOf(hours, pick.day) : null;
  const outsideHours =
    blocks === null
      ? false
      : pick.time === null
        ? blocks.length === 0
        : !blocks.some((block) => block.start <= (pick.time as string) && (pick.time as string) < block.end);
  return { isPast, outsideHours, canCreate: canBook && !isPast };
}
