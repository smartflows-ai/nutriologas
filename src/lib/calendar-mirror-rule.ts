// src/lib/calendar-mirror-rule.ts
// A visit made in the app (bot, panel, web) already blocks its hour as a native row. Its own calendar event is the
// mirror of that row: counting it again as a busy stretch with no visit made one visit block the agenda twice, and a
// service in a shared space was refused with "calendar_event" (2026-12-10). Pure: no database, no calendar call.
// Imported visits are not mirrors: calendar-import-rule.ts decides when their events are hidden or shown.
import { IMPORT_CHANNEL } from "@/lib/calendar-import-rule";

/** The link of a visit to its calendar event, as the busy lookup reads it. */
export interface MirrorLink {
  readonly externalEventId: string | null;
  readonly bookingChannel: string | null;
}

/** Ids of the calendar events that mirror a visit made in the app (not imported). */
export function mirroredEventIds(links: readonly MirrorLink[]): Set<string> {
  const ids = new Set<string>();
  for (const link of links) {
    if (!link.externalEventId || link.bookingChannel === IMPORT_CHANNEL) continue;
    ids.add(link.externalEventId);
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
