// src/lib/confirmation-queue.ts
// Ticket #219: the visits of the Confirmations tab and what each row may do. Pure rules: no database, no network.
// - A visit that is not imported is listed while it waits (AWAITING_CONFIRMATION): request sent, nobody confirmed, not
//   released. It shows its deadline and may be released now.
// - An imported visit is never cancelled by the app (D1). It is listed once a message went out, or when it was
//   imported after its reminder moment and so got no message (D2). "Liberar ahora" sends the text "cancelled for lack
//   of confirmation", so it is offered only when the patient got a message AND the business asks to confirm (arch,
//   8-dic; `confirmationRequired` of today, an accepted approximation if the setting changed after the send).
import { releasesAtDeadline } from "@/lib/notice-switches";
import { expiredWhilePaused } from "@/lib/reminder-pause";
import type { AppointmentStatus, Prisma } from "@prisma/client";
import { AWAITING_CONFIRMATION, effectiveTiming } from "@/lib/reminders";
import { IMPORT_CHANNEL, isImported, isImportedLate } from "@/lib/calendar-import-rule";

/** Imported, active, not confirmed, not released, and no message went out. `queueEntry` keeps the late ones only. */
export const IMPORTED_NOT_MESSAGED = {
  status: { in: ["PENDING", "CONFIRMED"] as AppointmentStatus[] },
  bookingChannel: IMPORT_CHANNEL,
  confirmationRequestedAt: null,
  customerConfirmedAt: null,
  autoReleasedAt: null,
} as const satisfies Prisma.AppointmentWhereInput;

/** Database filter of the tab: today's rule plus the imported visits with no message. Each row then goes through queueEntry. */
export const CONFIRMATION_QUEUE: { readonly OR: Prisma.AppointmentWhereInput[] } = {
  OR: [AWAITING_CONFIRMATION, IMPORTED_NOT_MESSAGED],
};

/**
 * What the row says instead of, or next to, the deadline:
 * - deadline: a visit that is not imported (released at its deadline if nobody confirms).
 * - no_deadline: asked without a deadline (the team asked by hand); it does not cancel by itself.
 * - imported_asked: imported, its reminder asked to confirm; it does not cancel by itself.
 * - imported_plain: imported, it got the plain reminder (the business does not ask to confirm).
 * - imported_no_message: imported after its reminder moment; no message was sent.
 * - expired_while_paused: the deadline passed while the reminders were off; the job does not release it (team decides).
 */
export type QueueNote = "no_deadline" | "deadline" | "imported_asked" | "imported_plain" | "imported_no_message" | "expired_while_paused";

export interface QueueEntry {
  readonly imported: boolean;
  readonly note: QueueNote;
  readonly canRelease: boolean;
}

export interface QueueVisit {
  readonly bookingChannel?: string | null;
  readonly reminderSentAt: Date | null;
  readonly confirmationRequestedAt: Date | null;
  readonly confirmationDeadlineAt: Date | null;
  readonly createdAt: Date;
  readonly appointmentDate: Date;
}

export interface QueueTenant {
  readonly reminderLeadMinutes: number;
  /** prisma/sql/48; missing: never saved (effectiveTiming). */
  readonly confirmationLeadMinutes?: number | null;
  readonly confirmationRequired: boolean;
  /** Release at the deadline (Tenant.autoReleaseEnabled). Missing counts as on. */
  readonly autoReleaseEnabled?: boolean;
  /** When the reminders were turned back on (prisma/sql/43). */
  readonly remindersResumedAt?: Date | null;
}

/** The deadline the row shows: only when the app will really release at it (never a stale one). */
export function deadlineShown(entry: QueueEntry, visit: Pick<QueueVisit, "confirmationDeadlineAt">): Date | null {
  return entry.note === "deadline" ? visit.confirmationDeadlineAt : null;
}

/** The row of a visit that passed CONFIRMATION_QUEUE, or null when it does not belong in the tab. */
export function queueEntry(visit: QueueVisit, tenant: QueueTenant): QueueEntry | null {
  const asked = visit.confirmationRequestedAt !== null;
  if (!isImported(visit)) {
    if (!asked) return null;
    // The deadline passed while the reminders were off: the job never releases it, the team decides (manual release stays).
    if (releasesAtDeadline(tenant) && expiredWhilePaused(visit.confirmationDeadlineAt, tenant.remindersResumedAt)) {
      return { imported: false, note: "expired_while_paused", canRelease: tenant.confirmationRequired };
    }
    // A deadline stated earlier does not release anything once the business turned the release off: the row says so.
    // Releasing needs the confirmation on, also by hand: with it off nothing is released, not even "Liberar ahora".
    return {
      imported: false,
      note: visit.confirmationDeadlineAt && releasesAtDeadline(tenant) ? "deadline" : "no_deadline",
      canRelease: tenant.confirmationRequired,
    };
  }
  if (asked) return { imported: true, note: "imported_asked", canRelease: tenant.confirmationRequired };
  if (visit.reminderSentAt !== null) return { imported: true, note: "imported_plain", canRelease: false };
  // Not sent yet: listed only when no message will come (imported after its reminder moment).
  return isImportedLate(visit, effectiveTiming(tenant).reminderLeadMinutes) ? { imported: true, note: "imported_no_message", canRelease: false } : null;
}
