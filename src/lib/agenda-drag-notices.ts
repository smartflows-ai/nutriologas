// src/lib/agenda-drag-notices.ts
// Ticket #225 part 3: per visit, what the question before a drag or a stretch may promise (agenda-drag.ts). Computed
// on the server for the range read, from the stored facts, so the browser never guesses them.
import { isImported } from "@/lib/calendar-import-rule";
import { isSyntheticEmail } from "@/lib/patient-intake";
import type { DragNotices } from "@/lib/agenda-drag";

export interface NoticeFacts {
  readonly customerPhone?: string | null;
  /** The stored email of the visit (not the login account's): the one the calendar event invited. */
  readonly customerEmail?: string | null;
  readonly externalProvider?: string | null;
  readonly externalEventId?: string | null;
  readonly bookingChannel?: string | null;
}

/** Server side: computed per visit for the range read, from the stored facts. */
export function dragNoticesOf(visit: NoticeFacts, permission: string, movedNoticeOn: boolean): DragNotices {
  const whatsapp = Boolean(visit.customerPhone) && movedNoticeOn && permission !== "OPTED_OUT";
  const linked = Boolean(visit.externalProvider && visit.externalEventId) && !isImported(visit);
  const email = visit.customerEmail?.trim() || null;
  return { whatsapp, calendarGuest: linked && email && !isSyntheticEmail(email) ? email : null };
}

/**
 * Whether the question "¿Cancelar la cita?" may say that the patient will be told by WhatsApp (#225, owner
 * 2026-12-20). The same rule as notifyCancelledFromPanel: a phone and the business's cancellation switch (not the
 * switch for moves); a patient who asked not to receive messages is never written to.
 */
export function cancelNoticeOf(visit: Pick<NoticeFacts, "customerPhone">, permission: string, cancelledNoticeOn: boolean): boolean {
  return Boolean(visit.customerPhone) && cancelledNoticeOn && permission !== "OPTED_OUT";
}
