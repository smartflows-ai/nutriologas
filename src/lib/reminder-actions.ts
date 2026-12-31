// src/lib/reminder-actions.ts
// The two actions a visit can get after a reminder: confirmed, or released for lack of confirmation.
// Used by the reminder job and by the owner's confirmations list, so both behave the same way.
import { sentState } from "@/lib/reminder-state";
import { patientKeyOf } from "@/lib/patient-key";
import type { AppProvider } from "@prisma/client";
import { prisma } from "@/lib/db";
import { sendWhatsAppMessage } from "@/lib/whatsapp";
import { syncVisitColor } from "@/lib/appointments-service";
import { cancelCalendarEvent } from "@/lib/calendar-cancel-sync";
import { askDeadline, visitSendKey } from "@/lib/confirmation-state";
import { confirmationRequestText } from "@/lib/visit-messages";
import { isImported } from "@/lib/calendar-import-rule";
import { ACTIVE_APPOINTMENT_STATUSES } from "@/lib/bot";
import { customerMeetUrl } from "@/lib/short-links";
import { timeZoneLabel } from "@/lib/time-zones";
import { usableTimeZone } from "@/lib/tenant-time-zone";
import { safeAgeOfRow } from "@/lib/age-account";
import { clinicLongDate, clinicTime, customerTexts, renderTemplate, placeText, usableTemplate, withLocation, withMeetingLink, withMinorsLine } from "@/lib/reminder-messages";
import { hasLocationTag, hasVisitDateTag, type TemplateKind } from "@/lib/reminder-template-rules";
import { cancelNoticeText } from "@/lib/cancel-notice";
import { thanksDecision } from "@/lib/thanks-message";
import { tenantPublicUrl } from "@/lib/tenant-url";
import { noticeEnabled } from "@/lib/notice-switches";
import { locationTextForBot } from "@/lib/location";

/** The tenant fields the place line needs (ticket #74); add them to any tenant select that builds a confirmation. */
export const TENANT_PLACE_SELECT = {
  slug: true,
  customDomain: true,
  messageLanguage: true,
  hasPhysicalLocation: true,
  address: true,
  placeId: true,
  latitude: true,
  longitude: true,
} as const;

/** Address plus the short directions link, or "" when the business has no physical place. */
export function placeTextOf(tenant: {
  slug: string;
  customDomain: string | null;
  messageLanguage: string;
  hasPhysicalLocation: boolean;
  address: string | null;
  placeId: string | null;
  latitude: number | null;
  longitude: number | null;
}): string {
  return locationTextForBot(tenant);
}

export interface VisitForAction {
  id: string;
  tenantId: string;
  customerPhone: string | null;
  customerName: string | null;
  appointmentDate: Date;
  /** When the visit got this time: part of the key of each message about it. */
  timeSetAt?: Date | null;
  externalProvider: AppProvider | null;
  externalEventId: string | null;
  /** Where the visit came from: an imported visit keeps the business's calendar event (#189). */
  bookingChannel?: string | null;
  productName: string;
  tenantName: string;
  ownerName?: string | null;
  /** Consent captured for this visit (ban prevention). Missing = no consent recorded. */
  whatsappConsentAt?: Date | null;
  messageLanguage: string;
  /** The business time zone (IANA, ticket #111). */
  timeZone: string;
  cancellationTemplate: string | null;
  /** The business's own texts; empty or missing = the language default of each (prisma/sql/42-customer-texts). */
  reminderTemplate?: string | null;
  confirmationTemplate?: string | null;
  deadlineNoticeTemplate?: string | null;
  /** Who booked the visit for this patient: the request says it, like the reminder. */
  referredByKey?: string | null;
  referredByName?: string | null;
  /** What decides whether a request sent by hand states a deadline. Missing: it states none. */
  release?: {
    remindersEnabled: boolean;
    confirmationRequired: boolean;
    autoReleaseEnabled: boolean;
    confirmationDeadlineMinutes: number;
    timeZone: string;
    quietHoursStartMin: number | null;
    quietHoursEndMin: number | null;
  };
  confirmedTemplate?: string | null;
  movedTemplate?: string | null;
  cancelledTemplate?: string | null;
  /** The business's switches for the notices the panel triggers (Tenant.*NoticeEnabled). Missing counts as on. */
  confirmedNoticeEnabled?: boolean;
  movedNoticeEnabled?: boolean;
  cancelledNoticeEnabled?: boolean;
  /** The visit's pet, for the [Mascota] tag. */
  petName?: string | null;
  /** Online visits carry their video call link in the confirmation. Optional: older callers have neither. */
  modality?: "IN_PERSON" | "ONLINE" | null;
  meetUrl?: string | null;
  /** Address plus directions link (placeTextOf); empty or missing when the business has no physical place (#74). */
  locationText?: string | null;
  /** Minors line of the confirmation (#177): the companion, the visit's age and the business policy. */
  companionName?: string | null;
  customerAge?: number | null;
  minorsPolicy?: string | null;
}

function visitValues(visit: VisitForAction) {
  return {
    servicio: visit.productName,
    fecha: clinicLongDate(visit.appointmentDate, visit.messageLanguage, visit.timeZone),
    hora: clinicTime(visit.appointmentDate, visit.messageLanguage, visit.timeZone),
    zona: timeZoneLabel(visit.timeZone, visit.messageLanguage),
    negocio: visit.tenantName,
    responsable: visit.ownerName,
    nombre: visit.customerName,
    mascota: visit.petName,
  };
}

/**
 * Cancels the visit for lack of confirmation, frees the slot and tells the customer. The write is conditional: a visit
 * confirmed, moved or cancelled meanwhile is left alone and nothing is sent.
 */
export async function releaseVisit(
  // The channel is required here: a release cancels the visit, and an imported visit's event is never deleted.
  visit: VisitForAction & { readonly bookingChannel: string | null },
  now: Date = new Date(),
  options: { deadlinePassed?: boolean } = {},
): Promise<{ released: boolean; customerNotified: boolean }> {
  const claim = await prisma.appointment.updateMany({
    where: {
      id: visit.id,
      tenantId: visit.tenantId,
      deletedAt: null,
      status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
      customerConfirmedAt: null,
      autoReleasedAt: null,
      appointmentDate: visit.appointmentDate,
      ...(options.deadlinePassed ? { confirmationDeadlineAt: { lte: now } } : {}),
    },
    data: { status: "CANCELLED", autoReleasedAt: now },
  });
  if (claim.count === 0) return { released: false, customerNotified: true };
  // A release is a cancellation: the event follows the business's setting (P12).
  await cancelCalendarEvent(
    visit.tenantId,
    {
      id: visit.id,
      externalProvider: visit.externalProvider,
      externalEventId: visit.externalEventId,
      bookingChannel: visit.bookingChannel,
    },
    "CANCELLED",
  );

  // Without a phone there is nothing to deliver, so it does not count as an undelivered text.
  if (!visit.customerPhone) return { released: true, customerNotified: true };

  const notice = cancelNoticeText("auto_release", visit.cancellationTemplate, visitValues(visit), visit.messageLanguage, (problem) =>
    console.warn(`[reminders] stored cancellation text ignored (${problem}) for tenant ${visit.tenantId}; default used`),
  ) as string;
  const sent = await sendWhatsAppMessage({
    tenantId: visit.tenantId,
    to: visit.customerPhone,
    // The release gate already ran for this visit (a visit without consent is never released in ENFORCE).
    purpose: "TRANSACTIONAL",
    consent: "YES",
    idempotencyKey: visitSendKey("cancel", visit),
    text: await namingTheVisit(visit, notice, now),
  });
  return { released: true, customerNotified: sent.success };
}

/**
 * A release text of the business's own that names no date or time would not say which visit is gone to a customer
 * who has others: the visit's line is added under it.
 */
async function namingTheVisit(visit: VisitForAction, notice: string, now: Date): Promise<string> {
  const own = visit.cancellationTemplate?.trim();
  if (!own || hasVisitDateTag(own)) return notice;
  const patientKey = patientKeyOf(visit.customerPhone);
  if (!patientKey) return notice;
  const others = await prisma.appointment.count({
    where: { tenantId: visit.tenantId, patientKey, id: { not: visit.id }, deletedAt: null, status: { in: [...ACTIVE_APPOINTMENT_STATUSES] }, appointmentDate: { gt: now } },
  });
  if (others === 0) return notice;
  return `${notice}\n\n${renderTemplate(customerTexts(visit.messageLanguage).releasedVisitLine, visitValues(visit))}`;
}

/**
 * The message a customer gets when the business confirms their visit: Mexico time, the business language, the
 * video link of an online visit. Shared by the Confirmaciones tab and the Confirmar button in Citas (ticket #103).
 */
export function ownerConfirmationText(visit: VisitForAction): string {
  return ownNotice(visit, visit.confirmedTemplate, "confirmed", customerTexts(visit.messageLanguage).ownerConfirmedText);
}

function visitNotice(visit: VisitForAction, template: string): string {
  // A text that places the address or the video link itself ([Ubicación]) gets it there and nothing is added a second
  // time, like the reminder does.
  if (hasLocationTag(template)) {
    const placed = renderTemplate(template, { ...visitValues(visit), ubicacion: placeText(visit, visit.locationText) });
    return withMinorsLine(placed, visit, visit.minorsPolicy, visit.messageLanguage);
  }
  // Online: the video link; in person: the address with its directions link (ticket #74). Never both.
  const text = withLocation(
    withMeetingLink(renderTemplate(template, visitValues(visit)), visit, visit.messageLanguage),
    visit,
    visit.locationText,
    visit.messageLanguage,
  );
  return withMinorsLine(text, visit, visit.minorsPolicy, visit.messageLanguage);
}

/**
 * A notice of the visit written by the business when it has a usable text of that kind, the language default
 * otherwise. A text that renders to nothing (a single line that only labels an empty place) never reaches the
 * patient as an empty message: the default goes instead.
 */
function ownNotice(visit: VisitForAction, stored: string | null | undefined, kind: TemplateKind, fallback: string): string {
  const source = usableTemplate(stored, kind, fallback, (problem) =>
    console.warn(`[reminders] stored ${kind} text ignored (${problem}) for tenant ${visit.tenantId}; default used`),
  );
  const body = visitNotice(visit, source);
  if (body.trim()) return body;
  console.warn(`[reminders] stored ${kind} text rendered empty for tenant ${visit.tenantId}; default used`);
  return visitNotice(visit, fallback);
}

/**
 * Records a real confirmation (the customer, or the team on their behalf) and colors the calendar event. Conditional:
 * a visit cancelled, deleted or released meanwhile is not brought back. False when nothing was written.
 */
export async function markConfirmed(tenantId: string, visitId: string, now: Date = new Date()): Promise<boolean> {
  const written = await prisma.appointment.updateMany({
    where: { id: visitId, tenantId, deletedAt: null, status: { in: [...ACTIVE_APPOINTMENT_STATUSES] }, autoReleasedAt: null },
    data: { customerConfirmedAt: now, status: "CONFIRMED" },
  });
  if (written.count === 0) return false;
  await syncVisitColor(tenantId, visitId);
  return true;
}

/** Marks the visit confirmed by the owner on the customer's behalf and tells the customer. */
export async function confirmVisit(visit: VisitForAction, now: Date = new Date()): Promise<boolean> {
  if (!(await markConfirmed(visit.tenantId, visit.id, now))) return false;

  // The visit is confirmed either way; the notice to the patient is the business's choice.
  if (visit.customerPhone && noticeEnabled(visit, "confirmed")) {
    await sendWhatsAppMessage({
      tenantId: visit.tenantId,
      to: visit.customerPhone,
      text: ownerConfirmationText(visit),
      purpose: "TRANSACTIONAL",
      consent: visit.whatsappConsentAt ? "YES" : "NO",
    });
  }
  return true;
}

/**
 * The text of "Pedir confirmación": the same request the job sends (`visit-messages.ts`). With a deadline it also says
 * the visit is released at that time.
 */
export function requestConfirmationText(visit: VisitForAction, deadline: Date | null = null): string {
  return confirmationRequestText(
    visit,
    {
      name: visit.tenantName,
      ownerName: visit.ownerName,
      messageLanguage: visit.messageLanguage,
      timeZone: visit.timeZone,
      locationText: visit.locationText,
      confirmationTemplate: visit.confirmationTemplate,
      deadlineNoticeTemplate: visit.deadlineNoticeTemplate,
      minorsPolicy: visit.minorsPolicy,
    },
    deadline,
  );
}

export type RequestResult =
  | { status: "sent"; deadline: Date | null }
  | { status: "not_found" | "not_requestable" | "send_failed" };

/**
 * The team asks one customer to confirm, by hand. With the release on and time to answer it states the deadline and
 * the visit is released then, like the automatic request; otherwise it states none and releases nothing. It does not
 * replace the reminder. One request per time of the visit.
 */
export async function requestConfirmation(visitId: string, tenantId: string, now: Date = new Date()): Promise<RequestResult> {
  const visit = await loadNoticeVisit(visitId, tenantId);
  if (!visit) return { status: "not_found" };
  const unasked = {
    id: visitId,
    tenantId,
    deletedAt: null,
    status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
    customerConfirmedAt: null,
    confirmationRequestedAt: null,
    autoReleasedAt: null,
  };
  const open = await prisma.appointment.findFirst({ where: { ...unasked, deletedAt: null, appointmentDate: { gt: now } }, select: { id: true } });
  if (!open || !visit.customerPhone) return { status: "not_requestable" };

  // With the appointment messages off the job releases nothing, so nothing is announced.
  const deadline = visit.release?.remindersEnabled
    ? askDeadline({ settings: visit.release, appointmentDate: visit.appointmentDate, now, imported: isImported(visit) })
    : null;
  const sent = await sendWhatsAppMessage({
    tenantId,
    to: visit.customerPhone,
    text: requestConfirmationText(visit, deadline),
    purpose: "TRANSACTIONAL",
    consent: visit.whatsappConsentAt ? "YES" : "NO",
    // A person pressed the button now: it is not held for the quiet hours.
    urgent: true,
    idempotencyKey: visitSendKey("ask", visit),
  });
  if (!sent.success) return { status: "send_failed" };
  await prisma.appointment.updateMany({
    where: { ...unasked, deletedAt: null, appointmentDate: visit.appointmentDate },
    // Also clears a failure the job may have noted for this same request.
    data: sentState(now, { deadline }),
  });
  return { status: "sent", deadline };
}

/** Loads what the patient's notice needs for a visit of this business. Null when the visit is gone. */
async function loadNoticeVisit(visitId: string, tenantId: string): Promise<VisitForAction | null> {
  const row = await prisma.appointment.findFirst({
    where: { id: visitId, tenantId, deletedAt: null },
    select: {
      id: true,
      tenantId: true,
      customerPhone: true,
      customerName: true,
      appointmentDate: true,
      timeSetAt: true,
      externalProvider: true,
      externalEventId: true,
      whatsappConsentAt: true,
      modality: true,
      meetUrl: true,
      meetShortCode: true,
      companionName: true,
      customerAge: true,
      customerBirthYear: true,
      customerAgeStatedOn: true,
      bookingChannel: true,
      referredByKey: true,
      referredByName: true,
      product: { select: { name: true } },
      pet: { select: { name: true } },
      tenant: { select: { ...TENANT_PLACE_SELECT, deadlineNoticeTemplate: true, remindersEnabled: true, confirmationRequired: true, autoReleaseEnabled: true, confirmationDeadlineMinutes: true, quietHoursStartMin: true, quietHoursEndMin: true, name: true, ownerName: true, timeZone: true, cancellationTemplate: true, reminderTemplate: true, confirmationTemplate: true, confirmedTemplate: true, movedTemplate: true, cancelledTemplate: true, minorsPolicy: true, confirmedNoticeEnabled: true, movedNoticeEnabled: true, cancelledNoticeEnabled: true } },
    },
  });
  if (!row) return null;
  return {
    id: row.id,
    tenantId: row.tenantId,
    customerPhone: row.customerPhone,
    customerName: row.customerName,
    appointmentDate: row.appointmentDate,
    timeSetAt: row.timeSetAt,
    externalProvider: row.externalProvider,
    externalEventId: row.externalEventId,
    productName: row.product?.name ?? "",
    tenantName: row.tenant.name,
    ownerName: row.tenant.ownerName,
    whatsappConsentAt: row.whatsappConsentAt,
    messageLanguage: row.tenant.messageLanguage,
    timeZone: row.tenant.timeZone,
    cancellationTemplate: row.tenant.cancellationTemplate,
    reminderTemplate: row.tenant.reminderTemplate,
    confirmationTemplate: row.tenant.confirmationTemplate,
    deadlineNoticeTemplate: row.tenant.deadlineNoticeTemplate,
    bookingChannel: row.bookingChannel,
    referredByKey: row.referredByKey,
    referredByName: row.referredByName,
    release: {
      remindersEnabled: row.tenant.remindersEnabled,
      confirmationRequired: row.tenant.confirmationRequired,
      autoReleaseEnabled: row.tenant.autoReleaseEnabled,
      confirmationDeadlineMinutes: row.tenant.confirmationDeadlineMinutes,
      timeZone: usableTimeZone(row.tenant.timeZone),
      quietHoursStartMin: row.tenant.quietHoursStartMin,
      quietHoursEndMin: row.tenant.quietHoursEndMin,
    },
    confirmedTemplate: row.tenant.confirmedTemplate,
    movedTemplate: row.tenant.movedTemplate,
    cancelledTemplate: row.tenant.cancelledTemplate,
    confirmedNoticeEnabled: row.tenant.confirmedNoticeEnabled,
    movedNoticeEnabled: row.tenant.movedNoticeEnabled,
    cancelledNoticeEnabled: row.tenant.cancelledNoticeEnabled,
    petName: row.pet?.name ?? null,
    modality: row.modality,
    meetUrl: row.meetUrl ? customerMeetUrl({ meetUrl: row.meetUrl, meetShortCode: row.meetShortCode }, row.tenant) || null : null,
    locationText: placeTextOf(row.tenant),
    companionName: row.companionName,
    // The safe age of today (#247): a stated age advances, a birth year gives its lowest age.
    customerAge: safeAgeOfRow(row, new Date(), usableTimeZone(row.tenant.timeZone)),
    minorsPolicy: row.tenant.minorsPolicy,
  };
}

/**
 * Hole 1: a visit was cancelled from the panel (by the business, or by the patient in Mis citas, same route). The patient gets the neutral cancellation text (ticket #161), never the release text.
 * It goes through the messaging policy (consent from the visit; opt-out always blocks). Returns whether it was sent.
 */
export async function notifyCancelledFromPanel(visitId: string, tenantId: string): Promise<boolean> {
  const visit = await loadNoticeVisit(visitId, tenantId);
  if (!visit?.customerPhone || !noticeEnabled(visit, "cancelled")) return false;
  const sent = await sendWhatsAppMessage({
    tenantId,
    to: visit.customerPhone,
    // Neutral text (ticket #161): the visit was not released for lack of confirmation, and it does not say who cancelled.
    text: cancelNoticeText("panel", visit.cancellationTemplate, visitValues(visit), visit.messageLanguage, (problem) =>
      console.warn(`[reminders] stored cancelled text ignored (${problem}) for tenant ${visit.tenantId}; default used`),
    visit.cancelledTemplate) as string,
    purpose: "TRANSACTIONAL",
    consent: visit.whatsappConsentAt ? "YES" : "NO",
    idempotencyKey: visitSendKey("cancel", visit),
  });
  return sent.success;
}

/**
 * The thanks message when a visit is marked "Atendida": it thanks the patient and invites them to book again with the
 * link of the business. Only when the business turned it on, once per visit (the key is the visit), within 24 hours of
 * the visit, and never to a patient who already has another visit to come. It goes through the messaging policy like
 * every notice of a visit (consent from the visit, opt-out, quiet hours: at night it waits for the morning).
 * `from` is the status the visit had before the change. Returns whether it was sent.
 */
export async function notifyThanksFromPanel(visitId: string, tenantId: string, from: string, now: Date = new Date()): Promise<boolean> {
  const row = await prisma.appointment.findFirst({
    where: { id: visitId, tenantId, deletedAt: null },
    select: {
      customerPhone: true,
      patientKey: true,
      appointmentDate: true,
      durationMinutes: true,
      tenant: { select: { completionMessageEnabled: true, completionTemplate: true, slug: true, customDomain: true } },
    },
  });
  if (!row) return false;
  const input = {
    enabled: row.tenant.completionMessageEnabled,
    from,
    to: "COMPLETED",
    phone: row.customerPhone,
    appointmentDate: row.appointmentDate,
    durationMinutes: row.durationMinutes,
    now,
  };
  if (!thanksDecision({ ...input, hasFutureVisit: false }).send) return false;
  // A visit written before patientKey existed has none: the phone gives the same key.
  const patientKey = row.patientKey ?? patientKeyOf(row.customerPhone);
  const future = patientKey
    ? await prisma.appointment.findFirst({
        where: {
          tenantId,
          patientKey,
          id: { not: visitId },
          deletedAt: null,
          status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
          appointmentDate: { gt: now },
        },
        select: { id: true },
      })
    : null;
  if (!thanksDecision({ ...input, hasFutureVisit: future !== null }).send) return false;

  const visit = await loadNoticeVisit(visitId, tenantId);
  if (!visit?.customerPhone) return false;
  const texts = customerTexts(visit.messageLanguage);
  const values = { ...visitValues(visit), agendar: tenantPublicUrl(row.tenant, "/agendar") };
  const source = usableTemplate(row.tenant.completionTemplate, "completion", texts.completionTemplate, (problem) =>
    console.warn(`[reminders] stored completion text ignored (${problem}) for tenant ${tenantId}; default used`),
  );
  const text = renderTemplate(source, values).trim() || renderTemplate(texts.completionTemplate, values);
  const sent = await sendWhatsAppMessage({
    tenantId,
    to: visit.customerPhone,
    text,
    purpose: "TRANSACTIONAL",
    consent: visit.whatsappConsentAt ? "YES" : "NO",
    // One per visit, whatever time it has or gets later.
    idempotencyKey: `thanks:${visitId}`,
  });
  return sent.success;
}

/**
 * Hole 1: the business moved a visit to another time from the panel. The patient gets the visit's new date and time,
 * in a text that does not say it is confirmed. The key includes when the time was set, so each move is its own message,
 * also back to an hour the visit already had.
 */
export async function notifyMovedFromPanel(visitId: string, tenantId: string): Promise<boolean> {
  const visit = await loadNoticeVisit(visitId, tenantId);
  if (!visit?.customerPhone || !noticeEnabled(visit, "moved")) return false;
  const sent = await sendWhatsAppMessage({
    tenantId,
    to: visit.customerPhone,
    text: ownNotice(visit, visit.movedTemplate, "moved", customerTexts(visit.messageLanguage).movedText),
    purpose: "TRANSACTIONAL",
    consent: visit.whatsappConsentAt ? "YES" : "NO",
    idempotencyKey: visitSendKey("move", visit),
  });
  return sent.success;
}
