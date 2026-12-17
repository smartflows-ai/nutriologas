// src/lib/thanks-message.ts
// The thanks message sent when a visit is marked "Atendida" (plan customer-messages): when it goes out and when not.
// Pure, no I/O: the route loads the facts and sends. It thanks the patient and invites them to book again, so it is
// sent as a notice of the visit (TRANSACTIONAL) under the same consent, opt-out and quiet-hours rules as the others.

/** Only a visit marked attended within this long after it ended gets the message: no "thanks" from last week. */
export const THANKS_WINDOW_MS = 24 * 60 * 60 * 1000;

/** The length a visit without a stored duration counts for (the one constant of the product). */
const FALLBACK_MINUTES = 30;

export interface ThanksInput {
  /** The business turned the message on (Tenant.completionMessageEnabled). */
  enabled: boolean;
  /** The status before and after the change. */
  from: string;
  to: string;
  phone: string | null | undefined;
  appointmentDate: Date;
  durationMinutes: number | null | undefined;
  now: Date;
  /** The patient already has another active visit to come: they already booked. */
  hasFutureVisit: boolean;
}

export type ThanksSkip = "disabled" | "not_attended" | "not_from_active" | "no_phone" | "too_late" | "not_started" | "has_future_visit";
export type ThanksDecision = { send: true } | { send: false; reason: ThanksSkip };

const ACTIVE = ["PENDING", "CONFIRMED"];

export function thanksDecision(input: ThanksInput): ThanksDecision {
  if (!input.enabled) return { send: false, reason: "disabled" };
  if (input.to !== "COMPLETED") return { send: false, reason: "not_attended" };
  // From attended, cancelled or no-show it is a correction or a reopened visit, never the visit that just happened.
  if (!ACTIVE.includes(input.from)) return { send: false, reason: "not_from_active" };
  if (!input.phone?.trim()) return { send: false, reason: "no_phone" };
  // Marked attended before the visit begins (a slip or a pre-filled agenda): nothing to thank for yet.
  if (input.now.getTime() < input.appointmentDate.getTime()) return { send: false, reason: "not_started" };
  const minutes = input.durationMinutes && input.durationMinutes > 0 ? input.durationMinutes : FALLBACK_MINUTES;
  const endedAt = input.appointmentDate.getTime() + minutes * 60_000;
  if (input.now.getTime() - endedAt > THANKS_WINDOW_MS) return { send: false, reason: "too_late" };
  if (input.hasFutureVisit) return { send: false, reason: "has_future_visit" };
  return { send: true };
}
