// src/lib/import-view.ts
// Ticket #201: what the "import from your calendar" table shows for each event of the business's main calendar.
// Rules for any business (plan section 6.4): what is not an appointment is hidden by its shape, never by its color
// (all-day events; repeating series with no phone, grouped). Nothing hidden is lost: one click shows it.
// Overlap warnings (arch, 30-nov) mean "another person or commitment at that hour": an active visit of the app, or
// another event the table shows. Hidden, cancelled and "free" events never warn; an event never clashes with itself.
// Pure: no database, no network. The server builds the view; the browser only shows it.
import { parseEventTitle, prefillPhone } from "@/lib/event-title-parse";

export type HiddenReason = "all_day" | "series";

export interface ImportViewRow {
  readonly eventId: string;
  readonly start: string;
  readonly end: string;
  readonly durationMinutes: number;
  /** Google's last change of the event: sent back on import, so a change in between is caught. */
  readonly updated: string;
  readonly title: string;
  readonly notes: string;
  readonly colorId: string | null;
  readonly seriesId: string | null;
  readonly isPast: boolean;
  readonly prefill: { readonly name: string; readonly phone: string; readonly phoneAmbiguous: boolean };
  /** Some visit of the app already links this event (imported before, or booked by the bot, web or panel). */
  readonly already: boolean;
  readonly hidden: HiddenReason | null;
  /** A row can be ticked only when it has an hour and is not already there. */
  readonly importable: boolean;
  readonly overlapApp: boolean;
  readonly overlapCalendar: boolean;
}

export interface ImportSeries {
  readonly seriesId: string;
  readonly title: string;
  readonly count: number;
}

export interface ImportColor {
  /** Google's color number of the event; null when the event uses the calendar's own color. */
  readonly colorId: string | null;
  readonly count: number;
}

export interface ImportView {
  readonly rows: ImportViewRow[];
  readonly series: ImportSeries[];
  readonly colors: ImportColor[];
}

/** One active, not deleted visit of the app, as busy time. Its own event (if any) is never a clash with it. */
export interface AppBusy {
  readonly start: number;
  readonly end: number;
  readonly externalEventId: string | null;
}

export interface ImportViewInput {
  readonly events: readonly any[];
  readonly linkedEventIds: ReadonlySet<string>;
  readonly appBusy: readonly AppBusy[];
  readonly now: Date;
  /** The business's dial code (from its zone): a 10-digit number in a title takes it. */
  readonly defaultDial: string;
}

interface Timed {
  readonly event: any;
  readonly allDay: boolean;
  readonly start: number;
  readonly end: number;
}

function timedOf(event: any): Timed | null {
  if (!event || typeof event.id !== "string" || event.status === "cancelled") return null;
  const allDay = !event.start?.dateTime && typeof event.start?.date === "string";
  const start = Date.parse(event.start?.dateTime ?? event.start?.date ?? "");
  const end = Date.parse(event.end?.dateTime ?? event.end?.date ?? "");
  if (Number.isNaN(start)) return null;
  return { event, allDay, start, end: Number.isNaN(end) ? start : end };
}

function hiddenReasonOf(item: Timed, hasPhone: boolean): HiddenReason | null {
  if (item.allDay) return "all_day";
  return typeof item.event.recurringEventId === "string" && !hasPhone ? "series" : null;
}

const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;

function seriesOf(rows: readonly ImportViewRow[]): ImportSeries[] {
  const groups = new Map<string, ImportSeries>();
  rows.forEach((row) => {
    if (row.hidden !== "series" || !row.seriesId) return;
    const current = groups.get(row.seriesId);
    groups.set(row.seriesId, { seriesId: row.seriesId, title: current?.title ?? row.title, count: (current?.count ?? 0) + 1 });
  });
  return Array.from(groups.values());
}

function colorsOf(rows: readonly ImportViewRow[]): ImportColor[] {
  const counts = new Map<string | null, number>();
  rows.forEach((row) => counts.set(row.colorId, (counts.get(row.colorId) ?? 0) + 1));
  return Array.from(counts.entries())
    .map(([colorId, count]) => ({ colorId, count }))
    .sort((a, b) => b.count - a.count || Number(a.colorId === null) - Number(b.colorId === null));
}

interface Shaped {
  readonly item: Timed;
  readonly title: ReturnType<typeof parseEventTitle>;
  readonly hidden: HiddenReason | null;
}

function shapedOf(events: readonly any[]): Shaped[] {
  return events
    .map(timedOf)
    .filter((t): t is Timed => t !== null)
    .map((item) => {
      const title = parseEventTitle(item.event.summary);
      return { item, title, hidden: hiddenReasonOf(item, title.phoneKey !== null || title.phoneAmbiguous) };
    });
}

/** Only what the table shows can be another person at that hour: not hidden by shape, not "free". */
function shownBusyOf(shaped: readonly Shaped[]): Shaped[] {
  return shaped.filter((s) => s.hidden === null && s.item.event.transparency !== "transparent");
}

/** The server's overlap check before saving: the same rule as the table, never the event itself. */
export function overlapsShownEvent(events: readonly any[], eventId: string, start: Date, end: Date): boolean {
  const range = { start: start.getTime(), end: end.getTime() };
  return shownBusyOf(shapedOf(events)).some((o) => o.item.event.id !== eventId && overlaps(range, o.item));
}

export function buildImportView(input: ImportViewInput): ImportView {
  const shaped = shapedOf(input.events);
  const shownBusy = shownBusyOf(shaped);

  const rows: ImportViewRow[] = shaped.map(({ item, title, hidden }) => {
    const id: string = item.event.id;
    const already = input.linkedEventIds.has(id);
    return {
      eventId: id,
      start: new Date(item.start).toISOString(),
      end: new Date(item.end).toISOString(),
      durationMinutes: Math.max(0, Math.round((item.end - item.start) / 60_000)),
      updated: typeof item.event.updated === "string" ? item.event.updated : "",
      title: typeof item.event.summary === "string" ? item.event.summary : "",
      notes: typeof item.event.description === "string" ? item.event.description : "",
      colorId: typeof item.event.colorId === "string" ? item.event.colorId : null,
      seriesId: typeof item.event.recurringEventId === "string" ? item.event.recurringEventId : null,
      isPast: item.end <= input.now.getTime(),
      prefill: {
        name: title.name,
        phone: prefillPhone(title.phoneDigits, input.defaultDial),
        phoneAmbiguous: title.phoneAmbiguous,
      },
      already,
      hidden,
      importable: !item.allDay && !already && item.end > item.start,
      overlapApp: !item.allDay && input.appBusy.some((b) => b.externalEventId !== id && overlaps(item, b)),
      overlapCalendar: !item.allDay && shownBusy.some((o) => o.item.event.id !== id && overlaps(item, o.item)),
    };
  });

  return { rows, series: seriesOf(rows), colors: colorsOf(rows) };
}
