// src/lib/calendar-import-rule.ts
// Ticket #189 part 1: a visit imported from the business's Google Calendar is a copy of an event the business owns.
// The app never creates that event (owner, 28-nov: "no quiero que google calendar se toque"), except when a person presses
// "Crear el evento de nuevo" on a live imported visit that has none (#245 D8, owner 20-dic). Other exceptions decided
// later: cancel deletes or paints it per the business's setting (P12, 18-dic), and moving the visit moves its time
// (plan importadas-mover-google part 1 v14, owner 19-dic; calendar-import-move.ts). The calendar rules (owner, 30-nov:
// "manda el calendario"): the event is hidden only while it is the exact double of a live imported visit; any other
// event holds its hour and shows. Pure rules: no database, no network.
import type { AppProvider, Prisma } from "@prisma/client";
import { reminderSendAt } from "@/lib/reminders";

/** Same key as `linkKey` in calendar-sync.ts (that file reads the database, so it is not imported here). */
function linkKey(provider: AppProvider, eventId: string): string {
  return `${provider}:${eventId}`;
}

export const IMPORT_CHANNEL = "IMPORT" as const;
/** Consent recorded for imported visits: the business declares the patient agreed (decision of 26-nov). */
export const BUSINESS_IMPORT_CONSENT = "BUSINESS_IMPORT" as const;

export function isImported(visit: { readonly bookingChannel?: string | null }): boolean {
  return visit.bookingChannel === IMPORT_CHANNEL;
}

/**
 * Visits that are not imported, null-safe. `NOT: { bookingChannel: "IMPORT" }` would also drop the rows whose
 * channel is null (older visits), because SQL compares NULL as unknown.
 */
export const NOT_IMPORTED = {
  OR: [{ bookingChannel: null }, { bookingChannel: { not: IMPORT_CHANNEL } }],
} as const satisfies Prisma.AppointmentWhereInput;

/** What a soft delete clears on the visit: an imported visit keeps its link, so a re-import says "already there". */
export function linkClearOnDelete(visit: { readonly bookingChannel?: string | null }) {
  return isImported(visit) ? {} : { externalProvider: null, externalEventId: null };
}

/** The visit as stored when it was imported. */
export interface ImportedVisitTimes {
  readonly createdAt: Date;
  readonly appointmentDate: Date;
  readonly durationMinutes: number;
}

/** One stored imported visit and the event it copies. */
export interface ImportLink extends ImportedVisitTimes {
  /** The visit's id (#225: the agenda sends a mismatched event with its visit). */
  readonly id?: string;
  readonly externalProvider: AppProvider | null;
  readonly externalEventId: string | null;
  readonly status: string;
  readonly deletedAt: Date | null;
}

function instantOf(value: unknown): number | null {
  if (typeof value !== "string" || !value) return null;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : at;
}

function eventStart(event: any): number | null {
  return instantOf(event?.start?.dateTime ?? event?.start?.date);
}

function eventEnd(event: any): number | null {
  return instantOf(event?.end?.dateTime ?? event?.end?.date);
}

/**
 * Drift: the event was changed in Google after the visit was imported, and the change matters (cancelled, or a
 * different start or end than the visit). A title or color change is not drift. No usable `updated` is not drift.
 */
export function hasDrifted(visit: ImportedVisitTimes, event: any): boolean {
  const updated = instantOf(event?.updated);
  if (updated === null || updated <= visit.createdAt.getTime()) return false;
  if (event?.status === "cancelled") return true;
  const visitEnd = visit.appointmentDate.getTime() + visit.durationMinutes * 60_000;
  return eventStart(event) !== visit.appointmentDate.getTime() || eventEnd(event) !== visitEnd;
}

function importLinkIndex(provider: AppProvider, links: readonly ImportLink[]): Map<string, ImportLink> {
  return new Map(
    links.flatMap((link) =>
      link.externalProvider === provider && link.externalEventId ? [[link.externalEventId, link] as const] : []
    )
  );
}

/**
 * The event is the same visit, already shown and holding its hour as a native row: the visit is live (not deleted,
 * not cancelled; attended or no-show at that hour still count) and has the event's exact start and end.
 */
function isExactDouble(link: ImportLink, event: any): boolean {
  if (link.deletedAt !== null || link.status === "CANCELLED" || event?.status === "cancelled") return false;
  const end = link.appointmentDate.getTime() + link.durationMinutes * 60_000;
  return eventStart(event) === link.appointmentDate.getTime() && eventEnd(event) === end;
}

function importEventKeys(
  provider: AppProvider,
  events: readonly any[],
  links: readonly ImportLink[],
  keep: (link: ImportLink, event: any) => boolean
): Set<string> {
  const index = importLinkIndex(provider, links);
  return new Set(
    events.flatMap((event) => {
      const link = typeof event?.id === "string" ? index.get(event.id) : undefined;
      return link && keep(link, event) ? [linkKey(provider, event.id)] : [];
    })
  );
}

/** Keys of the events that are the exact double of a live imported visit: hidden from the agenda and busy times. */
export function hiddenImportEvents(provider: AppProvider, events: readonly any[], links: readonly ImportLink[]): Set<string> {
  return importEventKeys(provider, events, links, isExactDouble);
}

/** Keys of every event an imported visit links, double or not. Not a double: shown, even though a visit links it. */
export function linkedImportEvents(provider: AppProvider, events: readonly any[], links: readonly ImportLink[]): Set<string> {
  return importEventKeys(provider, events, links, () => true);
}

/** Keys of the imported events changed in Google after the import (a mark for the agenda and part 2's warning). */
export function driftedImportEvents(provider: AppProvider, events: readonly any[], links: readonly ImportLink[]): Set<string> {
  return importEventKeys(provider, events, links, hasDrifted);
}

/**
 * Keys of the events a live imported visit links at another time (owner, Q28 of plan v14): the move did not reach the
 * calendar, or the event was changed there. The agenda labels them "No coincide con la cita". A deleted or cancelled
 * visit, or an event cancelled in Google, gets no label.
 */
export function mismatchedImportEvents(provider: AppProvider, events: readonly any[], links: readonly ImportLink[]): Set<string> {
  return importEventKeys(
    provider,
    events,
    links,
    (link, event) => link.deletedAt === null && link.status !== "CANCELLED" && event?.status !== "cancelled" && !isExactDouble(link, event)
  );
}

/**
 * The reminder mark of an imported PAST visit: its reminder moment already passed, so it enters marked as sent.
 * A visit to come is never marked at import (#219): the reminder job sends nothing to one imported after its
 * reminder moment (`isImportedLate`), so `reminderSentAt` keeps meaning "a message went out".
 */
export function importReminderSentAt(start: Date, now: Date, leadMinutes: number): Date | null {
  return reminderSendAt(start, leadMinutes).getTime() <= now.getTime() ? now : null;
}

/**
 * Imported after its reminder moment (#219, D2): it gets no message and is never marked as sent. Measured with the
 * business's lead time of today, not the one at import (known limit: raising the lead later turns an imported visit
 * into a late one, which then shows in Confirmations as "no message sent").
 */
export function isImportedLate(
  visit: { readonly bookingChannel?: string | null; readonly createdAt: Date; readonly appointmentDate: Date },
  leadMinutes: number
): boolean {
  return isImported(visit) && visit.createdAt.getTime() > reminderSendAt(visit.appointmentDate, leadMinutes).getTime();
}

export type CalendarState = "synced" | "not_synced" | "imported";

/** What the panel says about the calendar after a change: an imported visit is never written to the calendar. */
export function calendarStateOf(
  visit: { readonly bookingChannel?: string | null; readonly externalEventId: string | null },
  hasCalendar: boolean
): CalendarState {
  if (isImported(visit)) return "imported";
  return visit.externalEventId || !hasCalendar ? "synced" : "not_synced";
}

/**
 * Customers for the "new customers" counts: people whose live visits are all imported are left out (they were
 * already the business's patients). Deleted visits do not count either way. Limit: a person imported first who
 * books later counts again, on the date they were imported (their account's creation date).
 */
export function newCustomersWhere(tenantId: string, createdAt?: Prisma.DateTimeFilter): Prisma.UserWhereInput {
  return {
    tenantId,
    role: "CUSTOMER",
    ...(createdAt ? { createdAt } : {}),
    NOT: {
      appointments: {
        some: { deletedAt: null },
        every: { OR: [{ deletedAt: { not: null } }, { bookingChannel: IMPORT_CHANNEL }] },
      },
    },
  };
}
