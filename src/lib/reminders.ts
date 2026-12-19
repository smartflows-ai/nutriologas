// src/lib/reminders.ts
// Pure scheduling rules for appointment reminders and auto-release. No I/O.
// The reminder goes out `leadMinutes` before the visit, and the visit is released `deadlineMinutes` before it
// when the customer has not answered SI. The time between the two is the customer's window to confirm.

import type { AppointmentStatus } from "@prisma/client";

const MINUTE_MS = 60 * 1000;

/** Shortest window (minutes) in which a customer can realistically answer. Shorter windows count as confirmed. */
export const MIN_ANSWER_MINUTES = 30;

/** Instant when the visit is released if the customer did not confirm. */
export function releaseAt(apptStart: Date, deadlineMinutes: number): Date {
  return new Date(apptStart.getTime() - deadlineMinutes * MINUTE_MS);
}

/** Instant when the reminder is due: `leadMinutes` before the visit. Exact time, even at night. */
export function reminderSendAt(apptStart: Date, leadMinutes: number): Date {
  return new Date(apptStart.getTime() - leadMinutes * MINUTE_MS);
}

export interface ReminderPlan {
  /** Send the reminder with the confirmation request. */
  requestConfirmation: boolean;
  /** Send a plain reminder (no confirmation request, no release). */
  sendPlain: boolean;
  /** Time when the reminder is due. */
  sendAt: Date;
  /** Deadline after which the visit is released; null when no confirmation is requested. */
  releaseAt: Date | null;
}

/**
 * Decides what a visit gets.
 * - Confirmation on and the window (send to release) is at least MIN_ANSWER_MINUTES: request confirmation,
 *   release at the deadline if the customer does not answer SI.
 * - A visit booked after its reminder moment is due at once (its send time is the booking time).
 * - A visit booked late with no usable window counts as confirmed: nothing is sent, nothing is released.
 * - Otherwise, not booked late and at least MIN_ANSWER_MINUTES before the visit: plain reminder, no release.
 */
export function planReminder(input: {
  apptStart: Date;
  createdAt: Date;
  leadMinutes: number;
  deadlineMinutes: number;
  confirmationRequired: boolean;
  /** Release at the deadline (default true). Off: the request has no deadline, so no answer window is needed. */
  autoRelease?: boolean;
}): ReminderPlan {
  const scheduled = reminderSendAt(input.apptStart, input.leadMinutes);
  const bookedLate = input.createdAt.getTime() > scheduled.getTime();
  const sendAt = bookedLate ? input.createdAt : scheduled;
  const deadline = releaseAt(input.apptStart, input.deadlineMinutes);
  const windowMs = deadline.getTime() - sendAt.getTime();

  const timeLeftMs = input.apptStart.getTime() - sendAt.getTime();
  // With the release off the request states no deadline: it only needs time before the visit, not an answer window.
  if (input.confirmationRequired && input.autoRelease === false && timeLeftMs >= MIN_ANSWER_MINUTES * MINUTE_MS) {
    return { requestConfirmation: true, sendPlain: false, sendAt, releaseAt: null };
  }
  if (input.confirmationRequired && input.autoRelease !== false && windowMs >= MIN_ANSWER_MINUTES * MINUTE_MS) {
    return { requestConfirmation: true, sendPlain: false, sendAt, releaseAt: deadline };
  }

  // No usable window (or confirmation off). A visit just booked late is never reminded.
  if (bookedLate) return { requestConfirmation: false, sendPlain: false, sendAt, releaseAt: null };

  const sendPlain = timeLeftMs >= MIN_ANSWER_MINUTES * MINUTE_MS;
  return { requestConfirmation: false, sendPlain, sendAt, releaseAt: null };
}

/**
 * Prisma filter for "waiting for the customer's confirmation": active visit, a request went out, nobody confirmed yet
 * (the same rule as confirmationState in src/lib/confirmation-state.ts).
 * customerConfirmedAt is the only mark of a real confirmation (SI reply, Confirmations tab, Confirmar in Citas).
 * CONFIRMED stays in the list on purpose: the bot creates its bookings CONFIRMED before the customer confirms.
 * The statuses are the active ones (ACTIVE_APPOINTMENT_STATUSES in src/lib/bot.ts, which this pure file cannot import).
 */
export const AWAITING_CONFIRMATION = {
  status: { in: ["PENDING", "CONFIRMED"] as AppointmentStatus[] },
  confirmationRequestedAt: { not: null },
  customerConfirmedAt: null,
  autoReleasedAt: null,
} as const;
