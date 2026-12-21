// src/components/admin/appointments/types.ts
// Shapes the /admin/citas screen receives from /api/appointments and its helpers (ticket #103).
import type { PriceMode } from "@/lib/price-display";
import type { CalendarEventStatus } from "@/lib/agenda-calendar-rows";
import type { DragNotices } from "@/lib/agenda-drag";
import type { NativeMismatch } from "@/lib/native-calendar-mismatch";

export type VisitStatus = "PENDING" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
export type VisitModality = "IN_PERSON" | "ONLINE";

/** One delete or restore of a visit: who and when (appointment_trail). */
export interface TrailEntry {
  readonly action: "DELETED" | "RESTORED";
  readonly at: string;
  readonly by: string | null;
}

/** A visit's own color, read from its Google event (plan color-de-cita), and the colors the panel offers. */
export interface CalendarColorView {
  colorId: string | null;
  /** "panel": chosen in the app; "hand": painted in Google; null: no own color. */
  by: "panel" | "hand" | null;
  choices: readonly string[];
}

export interface AppointmentItem {
  /** Present when the visit's Google event was read (plan color-de-cita). */
  calendarColor?: CalendarColorView;
  id: string;
  source?: "native" | "google" | "microsoft";
  tenantId: string;
  userId?: string;
  productId?: string;
  customerName?: string | null;
  customerPhone?: string | null;
  // The patient's chat in the app's WhatsApp panel (#245 D10); null or absent when the phone opens WhatsApp Web.
  waChatId?: string | null;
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
  /** #247: a birth year said instead of an age; the card shows it as it was given. */
  customerBirthYear?: number | null;
  /** How the age is shown on the card, counted by the server with the business's today (#247). */
  ageDisplay?: import("@/lib/age-account").AgeDisplay | null;
  /** Adult who comes with a minor (#177). */
  companionName?: string | null;
  /** No age and the business has a minors policy: the card shows "edad sin registrar" (#177). */
  ageUnknown?: boolean;
  /** The visit's age counted today (lowest it can mean); null with no data (#247). */
  safeAge?: number | null;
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
  /** What the calendar's question before a drag or a stretch may promise (#225); visits only. */
  dragNotices?: DragNotices;
  /** The question "¿Cancelar la cita?" says the patient will be told by WhatsApp (#225, cancelNoticeOf). */
  cancelNotice?: boolean;
  /** WHATSAPP, WEB, PANEL or IMPORT (brought in from the business's calendar, #189). */
  bookingChannel?: string | null;
  /** The linked calendar event; an imported visit without one lost it on a cancel (P12) or in Google (plan v14). */
  externalEventId?: string | null;
  /** A visit made in the app whose Google event is no longer the visit: moved, all day or gone (#245). */
  calendarMismatch?: NativeMismatch;
  /** A calendar event that a live imported visit links at another time: "No coincide con la cita" (plan v14, Q28). */
  importMismatch?: boolean;
  /** On a mismatched event (#225): its visit, as the list sends any visit, for "Usar la hora de tu calendario". */
  importVisit?: AppointmentItem;
  /** On a mismatched event (#225): its real end (durationMinutes is rounded up to 15 for the list). */
  importEventEnd?: string;
  /** An all-day calendar event's own dates, end exclusive (#225): painted in the calendar's all-day row. */
  allDay?: { start: string; endExclusive: string };
  /** A Google event on the main calendar, the one the import reads (#225 "Importar"). */
  onPrimary?: boolean;
  /** A calendar event an imported visit links (#189): it cannot be imported again. */
  importLinked?: boolean;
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
