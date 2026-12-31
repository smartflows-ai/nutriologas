// src/lib/visit-messages.ts
// The two messages before a visit: the request to confirm and the reminder. One composition for the reminder job and
// the "Pedir confirmación" button, so both say the same. Pure: no database, no network.
import {
  clinicLongDate,
  clinicTime,
  confirmationSource,
  customerTexts,
  placeLine,
  placeText,
  renderTemplate,
  softConfirmRequest,
  usableTemplate,
  withBookedBy,
  withLocation,
  withMeetingLink,
  withMinorsLine,
  withPlaceAfterDetails,
} from "@/lib/reminder-messages";
import { hasLocationTag, hasVisitDetailTags } from "@/lib/reminder-template-rules";
import { timeZoneLabel } from "@/lib/time-zones";

export interface MessageTenant {
  name: string;
  ownerName?: string | null;
  messageLanguage: string;
  /** The business time zone (IANA): dates and times are on its clock. */
  timeZone: string;
  /** Address plus directions link; empty or missing when the business has no physical place. */
  locationText?: string | null;
  reminderTemplate?: string | null;
  confirmationTemplate?: string | null;
  /** The sentence that says the visit is released at the deadline (it carries [Hora límite]); null = the default. */
  deadlineNoticeTemplate?: string | null;
  minorsPolicy?: string | null;
}

export interface MessageVisit {
  tenantId: string;
  productName: string;
  appointmentDate: Date;
  customerName: string | null;
  petName?: string | null;
  modality?: "IN_PERSON" | "ONLINE" | null;
  meetUrl?: string | null;
  referredByKey?: string | null;
  referredByName?: string | null;
  companionName?: string | null;
  customerAge?: number | null;
}

function valuesOf(visit: MessageVisit, t: MessageTenant) {
  return {
    servicio: visit.productName,
    fecha: clinicLongDate(visit.appointmentDate, t.messageLanguage, t.timeZone),
    hora: clinicTime(visit.appointmentDate, t.messageLanguage, t.timeZone),
    zona: timeZoneLabel(t.timeZone, t.messageLanguage),
    negocio: t.name,
    responsable: t.ownerName,
    nombre: visit.customerName,
    mascota: visit.petName,
    ubicacion: placeText(visit, t.locationText),
  };
}

const warnFor = (visit: MessageVisit) => (kind: string) => (problem: string) =>
  console.warn(`[reminders] stored ${kind} text ignored (${problem}) for tenant ${visit.tenantId}; default used`);

/** The hour of the deadline; with its day when it is not the day of the visit, which the reader would assume. */
function deadlineText(deadline: Date, visit: MessageVisit, t: MessageTenant): string {
  const time = clinicTime(deadline, t.messageLanguage, t.timeZone);
  const day = clinicLongDate(deadline, t.messageLanguage, t.timeZone);
  if (day === clinicLongDate(visit.appointmentDate, t.messageLanguage, t.timeZone)) return time;
  return customerTexts(t.messageLanguage).deadlineOnDay.replace("{time}", time).replace("{date}", day);
}

/** The minors line and who booked, after either message. */
function closing(text: string, visit: MessageVisit, t: MessageTenant): string {
  return withBookedBy(withMinorsLine(text, visit, t.minorsPolicy, t.messageLanguage), visit, t.messageLanguage);
}

/**
 * The request to confirm. With `deadline` it also says the visit is released at that time, so pass it only when the
 * visit really can be released. It always says which visit it is about: a business's short text that names no service,
 * date or time gets those lines above it.
 */
export function confirmationRequestText(visit: MessageVisit, t: MessageTenant, deadline: Date | null): string {
  const warn = warnFor(visit);
  const request = deadline
    ? confirmationSource(t.confirmationTemplate, t.deadlineNoticeTemplate, t.messageLanguage, (kind, problem) => warn(kind)(problem)).source
    : softConfirmRequest(t.confirmationTemplate, t.messageLanguage, warn("confirmation"));
  // Only the request's own tags count: a release notice that names the date does not say which visit is asked about.
  const own = deadline ? usableTemplate(t.confirmationTemplate, "confirmation", "") : request;
  const source = hasVisitDetailTags(own) ? request : `${customerTexts(t.messageLanguage).confirmationDetails}\n\n${request}`;
  const values = valuesOf(visit, t);
  const body = renderTemplate(source, deadline ? { ...values, hora_limite: deadlineText(deadline, visit, t) } : values);
  const line = hasLocationTag(source) ? null : placeLine(visit, t.locationText, t.messageLanguage);
  return closing(line ? withPlaceAfterDetails(source, body, line) : body, visit, t);
}

/** The reminder: the business's text (with no request to reply) or the default one with its footer. */
export function visitReminderText(visit: MessageVisit, t: MessageTenant): string {
  const texts = customerTexts(t.messageLanguage);
  const source = usableTemplate(t.reminderTemplate, "reminder", texts.reminderTemplate, warnFor(visit)("reminder"));
  const values = valuesOf(visit, t);
  const head = renderTemplate(source, values);
  // A text that places the address or video link itself (location tag) is left alone.
  const placed = hasLocationTag(source)
    ? head
    : withLocation(withMeetingLink(head, visit, t.messageLanguage), visit, t.locationText, t.messageLanguage);
  // The business's own reminder is sent as written: the default footer goes only under the default text.
  const isOwn = Boolean(t.reminderTemplate?.trim()) && source !== texts.reminderTemplate;
  return closing(isOwn ? placed : `${placed}\n\n${texts.plainFooter}`, visit, t);
}
