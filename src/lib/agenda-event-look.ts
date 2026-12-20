// src/lib/agenda-event-look.ts
// Ticket #225 (and #226, color with a meaning): what one agenda row looks like on the calendar and whether it can be
// dragged or stretched. Pure and client-safe. The word and color follow the same facts as the card and the status
// chips: an active visit is "confirmed" only with a real confirmation (shownStatusOf, confirmationState), never by
// its stored status (the bot books CONFIRMED before anyone answers).
import { confirmationState, shownStatusOf } from "@/lib/confirmation-state";
import { CANCELLED_IN_CALENDAR, isCalendarEvent } from "@/lib/agenda-calendar-rows";

export type AgendaLook =
  | "scheduled" // active, nobody asked yet ("Agendada")
  | "waiting" // active, a request went out ("Esperando respuesta")
  | "confirmed"
  | "completed"
  | "cancelled"
  | "no_show"
  | "in_calendar" // an event of the connected calendar, not a visit (#210)
  | "cancelled_in_calendar"
  | "deleted";

export interface LookRow {
  readonly source?: string;
  readonly status: string;
  readonly deletedAt?: string | null;
  readonly customerConfirmedAt?: Date | string | null;
  readonly confirmationRequestedAt?: Date | string | null;
  readonly autoReleasedAt?: Date | string | null;
}

export function lookOf(row: LookRow): AgendaLook {
  if (isCalendarEvent(row)) return row.status === CANCELLED_IN_CALENDAR ? "cancelled_in_calendar" : "in_calendar";
  if (row.deletedAt) return "deleted";
  const shown = shownStatusOf({ status: row.status, customerConfirmedAt: row.customerConfirmedAt ?? null });
  if (shown === "CONFIRMED") return "confirmed";
  if (shown === "PENDING") {
    const state = confirmationState({
      customerConfirmedAt: row.customerConfirmedAt,
      confirmationRequestedAt: row.confirmationRequestedAt,
      autoReleasedAt: row.autoReleasedAt,
    });
    return state === "waiting" ? "waiting" : "scheduled";
  }
  if (shown === "COMPLETED") return "completed";
  if (shown === "NO_SHOW") return "no_show";
  return "cancelled";
}

/** Only an active visit of the app moves or stretches; cancelled, done, no-show, deleted and calendar events stay. */
export function isMovableLook(look: AgendaLook): boolean {
  return look === "scheduled" || look === "waiting" || look === "confirmed";
}

/** The legend under the calendar, in reading order (#226). */
export const LEGEND_LOOKS: readonly AgendaLook[] = [
  "scheduled",
  "waiting",
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
  "in_calendar",
];
