// src/lib/reminder-run.ts
// Decides and performs, visit by visit, what the reminder job does. I/O comes in through `deps`, so the logic
// is testable without a database or WhatsApp. One bad visit never stops the others, and every failure is reported.
import type { AppProvider } from "@prisma/client";
import { MIN_MESSAGE_GAP_MINUTES, effectiveTiming, planVisit, releaseAt } from "@/lib/reminders";
import { confirmationRequestText, visitReminderText } from "@/lib/visit-messages";
import { isImported, isImportedLate } from "@/lib/calendar-import-rule";
import { askDeadline } from "@/lib/confirmation-state";
import { releasesAtDeadline } from "@/lib/notice-switches";
import { expiredWhilePaused } from "@/lib/reminder-pause";
import { clinicTimeOf } from "@/lib/clinic-time";
import { mayStartMessage, type MessagingPolicyMode } from "@/lib/wa-consent";
import {
  DEFAULT_QUIET_END_MIN,
  DEFAULT_QUIET_START_MIN,
  MAX_SENDS_PER_INSTANCE_PER_RUN,
  minutesOfDay,
  shouldHoldForQuietHours,
  underSendCap,
} from "@/lib/wa-pacing";

export interface ReminderTenant {
  name: string;
  ownerName?: string | null;
  messageLanguage: string;
  /** The business time zone (IANA, ticket #111): dates and times in the messages are on its clock. */
  timeZone: string;
  reminderLeadMinutes: number;
  /** When the request to confirm goes out (prisma/sql/48). Missing: never saved, see effectiveTiming. */
  confirmationLeadMinutes?: number | null;
  confirmationRequired: boolean;
  /** The reminder switch (Tenant.visitReminderEnabled, prisma/sql/48). Missing counts as on. */
  visitReminderEnabled?: boolean;
  /** Release at the deadline (Tenant.autoReleaseEnabled). Missing counts as on. */
  autoReleaseEnabled?: boolean;
  confirmationDeadlineMinutes: number;
  /** When the reminders were turned back on (prisma/sql/43). A deadline that passed before it is never released by the job. */
  remindersResumedAt?: Date | null;
  reminderTemplate: string | null;
  confirmationTemplate: string | null;
  /** The sentence that says the visit is released at the deadline (it carries [Hora límite]); null = the default. */
  deadlineNoticeTemplate?: string | null;
  cancellationTemplate: string | null;
  /** Address plus directions link (`locationTextForBot`); empty or missing when the business has no physical place. */
  locationText?: string | null;
  /** Ban prevention: strict-consent gate and quiet hours. Optional so older callers/tests keep working. */
  messagingPolicyMode?: MessagingPolicyMode | null;
  messagingEnforcedAt?: Date | null;
  quietHoursStartMin?: number | null;
  quietHoursEndMin?: number | null;
  /** Minors policy (#177): a visit without age under WITH_COMPANION gets a general line. Optional for older callers. */
  minorsPolicy?: string | null;
}

export interface ReminderVisit {
  id: string;
  tenantId: string;
  customerPhone: string | null;
  customerName: string | null;
  appointmentDate: Date;
  createdAt: Date;
  reminderSentAt: Date | null;
  reminderAttempts: number;
  customerConfirmedAt: Date | null;
  autoReleasedAt: Date | null;
  /** Confirmation facts (src/lib/confirmation-state.ts): what was asked, until when, and when the time was set. */
  confirmationRequestedAt: Date | null;
  confirmationDeadlineAt: Date | null;
  timeSetAt: Date | null;
  externalProvider: AppProvider | null;
  externalEventId: string | null;
  /** Where the visit came from (#189). Read by the release, which never touches an imported visit's event. */
  bookingChannel?: string | null;
  productName: string;
  /** The visit's pet, for the [Mascota] tag; null or missing when it has none. */
  petName?: string | null;
  /** Online visits carry their video call link in the reminder. Optional: older callers have neither. */
  modality?: "IN_PERSON" | "ONLINE" | null;
  meetUrl?: string | null;
  /** Set when someone else booked the visit for this patient: the message says who. */
  referredByKey?: string | null;
  referredByName?: string | null;
  /** Adult who comes with a minor, and the visit's age (#177): the minors line of the reminder. */
  companionName?: string | null;
  customerAge?: number | null;
  /** Ban prevention: the customer opted out, and the consent captured for this visit (if any). */
  optedOutAt?: Date | null;
  whatsappConsentAt?: Date | null;
  tenant: ReminderTenant;
}

export interface ReminderDeps {
  send: (visit: ReminderVisit, text: string, kind: "ask" | "reminder") => Promise<{ success: boolean; reason?: string }>;
  /** `asked` is set for the request to confirm, with the deadline it stated (null: none); without it, the reminder. */
  markSent: (visit: ReminderVisit, now: Date, asked?: { deadline: Date | null }) => Promise<void>;
  /** Stores the failed attempt on the visit. A failure here is ignored: it must not hide the send failure. */
  recordFailure: (visit: ReminderVisit, reason: string, now: Date) => Promise<void>;
  charge: (tenantId: string) => Promise<void>;
  /**
   * `released` is false when the visit changed meanwhile (confirmed, moved, cancelled): nothing was done.
   * `customerNotified` is false when the cancellation text could not be delivered.
   */
  release: (visit: ReminderVisit, now: Date) => Promise<{ released?: boolean; customerNotified: boolean }>;
}

export type ReminderFailureKind = "send_failed" | "exception" | "cancellation_not_sent";

export interface ReminderFailure {
  appointmentId: string;
  tenantId: string;
  kind: ReminderFailureKind;
  reason: string;
}

export interface ReminderBatchResult {
  sent: number;
  released: number;
  skipped: number;
  failed: number;
  /** Blocked by the strict-consent gate in ENFORCE mode (no reminder sent). */
  blocked: number;
  /** Would have been blocked by consent, but SHADOW mode let it through (for measuring before enforcing). */
  shadowWouldBlock: number;
  /** Held for quiet hours or the per-instance cap; retried on a later run. */
  deferred: number;
  failures: ReminderFailure[];
  actions: object[];
}

type Outcome =
  | { type: "sent"; shadowWouldBlock?: boolean }
  | { type: "released"; failure?: ReminderFailure }
  | { type: "skipped" }
  | { type: "none" }
  | { type: "blocked"; shadow: boolean }
  | { type: "deferred" }
  | { type: "failed"; failure: ReminderFailure }
  | { type: "planned"; action: object };

function failure(visit: ReminderVisit, kind: ReminderFailureKind, reason: string): ReminderFailure {
  return { appointmentId: visit.id, tenantId: visit.tenantId, kind, reason };
}

const MINUTE_MS = 60_000;

/**
 * The message due now for a visit, or null. The request to confirm goes first; the reminder follows at its own time.
 * `deadline` is the hour the request states: only when the visit can really be released then.
 */
type Due = { kind: "ask"; deadline: Date | null } | { kind: "reminder" };

function dueMessage(visit: ReminderVisit, now: Date): Due | null {
  const t = visit.tenant;
  // A visit that got the reminder is done: also one that got the single message used before the two were split.
  if (visit.reminderSentAt) return null;
  const imported = isImported(visit);
  const timing = effectiveTiming(t);
  // "Booked late" looks at when the visit got this time, not at when it was first booked (a moved visit).
  const createdAt = imported ? visit.createdAt : visit.timeSetAt ?? visit.createdAt;
  const plan = planVisit({
    apptStart: visit.appointmentDate,
    createdAt,
    askLeadMinutes: timing.confirmationLeadMinutes,
    reminderLeadMinutes: timing.reminderLeadMinutes,
    deadlineMinutes: t.confirmationDeadlineMinutes,
    confirmationRequired: t.confirmationRequired,
    reminderEnabled: t.visitReminderEnabled !== false,
    autoRelease: !imported && releasesAtDeadline(t),
  });
  // Confirmed by the customer (SI), the Confirmations tab or the Confirmar button in Citas: all three set
  // customerConfirmedAt. The status is not used: the bot creates its bookings CONFIRMED before anyone confirms.
  const isConfirmed = visit.customerConfirmedAt !== null;
  // Imported after its request moment: not asked. After its reminder moment: nothing at all (isImportedLate).
  const importedAfterRequest =
    imported && visit.createdAt.getTime() > visit.appointmentDate.getTime() - timing.confirmationLeadMinutes * MINUTE_MS;

  if (!isConfirmed && !visit.confirmationRequestedAt && !visit.autoReleasedAt && !importedAfterRequest && plan.askAt && now >= plan.askAt) {
    if (imported || !releasesAtDeadline(t)) return { kind: "ask", deadline: null };
    // A deadline is stated only if the customer can still answer in time; otherwise the request goes without it and
    // the visit is never released (a late send used to ask for a "yes" before an hour already gone). Once the
    // reminder is due, the reminder goes instead.
    const deadline = askDeadline({ settings: t, appointmentDate: visit.appointmentDate, now, imported });
    if (deadline || !plan.remindAt || now < plan.remindAt) return { kind: "ask", deadline };
  }

  if (!plan.remindAt || now < plan.remindAt) return null;
  // Confirmed after the reminder moment: the reply to that "yes" just gave the visit's details.
  if (visit.customerConfirmedAt && visit.customerConfirmedAt > plan.remindAt) return null;
  // Asked just before the reminder moment (or after it): never two messages in a row.
  if (visit.confirmationRequestedAt && visit.confirmationRequestedAt.getTime() > plan.remindAt.getTime() - MIN_MESSAGE_GAP_MINUTES * MINUTE_MS) return null;
  // Still inside the time the customer was given to answer: the reminder waits for the confirmation.
  const answerOpen =
    !isConfirmed && !imported && releasesAtDeadline(t) && Boolean(visit.confirmationDeadlineAt && now < visit.confirmationDeadlineAt);
  return answerOpen ? null : { kind: "reminder" };
}

async function processVisit(visit: ReminderVisit, now: Date, deps: ReminderDeps, dryRun: boolean, canSend: boolean): Promise<Outcome> {
  const t = visit.tenant;
  // An imported visit was already in the business's calendar: the job never cancels it (#219, D1). The team decides.
  const imported = isImported(visit);
  const isConfirmed = visit.customerConfirmedAt !== null;

  // Release: only past the deadline this customer was told, and only while the business asks to confirm. Changing
  // the settings never moves a stated deadline, and a visit with none is never released.
  const told = visit.confirmationDeadlineAt;
  const mustRelease =
    !imported && releasesAtDeadline(t) && !isConfirmed && !visit.autoReleasedAt && visit.confirmationRequestedAt && told && now >= told &&
    !expiredWhilePaused(told, t.remindersResumedAt);
  if (mustRelease) {
    if (dryRun) return { type: "planned", action: { action: "release", appointmentId: visit.id, deadline: told.toISOString() } };
    const { released, customerNotified } = await deps.release(visit, now);
    if (released === false) return { type: "none" };
    return customerNotified
      ? { type: "released" }
      : { type: "released", failure: failure(visit, "cancellation_not_sent", "La cita se libero pero el aviso de cancelacion no se entrego") };
  }

  const due = dueMessage(visit, now);
  if (!due) return { type: "none" };
  // Imported after its reminder moment (#219, D2): no message, and no mark (the marks mean "sent").
  if (isImportedLate(visit, effectiveTiming(t).reminderLeadMinutes)) return { type: "none" };
  if (!visit.customerPhone) return { type: "skipped" };

  // Ban-prevention gate: strict consent and opt-out. A blocked visit sends nothing and (since no deadline is stored)
  // is never released — it counts as confirmed.
  const mode: MessagingPolicyMode = t.messagingPolicyMode === "ENFORCE" ? "ENFORCE" : "SHADOW";
  const consent = mayStartMessage({
    optedOutAt: visit.optedOutAt ?? null,
    consentAt: visit.whatsappConsentAt ?? null,
    createdAt: visit.createdAt,
    enforcedAt: t.messagingEnforcedAt ?? null,
    mode,
  });
  if (!consent.allowed) return { type: "blocked", shadow: consent.shadow };

  // Quiet hours (business local clock): hold a night-time message for the morning when the visit allows it.
  const localMin = minutesOfDay(clinicTimeOf(now, t.timeZone));
  const minutesUntilAppt = Math.round((visit.appointmentDate.getTime() - now.getTime()) / MINUTE_MS);
  // A request of a visit that releases cannot wait for the morning past its deadline.
  const releaseMoment =
    due.kind === "ask" && !imported && releasesAtDeadline(t) ? releaseAt(visit.appointmentDate, t.confirmationDeadlineMinutes) : null;
  if (
    shouldHoldForQuietHours({
      localMin,
      minutesUntilAppt,
      minutesUntilDeadline: releaseMoment ? Math.round((releaseMoment.getTime() - now.getTime()) / MINUTE_MS) : null,
      quietStartMin: t.quietHoursStartMin ?? DEFAULT_QUIET_START_MIN,
      quietEndMin: t.quietHoursEndMin ?? DEFAULT_QUIET_END_MIN,
    })
  ) {
    return { type: "deferred" };
  }

  if (dryRun) {
    return { type: "planned", action: { action: due.kind === "ask" ? "ask" : "remind", appointmentId: visit.id, confirmation: due.kind === "ask" } };
  }

  // Per-instance cap: spread sends across runs so the number never sends a burst.
  if (!canSend) return { type: "deferred" };

  const text = due.kind === "ask" ? confirmationRequestText(visit, t, due.deadline) : visitReminderText(visit, t);
  const sent = await deps.send(visit, text, due.kind);
  if (!sent.success) {
    // Nothing is marked or charged, so the next run retries.
    const reason = sent.reason ?? "Envio rechazado";
    await deps.recordFailure(visit, reason, now).catch(() => undefined);
    return { type: "failed", failure: failure(visit, "send_failed", reason) };
  }
  await deps.markSent(visit, now, due.kind === "ask" ? { deadline: due.deadline } : undefined);
  await deps.charge(visit.tenantId);
  return { type: "sent", shadowWouldBlock: consent.shadow };
}

function errorReason(error: unknown): string {
  return error instanceof Error ? error.message : "Error inesperado";
}

/** Processes every visit; an exception on one is recorded and the loop continues with the next. */
export async function runReminderBatch(
  visits: readonly ReminderVisit[],
  now: Date,
  deps: ReminderDeps,
  options: { dryRun: boolean },
): Promise<ReminderBatchResult> {
  const outcomes: Outcome[] = [];
  // Per-instance cap: a tenant (one WhatsApp number) sends at most MAX_SENDS_PER_INSTANCE_PER_RUN this run.
  const sentPerTenant = new Map<string, number>();
  for (const visit of visits) {
    try {
      const used = sentPerTenant.get(visit.tenantId) ?? 0;
      const canSend = options.dryRun || underSendCap(used, MAX_SENDS_PER_INSTANCE_PER_RUN);
      const outcome = await processVisit(visit, now, deps, options.dryRun, canSend);
      if (outcome.type === "sent" || outcome.type === "released") sentPerTenant.set(visit.tenantId, used + 1);
      outcomes.push(outcome);
    } catch (error: unknown) {
      outcomes.push({ type: "failed", failure: failure(visit, "exception", errorReason(error)) });
    }
  }

  return {
    sent: outcomes.filter((o) => o.type === "sent").length,
    released: outcomes.filter((o) => o.type === "released").length,
    skipped: outcomes.filter((o) => o.type === "skipped").length,
    failed: outcomes.filter((o) => o.type === "failed").length,
    blocked: outcomes.filter((o) => o.type === "blocked").length,
    shadowWouldBlock: outcomes.filter((o) => o.type === "sent" && o.shadowWouldBlock).length,
    deferred: outcomes.filter((o) => o.type === "deferred").length,
    failures: outcomes.flatMap((o) => (o.type === "failed" || o.type === "released" ? (o.failure ? [o.failure] : []) : [])),
    actions: outcomes.flatMap((o) => (o.type === "planned" ? [o.action] : [])),
  };
}

/**
 * HTTP status for the run. n8n marks a run as success on any 2xx, so a run where every attempted send failed
 * answers 502 to show up as an error there. A partial failure stays 200 (the failures are in the body).
 */
export function reminderRunStatus(result: ReminderBatchResult, dryRun: boolean): number {
  return !dryRun && result.sent === 0 && result.failed > 0 ? 502 : 200;
}
