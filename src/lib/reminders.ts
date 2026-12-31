// src/lib/reminders.ts
// Pure scheduling rules for appointment confirmation, reminders and auto-release. No I/O.
// Two messages: the request to confirm, at the business's request time, and later the reminder. The visit is released
// `deadlineMinutes` before it when the customer was told so and has not answered.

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

/** A request and a reminder closer than this would reach the customer as two messages in a row. */
export const MIN_MESSAGE_GAP_MINUTES = 30;

const DEFAULT_REMINDER_AFTER_SPLIT = 120;
const MAX_CONFIRMATION_LEAD = 10080;

export interface TimingFacts {
  confirmationRequired: boolean;
  /** When the request to confirm goes out. Null or missing: the business never saved it (prisma/sql/48). */
  confirmationLeadMinutes?: number | null;
  reminderLeadMinutes: number;
}

/**
 * The two times of a business. One that asked to confirm before the messages were split has no request time saved: its
 * request keeps the time of its single message and the reminder moves 2 hours before the visit, or to half of that time
 * (in steps of 30 minutes) when the request goes out less than 4 hours before.
 */
export function effectiveTiming(t: TimingFacts): { confirmationLeadMinutes: number; reminderLeadMinutes: number } {
  if (t.confirmationLeadMinutes != null) {
    return { confirmationLeadMinutes: t.confirmationLeadMinutes, reminderLeadMinutes: t.reminderLeadMinutes };
  }
  if (!t.confirmationRequired) {
    return {
      confirmationLeadMinutes: Math.min(t.reminderLeadMinutes + 1440, MAX_CONFIRMATION_LEAD),
      reminderLeadMinutes: t.reminderLeadMinutes,
    };
  }
  const half = Math.max(30, Math.floor(t.reminderLeadMinutes / 60) * 30);
  return {
    confirmationLeadMinutes: t.reminderLeadMinutes,
    reminderLeadMinutes: t.reminderLeadMinutes >= 2 * DEFAULT_REMINDER_AFTER_SPLIT ? DEFAULT_REMINDER_AFTER_SPLIT : half,
  };
}

export interface VisitPlan {
  /** When the request to confirm is due; null when this visit is not asked. */
  askAt: Date | null;
  /** The deadline after which an unanswered request releases the visit; null when it releases nothing. */
  releaseAt: Date | null;
  /** When the reminder is due; null when this visit is not reminded. */
  remindAt: Date | null;
}

/**
 * What a visit gets and when.
 * - Request: `askLeadMinutes` before the visit, or at once when the visit was booked (or moved) after that moment. It
 *   needs MIN_ANSWER_MINUTES to answer: before the deadline with the release on, before the visit with it off.
 * - Reminder: `reminderLeadMinutes` before the visit. A visit booked after that moment is not reminded.
 */
export function planVisit(input: {
  apptStart: Date;
  createdAt: Date;
  askLeadMinutes: number;
  reminderLeadMinutes: number;
  deadlineMinutes: number;
  confirmationRequired: boolean;
  /** The business sends the reminder (default true). */
  reminderEnabled?: boolean;
  /** Release at the deadline (default true). */
  autoRelease?: boolean;
}): VisitPlan {
  const releases = input.confirmationRequired && input.autoRelease !== false;
  const askMoment = reminderSendAt(input.apptStart, input.askLeadMinutes);
  const askAt = input.createdAt > askMoment ? input.createdAt : askMoment;
  const answerBy = releases ? releaseAt(input.apptStart, input.deadlineMinutes) : input.apptStart;
  const asks = input.confirmationRequired && answerBy.getTime() - askAt.getTime() >= MIN_ANSWER_MINUTES * MINUTE_MS;
  const remindMoment = reminderSendAt(input.apptStart, input.reminderLeadMinutes);
  return {
    askAt: asks ? askAt : null,
    releaseAt: asks && releases ? answerBy : null,
    remindAt: input.reminderEnabled === false || input.createdAt > remindMoment ? null : remindMoment,
  };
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
