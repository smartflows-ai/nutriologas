// src/lib/recreate-event-offer.ts
// Ticket #245, D6 and D8: when the agenda offers "Crear el evento de nuevo". A visit made in the app whose Google event
// is gone (D6), or an imported visit that is alive and has no event (D8). The server decides again, so this only
// decides what to show. Pure and client-safe.
import { isImported } from "@/lib/calendar-import-rule";
import type { NativeMismatch } from "@/lib/native-calendar-mismatch";

const OFFERED_STATUSES = ["PENDING", "CONFIRMED"];

export interface OfferVisit {
  readonly source?: string;
  readonly bookingChannel?: string | null;
  readonly status: string;
  readonly appointmentDate: string;
  readonly deletedAt?: string | null;
  readonly externalEventId?: string | null;
  readonly calendarMismatch?: NativeMismatch;
}

/** The button shows to someone who can move visits, with Google connected, for a live visit still to come that is booked or confirmed. */
export function recreateEventOffered(visit: OfferVisit, canEdit: boolean, googleConnected: boolean, now: Date): boolean {
  // Only Google is in scope (D4): with Outlook, none, or the account not read yet, no button.
  if (!canEdit || !googleConnected || visit.source !== "native" || visit.deletedAt) return false;
  if (!OFFERED_STATUSES.includes(visit.status) || new Date(visit.appointmentDate).getTime() <= now.getTime()) return false;
  // D8: imported, alive, and with no event link at all. With a link its case is the "No coincide" warning.
  if (isImported(visit)) return !visit.externalEventId;
  // D6: made in the app, its event is gone from the main calendar.
  return visit.calendarMismatch?.kind === "absent";
}
