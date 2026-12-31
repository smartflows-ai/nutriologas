// src/lib/confirmation-state.ts
// The one place that answers "is this visit confirmed?". Pure: no database, no network.
// Three stored facts decide it, never `status` (the bot books CONFIRMED before anyone answers) and never
// `reminderSentAt` (a plain reminder also sets it).
import { clinicTimeOf } from "@/lib/clinic-time";
import { DEFAULT_QUIET_END_MIN, DEFAULT_QUIET_START_MIN, isWithinQuietHours, minutesOfDay } from "@/lib/wa-pacing";
import { releaseAt } from "@/lib/reminders";
import { releasesAtDeadline } from "@/lib/notice-switches";

export type ConfirmationState = "confirmed" | "waiting" | "not_asked" | "released";

export interface ConfirmationFacts {
  readonly customerConfirmedAt: Date | string | null | undefined;
  readonly confirmationRequestedAt: Date | string | null | undefined;
  readonly autoReleasedAt: Date | string | null | undefined;
}

export function confirmationState(visit: ConfirmationFacts): ConfirmationState {
  if (visit.customerConfirmedAt) return "confirmed";
  if (visit.autoReleasedAt) return "released";
  return visit.confirmationRequestedAt ? "waiting" : "not_asked";
}

/**
 * The status a screen shows and counts for a stored visit: an active one reads CONFIRMED only with a real
 * confirmation. Without the fact (`undefined`) the stored status stays.
 */
export function shownStatusOf<S extends string>(visit: { status: S; customerConfirmedAt?: Date | string | null }): S | "PENDING" | "CONFIRMED" {
  const active = visit.status === "PENDING" || visit.status === "CONFIRMED";
  if (!active || visit.customerConfirmedAt === undefined) return visit.status;
  return visit.customerConfirmedAt ? "CONFIRMED" : "PENDING";
}

/**
 * Least time the customer must have, outside the quiet hours, for a deadline to be stated. It is the shortest window of
 * the settings (30 minutes) minus one run of the reminder job (15): a job on time must not lose the request.
 */
export const MIN_REAL_ANSWER_MINUTES = 15;

const MINUTE_MS = 60_000;

/** The deadline to state in a request sent now, or null when the customer could not answer in time. */
export function answerDeadline(input: {
  now: Date;
  releaseAt: Date;
  timeZone: string;
  quietStartMin: number;
  quietEndMin: number;
}): Date | null {
  let awake = 0;
  for (let t = input.now.getTime(); t + MINUTE_MS <= input.releaseAt.getTime(); t += MINUTE_MS) {
    const local = minutesOfDay(clinicTimeOf(new Date(t), input.timeZone));
    if (!isWithinQuietHours(local, input.quietStartMin, input.quietEndMin)) awake += 1;
    if (awake >= MIN_REAL_ANSWER_MINUTES) return input.releaseAt;
  }
  return null;
}

/**
 * The deadline a request to confirm states, for the job and the button alike: only when the visit really can be
 * released. Never for an imported visit, with the release off, or when the customer could not answer in time.
 */
export function askDeadline(input: {
  settings: {
    confirmationRequired: boolean;
    autoReleaseEnabled?: boolean | null;
    confirmationDeadlineMinutes: number;
    timeZone: string;
    quietHoursStartMin?: number | null;
    quietHoursEndMin?: number | null;
  };
  appointmentDate: Date;
  now: Date;
  imported: boolean;
}): Date | null {
  const t = input.settings;
  if (input.imported || !releasesAtDeadline(t)) return null;
  return answerDeadline({
    now: input.now,
    releaseAt: releaseAt(input.appointmentDate, t.confirmationDeadlineMinutes),
    timeZone: t.timeZone,
    quietStartMin: t.quietHoursStartMin ?? DEFAULT_QUIET_START_MIN,
    quietEndMin: t.quietHoursEndMin ?? DEFAULT_QUIET_END_MIN,
  });
}

/**
 * Idempotency key of a message about one time of a visit. A new time is a new message, also when the visit returns
 * to an earlier hour: without this the outbox answered "already sent" and nothing left (the visit was then released).
 */
export function visitSendKey(
  kind: "reminder" | "cancel" | "ask" | "move",
  visit: { id: string; appointmentDate: Date; timeSetAt?: Date | null },
): string {
  return `${kind}:${visit.id}:${visit.appointmentDate.getTime()}:${visit.timeSetAt?.getTime() ?? 0}`;
}

/**
 * Which visits of one customer a "yes" confirms. `visits` are their active, future visits.
 * A loose yes: every visit that is waiting (an extra busy slot costs less than cancelling one they believed
 * confirmed), and none when we wrote something else since we asked. An explicit request (the assistant's tool): the
 * waiting ones, or else their next unconfirmed visit.
 */
export function pickVisitsToConfirm<T extends ConfirmationFacts & { appointmentDate: Date }>(
  visits: readonly T[],
  options: { explicit: boolean; answeredSomethingElse: boolean },
): T[] {
  const sorted = [...visits].sort((a, b) => a.appointmentDate.getTime() - b.appointmentDate.getTime());
  const waiting = sorted.filter((v) => confirmationState(v) === "waiting");
  if (!options.explicit) return options.answeredSomethingElse ? [] : waiting;
  return waiting.length > 0 ? waiting : sorted.filter((v) => confirmationState(v) === "not_asked").slice(0, 1);
}

/**
 * The assistant's summary of a period. "confirmed" is a real confirmation; the attendance rate keeps counting the
 * stored status, as it always did.
 */
export function appointmentSummary(rows: readonly { status: string; customerConfirmedAt: Date | string | null }[]) {
  const shown = rows.map(shownStatusOf);
  const count = (list: readonly string[], status: string) => list.filter((value) => value === status).length;
  const stored = rows.map((row) => row.status);
  const total = rows.length;
  const completed = count(stored, "COMPLETED");
  const cancelled = count(stored, "CANCELLED");
  const attended = completed + count(stored, "CONFIRMED");
  return {
    total,
    confirmed: count(shown, "CONFIRMED"),
    completed,
    pending: count(shown, "PENDING"),
    cancelled,
    noShow: count(stored, "NO_SHOW"),
    attendanceRate: total > 0 ? Math.round((attended / (total - cancelled || 1)) * 100) : 0,
  };
}
