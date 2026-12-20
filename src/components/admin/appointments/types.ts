// src/components/admin/appointments/types.ts
// Shapes the /admin/citas screen receives from /api/appointments and its helpers (ticket #103).
import type { PriceMode } from "@/lib/price-display";
import type { CalendarEventStatus } from "@/lib/agenda-calendar-rows";

export type VisitStatus = "PENDING" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
export type VisitModality = "IN_PERSON" | "ONLINE";

/** One delete or restore of a visit: who and when (appointment_trail). */
export interface TrailEntry {
  readonly action: "DELETED" | "RESTORED";
  readonly at: string;
  readonly by: string | null;
}

export interface AppointmentItem {
  id: string;
  source?: "native" | "google" | "microsoft";
  tenantId: string;
  userId?: string;
  productId?: string;
  customerName?: string | null;
  customerPhone?: string | null;
  appointmentDate: string;
  durationMinutes: number;
  notes: string | null;
  internalNotes?: string | null;
  /** A visit's status, or for a calendar event that is not a visit only "in your calendar" / "cancelled there" (#210). */
  status: VisitStatus | CalendarEventStatus;
  createdAt: string;
  htmlLink?: string;
  product?: {
    id: string;
    name: string;
    price: number;
    priceMode?: PriceMode | null;
    durationMinutes: number | null;
    category: string | null;
    /** Shared space the service is served in, if any (shared spaces, phase 1). */
    resources?: { resource: { name: string } }[];
  };
  customerEmail?: string | null;
  customerAge?: number | null;
  /** Adult who comes with a minor (#177). */
  companionName?: string | null;
  /** No age and the business has a minors policy: the card shows "edad sin registrar" (#177). */
  ageUnknown?: boolean;
  referredByKey?: string | null;
  referredByName?: string | null;
  modality?: VisitModality | null;
  meetUrl?: string | null;
  user?: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
  };
  pet?: { name: string } | null;
  reminderSentAt?: string | null;
  /** Confirmation facts (src/lib/confirmation-state.ts). */
  customerConfirmedAt?: string | null;
  confirmationRequestedAt?: string | null;
  autoReleasedAt?: string | null;
  reminderAttempts?: number;
  /** WhatsApp permission of the visit's patient (holes 4 and 5). */
  whatsappPermission?: "YES" | "NONE" | "OPTED_OUT";
  /** WHATSAPP, WEB, PANEL or IMPORT (brought in from the business's calendar, #189). */
  bookingChannel?: string | null;
  /** The linked calendar event; an imported visit without one lost it on a cancel (P12) or in Google (plan v14). */
  externalEventId?: string | null;
  /** A calendar event that a live imported visit links at another time: "No coincide con la cita" (plan v14, Q28). */
  importMismatch?: boolean;
  /** Only in the "Eliminadas" list. */
  deletedAt?: string | null;
  trail?: TrailEntry[];
}

/** A free time offered when the chosen one is taken (D10). `iso` is ready to send back as appointmentDate. */
export interface FreeSlot {
  readonly date: string;
  readonly time: string;
  readonly iso: string;
}

/** A bookable service for the "Nueva cita" form (no price). */
export interface ServiceOption {
  readonly id: string;
  readonly name: string;
  readonly durationMinutes: number;
  readonly modalityMode: VisitModality | "ASK";
  readonly modalities: readonly VisitModality[];
}
