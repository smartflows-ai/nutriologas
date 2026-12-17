// src/lib/reminder-actions.ts
// The two actions a visit can get after a reminder: confirmed, or released for lack of confirmation.
// Used by the reminder job and by the owner's confirmations list, so both behave the same way.
import type { AppProvider } from "@prisma/client";
import { prisma } from "@/lib/db";
import { sendWhatsAppMessage } from "@/lib/whatsapp";
import { removeMirrorEvent, syncVisitColor } from "@/lib/appointments-service";
import { visitSendKey } from "@/lib/confirmation-state";
import { ACTIVE_APPOINTMENT_STATUSES } from "@/lib/bot";
import { customerMeetUrl } from "@/lib/short-links";
import { timeZoneLabel } from "@/lib/time-zones";
import { clinicLongDate, clinicTime, customerTexts, renderTemplate, withLocation, withMeetingLink, withMinorsLine } from "@/lib/reminder-messages";
import { cancelNoticeText } from "@/lib/cancel-notice";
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
  await removeMirrorEvent(visit.tenantId, {
    id: visit.id,
    externalProvider: visit.externalProvider,
    externalEventId: visit.externalEventId,
    bookingChannel: visit.bookingChannel,
  });

  // Without a phone there is nothing to deliver, so it does not count as an undelivered text.
  if (!visit.customerPhone) return { released: true, customerNotified: true };

  const sent = await sendWhatsAppMessage({
    tenantId: visit.tenantId,
    to: visit.customerPhone,
    // The release gate already ran for this visit (a visit without consent is never released in ENFORCE).
    purpose: "TRANSACTIONAL",
    consent: "YES",
    idempotencyKey: visitSendKey("cancel", visit),
    text: cancelNoticeText("auto_release", visit.cancellationTemplate, visitValues(visit), visit.messageLanguage, (problem) =>
      console.warn(`[reminders] stored cancellation text ignored (${problem}) for tenant ${visit.tenantId}; default used`),
    ) as string,
  });
  return { released: true, customerNotified: sent.success };
}

/**
 * The message a customer gets when the business confirms their visit: Mexico time, the business language, the
 * video link of an online visit. Shared by the Confirmaciones tab and the Confirmar button in Citas (ticket #103).
 */
export function ownerConfirmationText(visit: VisitForAction): string {
  return visitNotice(visit, customerTexts(visit.messageLanguage).ownerConfirmedText);
}

function visitNotice(visit: VisitForAction, template: string): string {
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

  if (visit.customerPhone) {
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

export type RequestResult = "sent" | "not_found" | "not_requestable" | "send_failed";

/**
 * The team asks one customer to confirm, by hand. It states no deadline, so it never releases the visit, and it does
 * not replace the automatic reminder. One request per time of the visit.
 */
export async function requestConfirmation(visitId: string, tenantId: string, now: Date = new Date()): Promise<RequestResult> {
  const visit = await loadNoticeVisit(visitId, tenantId);
  if (!visit) return "not_found";
  const open = await prisma.appointment.findFirst({
    where: {
      id: visitId,
      tenantId,
      deletedAt: null,
      status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
      customerConfirmedAt: null,
      confirmationRequestedAt: null,
      autoReleasedAt: null,
      appointmentDate: { gt: now },
    },
    select: { id: true },
  });
  if (!open || !visit.customerPhone) return "not_requestable";

  const texts = customerTexts(visit.messageLanguage);
  const sent = await sendWhatsAppMessage({
    tenantId,
    to: visit.customerPhone,
    text: `${visitNotice(visit, texts.reminderTemplate)}\n\n${texts.importConfirmRequest}`,
    purpose: "TRANSACTIONAL",
    consent: visit.whatsappConsentAt ? "YES" : "NO",
    // A person pressed the button now: it is not held for the quiet hours.
    urgent: true,
    idempotencyKey: visitSendKey("ask", visit),
  });
  if (!sent.success) return "send_failed";
  await prisma.appointment.updateMany({
    where: { id: visitId, tenantId, deletedAt: null, appointmentDate: visit.appointmentDate, customerConfirmedAt: null },
    data: { confirmationRequestedAt: now },
  });
  return "sent";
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
      product: { select: { name: true } },
      tenant: { select: { ...TENANT_PLACE_SELECT, name: true, ownerName: true, timeZone: true, cancellationTemplate: true, minorsPolicy: true } },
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
    modality: row.modality,
    meetUrl: row.meetUrl ? customerMeetUrl({ meetUrl: row.meetUrl, meetShortCode: row.meetShortCode }, row.tenant) || null : null,
    locationText: placeTextOf(row.tenant),
    companionName: row.companionName,
    customerAge: row.customerAge,
    minorsPolicy: row.tenant.minorsPolicy,
  };
}

/**
 * Hole 1: a visit was cancelled from the panel (by the business, or by the patient in Mis citas, same route). The patient gets the neutral cancellation text (ticket #161), never the release text.
 * It goes through the messaging policy (consent from the visit; opt-out always blocks). Returns whether it was sent.
 */
export async function notifyCancelledFromPanel(visitId: string, tenantId: string): Promise<boolean> {
  const visit = await loadNoticeVisit(visitId, tenantId);
  if (!visit?.customerPhone) return false;
  const sent = await sendWhatsAppMessage({
    tenantId,
    to: visit.customerPhone,
    // Neutral text (ticket #161): the visit was not released for lack of confirmation, and it does not say who cancelled.
    text: cancelNoticeText("panel", visit.cancellationTemplate, visitValues(visit), visit.messageLanguage) as string,
    purpose: "TRANSACTIONAL",
    consent: visit.whatsappConsentAt ? "YES" : "NO",
    idempotencyKey: visitSendKey("cancel", visit),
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
  if (!visit?.customerPhone) return false;
  const sent = await sendWhatsAppMessage({
    tenantId,
    to: visit.customerPhone,
    text: visitNotice(visit, customerTexts(visit.messageLanguage).movedText),
    purpose: "TRANSACTIONAL",
    consent: visit.whatsappConsentAt ? "YES" : "NO",
    idempotencyKey: visitSendKey("move", visit),
  });
  return sent.success;
}
