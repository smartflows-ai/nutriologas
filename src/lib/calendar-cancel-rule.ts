// src/lib/calendar-cancel-rule.ts
// When a Google event does not hold its hour (plan importadas-mover-google, P2 and P12). The database is the truth:
// (a) the event is linked to a CANCELLED visit that is not deleted, native or imported. This reverses the owner's rule
//     of 30-nov for imported visits: a cancelled imported visit's event no longer holds the hour (owner, 18-dic);
// (b) the business keeps cancelled events with a color, the event has exactly that color, and no active visit links
//     it. Painted by hand too. Any other color, or no color of its own, holds the hour as today.
// An event an active visit links always holds its hour. Pure: no database, no calendar call.
import { ACTIVE_APPOINTMENT_STATUSES } from "@/lib/bot";
import type { CancelSetting } from "@/lib/calendar-cancel-mode";

/** A visit (not deleted) linked to an event, as the busy lookup and the agenda read it. */
export interface EventLinkState {
  readonly externalEventId: string | null;
  readonly status: string;
}

/** A calendar event as these rules read it. `colorId` absent: the event uses its calendar's color. */
export interface ColoredEvent {
  readonly id: string;
  readonly colorId?: string | null;
}

const isActive = (status: string) => (ACTIVE_APPOINTMENT_STATUSES as readonly string[]).includes(status);

function idsWith(links: readonly EventLinkState[], keep: (status: string) => boolean): Set<string> {
  return new Set(links.flatMap((link) => (link.externalEventId && keep(link.status) ? [link.externalEventId] : [])));
}

/** Ids of the events that do not hold their hour. */
export function freedEventIds(
  setting: CancelSetting,
  events: readonly ColoredEvent[],
  links: readonly EventLinkState[],
): Set<string> {
  const active = idsWith(links, isActive);
  const cancelled = idsWith(links, (status) => status === "CANCELLED");
  const colorFree = (event: ColoredEvent) => setting.mode === "keep" && event.colorId === setting.colorId;
  return new Set(
    events.flatMap((event) =>
      !active.has(event.id) && (cancelled.has(event.id) || colorFree(event)) ? [event.id] : [],
    ),
  );
}

/** How many events already use this color and would turn free if the business chose it (shown before saving). */
export function countCancelColorEvents(
  colorId: string,
  events: readonly ColoredEvent[],
  links: readonly EventLinkState[],
): number {
  const active = idsWith(links, isActive);
  return events.filter((event) => event.colorId === colorId && !active.has(event.id)).length;
}

/** The account's primary calendar: "primary", or its own id (the account email) as the calendar list gives it. */
export function isPrimaryCalendar(calendarId: string | undefined, primaryId: string): boolean {
  return calendarId === "primary" || (!!calendarId && calendarId === primaryId);
}

/** An agenda event: the color rule applies only on the primary calendar (the one the busy lookup reads). */
export interface AgendaColoredEvent extends ColoredEvent {
  readonly onPrimary: boolean;
}

/**
 * What the agenda does with calendar events. `freedByState`: hidden, the cancelled visit's own card shows it.
 * `paintedCancelled`: an event no visit links, in the cancel color, on the primary calendar: it reads
 * "Cancelado en tu calendario" (#210) instead of a busy event.
 */
export function agendaCancelMarks(
  setting: CancelSetting,
  events: readonly AgendaColoredEvent[],
  links: readonly EventLinkState[],
): { freedByState: Set<string>; paintedCancelled: Set<string> } {
  const linked = idsWith(links, () => true);
  const freedByState = freedEventIds({ mode: "delete" }, events, links);
  const painted = (event: AgendaColoredEvent) =>
    setting.mode === "keep" && event.onPrimary && event.colorId === setting.colorId && !linked.has(event.id);
  return { freedByState, paintedCancelled: new Set(events.filter(painted).map((event) => event.id)) };
}
