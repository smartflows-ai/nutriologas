// src/lib/calendar-mirror-rule.ts
// A visit made in the app (bot, panel, web) already blocks its hour as a native row. Its own calendar event is the
// mirror of that row: counting it again as a busy stretch with no visit made one visit block the agenda twice, and a
// service in a shared space was refused with "calendar_event" (2026-12-10). Pure: no database, no calendar call.
// Imported visits are not mirrors: calendar-import-rule.ts decides when their events are hidden or shown.
import { IMPORT_CHANNEL } from "@/lib/calendar-import-rule";
import { eventMatchesVisit, type VisitHour } from "@/lib/native-calendar-mismatch";

/** The link of a visit to its calendar event, as the busy lookup reads it. */
export interface MirrorLink {
  readonly externalEventId: string | null;
  readonly bookingChannel: string | null;
}

/** A link that also carries the hour of its visit, to tell an event that still is the visit from a moved one (#245). */
export interface HourMirrorLink extends MirrorLink, VisitHour {}

/**
 * Ids of the calendar events that mirror a visit made in the app (not imported), by id alone. Outlook still uses this:
 * a Google event is only a mirror while it keeps its visit's hour (`exactMirroredEventIds`).
 */
export function mirroredEventIds(links: readonly MirrorLink[]): Set<string> {
  const ids = new Set<string>();
  for (const link of links) {
    if (!link.externalEventId || link.bookingChannel === IMPORT_CHANNEL) continue;
    ids.add(link.externalEventId);
  }
  return ids;
}

/**
 * Ids of the Google events that are the exact double of a visit made in the app (#245): the event is linked to the
 * visit and has its exact start and end. Only these are left out of the busy hours, because the visit already holds
 * that hour as a native row. A moved or shortened event is not a mirror: it holds its new hour (the visit keeps the
 * old one), and an all-day or cancelled event never matches. Imported visits are not mirrors here.
 */
export function exactMirroredEventIds(links: readonly HourMirrorLink[], events: readonly any[]): Set<string> {
  const byId = new Map<string, any>();
  for (const event of events) if (typeof event?.id === "string") byId.set(event.id, event);
  const ids = new Set<string>();
  for (const link of links) {
    if (!link.externalEventId || link.bookingChannel === IMPORT_CHANNEL) continue;
    if (eventMatchesVisit(link, byId.get(link.externalEventId))) ids.add(link.externalEventId);
  }
  return ids;
}

/** The events that are not mirrors of a visit already counted. Order kept; events the owner wrote stay. */
export function withoutMirroredEvents<T extends { readonly id: string }>(
  events: readonly T[],
  mirrors: ReadonlySet<string>
): T[] {
  return events.filter((event) => !mirrors.has(event.id));
}
