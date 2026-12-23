"use client";
// src/components/admin/appointments/VisitParts.tsx
// The pieces of one visit shared by the list card (AppointmentCard) and the calendar's detail panel (VisitDetail,
// #225): the status chip, the labels, the patient with their contact, and the notes. Each place arranges them its own
// way; what shows, and when, is written once here (and the buttons once in src/lib/visit-actions.ts).
import { ageLineOf } from "@/lib/age-display-text";
import OwnColorDot, { useColorName } from "./OwnColorDot";
import type { ReactNode } from "react";
import { AlertTriangle, CalendarCheck, CalendarDays, CalendarX2, Layers, Loader2, Mail, MapPin, Phone, ShieldAlert, User, Video, type LucideIcon } from "lucide-react";
import { useTranslation } from "@/i18n";
import { fill } from "@/lib/utils";
import { priceViewFor } from "@/lib/price-display";
import { reminderNotDelivered } from "@/lib/reminder-badge";
import { isSyntheticEmail } from "@/lib/patient-intake";
import { needsPermissionBadge } from "@/lib/whatsapp-permission";
import { CANCELLED_IN_CALENDAR, IN_CALENDAR } from "@/lib/agenda-calendar-rows";
import { confirmationState } from "@/lib/confirmation-state";
import { useBusinessTimeZone } from "@/components/shared/BusinessTimeZone";
import { whenLineOf } from "@/lib/visit-when";
import { nativeMismatchLabel, shownNativeMismatch } from "@/lib/native-calendar-mismatch";
import { LOOK_STYLE, paintOf } from "./statusStyle";
import { useAgendaColors } from "./AgendaColors";
import { lookOf } from "@/lib/agenda-event-look";
import { stateFillOf } from "@/lib/agenda-state-color";
import type { AppointmentItem, TrailEntry, VisitStatus } from "./types";

// A calendar event that is not a visit (#210) has no status color: a neutral tag with a calendar icon and a word.
const CALENDAR_TAG = "bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-200 border-gray-300 dark:border-gray-600";
const CHIP = "inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200";
const FILLED_CHIP = `${CHIP} bg-gray-50 dark:bg-gray-800`;

export function isCalendarRow(appt: Pick<AppointmentItem, "source">): boolean {
  return appt.source === "google" || appt.source === "microsoft";
}

/** The status chip: a visit's status (by its confirmation facts when active), or "En tu calendario" for an event. */
export function StatusChip({ appt }: { readonly appt: AppointmentItem }) {
  const { t } = useTranslation();
  const colors = useAgendaColors();
  const isExternal = isCalendarRow(appt);
  // An event from the calendar never shows a visit status, whatever its status field says (#210).
  const calendarStatus = isExternal ? (appt.status === CANCELLED_IN_CALENDAR ? CANCELLED_IN_CALENDAR : IN_CALENDAR) : null;
  if (calendarStatus) {
    return (
      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${CALENDAR_TAG}`}>
        {calendarStatus === CANCELLED_IN_CALENDAR ? <CalendarX2 size={12} aria-hidden="true" /> : <CalendarDays size={12} aria-hidden="true" />}
        {calendarStatus === CANCELLED_IN_CALENDAR ? t.agenda.statusCancelledInCalendar : t.agenda.statusInCalendar}
      </span>
    );
  }
  // An active visit reads by its confirmation facts, never by `status` (the bot books CONFIRMED before anyone answers).
  const isActive = appt.status === "PENDING" || appt.status === "CONFIRMED";
  const confirmation = confirmationState({
    customerConfirmedAt: appt.customerConfirmedAt,
    confirmationRequestedAt: appt.confirmationRequestedAt,
    autoReleasedAt: appt.autoReleasedAt,
  });
  // The same look, icon and fill as the calendar block (plan colores-cita-espejo, part C): one state, one color. A
  // deleted visit keeps the look of its status here (the chip says the status; the trail says it was deleted).
  const look = lookOf({ ...appt, deletedAt: null });
  const lookStyle = LOOK_STYLE[look];
  const LookIcon = lookStyle.icon;
  const paint = paintOf(look, stateFillOf(look, colors, appt.calendarColor?.colorId ?? null), "chip");
  const statusLabel: Record<string, string> = {
    PENDING: t.agenda.statusPending,
    CONFIRMED: t.agenda.statusConfirmed,
    COMPLETED: t.agenda.statusCompleted,
    CANCELLED: t.agenda.statusCancelled,
    NO_SHOW: t.agenda.statusNoShow,
  };
  const activeLabel =
    confirmation === "confirmed" ? t.agenda.statusConfirmed : confirmation === "waiting" ? t.agenda.statusWaiting : t.agenda.statusScheduled;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${paint.className}`} style={paint.style}>
      <LookIcon size={12} className="shrink-0" aria-hidden="true" />
      {isActive ? activeLabel : statusLabel[appt.status] || statusLabel.PENDING}
    </span>
  );
}

export interface VisitWarning {
  readonly key: "noEvent" | "mismatch" | "nativeMismatch" | "reminder" | "permission";
  readonly icon: LucideIcon;
  readonly label: string;
  readonly hint: string;
  readonly chipClass: string;
}

/** The labels that ask for attention, in the card's order. The list shows them as chips; the panel with their hint. */
export function useVisitWarnings(appt: AppointmentItem): readonly VisitWarning[] {
  const { t, lang } = useTranslation();
  const zone = useBusinessTimeZone();
  const isExternal = isCalendarRow(appt);
  const isDeleted = Boolean(appt.deletedAt);
  const warnings: VisitWarning[] = [];
  // An imported visit reopened after its event was deleted on cancel (P12, owner Q24): it holds its hour here
  if (appt.source === "native" && appt.bookingChannel === "IMPORT" && !appt.externalEventId && appt.status !== "CANCELLED") {
    warnings.push({ key: "noEvent", icon: CalendarX2, label: t.agenda.importedNoEvent, hint: t.agenda.importedNoEventHint, chipClass: FILLED_CHIP });
  }
  // A calendar event left at another time than its imported visit (plan v14, owner Q28)
  if (isExternal && appt.importMismatch) {
    warnings.push({ key: "mismatch", icon: AlertTriangle, label: t.agenda.importMismatch, hint: t.agenda.importMismatchHint, chipClass: FILLED_CHIP });
  }
  // A visit made in the app whose Google event was moved, changed to all day or removed (#245): it only warns
  const mismatch = shownNativeMismatch(appt);
  if (mismatch) {
    const tn = t.agenda.nativeMismatch;
    const whenOf = (start: string, minutes: number) => whenLineOf({ appointmentDate: start, durationMinutes: minutes }, lang, zone, t.agenda.detail.allDay, t.productUi.durationUnits);
    const minutesBetween = (start: string, end: string) => Math.max(1, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60_000));
    const label = nativeMismatchLabel(mismatch, tn);
    const hint =
      mismatch.kind === "absent"
        ? tn.absentHint
        : mismatch.kind === "all_day"
          ? tn.hintAllDay
          : fill(tn.hintTime, {
              calendar: whenOf(mismatch.eventStart, minutesBetween(mismatch.eventStart, mismatch.eventEnd)),
              app: whenOf(appt.appointmentDate, appt.durationMinutes),
            });
    warnings.push({ key: "nativeMismatch", icon: AlertTriangle, label, hint, chipClass: FILLED_CHIP });
  }
  // Reminder that failed to send: neutral style so it follows the tenant theme in light and dark
  if (!isDeleted && reminderNotDelivered(appt)) {
    warnings.push({
      key: "reminder",
      icon: AlertTriangle,
      label: t.agenda.reminderNotDelivered,
      hint: fill(t.agenda.reminderNotDeliveredHint, { count: appt.reminderAttempts ?? 0 }),
      chipClass: FILLED_CHIP,
    });
  }
  // Holes 4 and 5: no WhatsApp permission, or the patient asked not to receive messages. Icon and word, neutral.
  if (needsPermissionBadge(appt.whatsappPermission ?? "YES", { status: appt.status, customerPhone: appt.customerPhone, deleted: isDeleted })) {
    const optedOut = appt.whatsappPermission === "OPTED_OUT";
    warnings.push({
      key: "permission",
      icon: ShieldAlert,
      label: optedOut ? t.crm.waRisk.optedOutBadge : t.crm.waRisk.noPermissionBadge,
      hint: optedOut ? t.crm.waRisk.optedOutHint : t.crm.waRisk.noPermissionHint,
      chipClass: CHIP,
    });
  }
  return warnings;
}

function GoogleMark() {
  return (
    <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
    </svg>
  );
}

/**
 * The labels of a visit: where it comes from, modality, shared space and price. With `warnings` the attention labels
 * go in among them as chips (the list); the panel leaves them out and shows them with their hint (VisitWarnings).
 */
export function VisitBadges({ appt, locale, warnings }: { readonly appt: AppointmentItem; readonly locale: string; readonly warnings: boolean }) {
  const { t } = useTranslation();
  const attention = useVisitWarnings(appt);
  const isExternal = isCalendarRow(appt);
  const resourceName = appt.product?.resources?.[0]?.resource.name;
  const colorName = useColorName();
  return (
    <>
      {appt.source === "google" && (
        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-50 text-gray-700 dark:bg-gray-800 dark:text-gray-300 border border-gray-200 dark:border-gray-700">
          <GoogleMark />
          Google Calendar
        </span>
      )}
      {appt.source === "microsoft" && (
        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-50 text-gray-700 dark:bg-gray-800 dark:text-gray-300 border border-gray-200 dark:border-gray-700">
          Outlook
        </span>
      )}

      {/* The visit's own color, from its Google event (plan color-de-cita): a dot with its name. */}
      {appt.calendarColor?.colorId && (
        <span className={FILLED_CHIP}>
          <OwnColorDot colorId={appt.calendarColor.colorId} />
          {t.agenda.ownColor.chip.replace("{name}", colorName(appt.calendarColor.colorId))}
        </span>
      )}

      {/* Brought in from the business's calendar (#189): changes here stay in the app */}
      {appt.source === "native" && appt.bookingChannel === "IMPORT" && (
        <span title={t.agenda.importedBadgeHint} className={FILLED_CHIP}>
          <CalendarCheck size={12} strokeWidth={2} aria-hidden="true" />
          {t.agenda.importedBadge}
        </span>
      )}

      {warnings &&
        attention.map(({ key, icon: Icon, label, hint, chipClass }) => (
          <span key={key} title={hint} className={chipClass}>
            <Icon size={12} strokeWidth={2} aria-hidden="true" />
            {label}
          </span>
        ))}

      {/* In person or online: neutral style so it follows the tenant theme in light and dark */}
      {appt.modality && (
        <span className={FILLED_CHIP}>
          {appt.modality === "ONLINE" ? <Video size={12} strokeWidth={2} aria-hidden="true" /> : <MapPin size={12} strokeWidth={2} aria-hidden="true" />}
          {appt.modality === "ONLINE" ? t.agenda.modalityOnline : t.agenda.modalityInPerson}
        </span>
      )}

      {/* Shared space of the service (chairs, a room, a nursing area): tells why several visits share the hour. */}
      {resourceName && (
        <span className={FILLED_CHIP}>
          <Layers size={12} strokeWidth={2} aria-hidden="true" />
          {resourceName}
        </span>
      )}

      {/* Price badge for native consultations */}
      {!isExternal && appt.product && (appt.product.price > 0 || appt.product.priceMode === "ON_REQUEST") ? (
        <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
          {priceViewFor(appt.product, t.price, locale).text}
        </span>
      ) : null}
    </>
  );
}

/**
 * The patient and how to reach them. `roomy` (the panel) gives each contact a full row, easy to tap on a phone;
 * synthetic emails stay hidden in both places.
 */
export function VisitPeople({ appt, roomy = false }: { readonly appt: AppointmentItem; readonly roomy?: boolean }) {
  const { t, lang } = useTranslation();
  const titleText = appt.product?.name ?? t.agenda.consultFallback;
  const patientName = appt.customerName || appt.user?.name || t.agenda.patientFallback;
  const patientPhone = appt.customerPhone;
  const contactEmail = appt.customerEmail || appt.user?.email;
  const isDeleted = Boolean(appt.deletedAt);
  const contactRow = roomy
    ? "flex items-center gap-2.5 min-h-11 -mx-2 px-2 rounded-lg w-full sm:w-auto"
    : "flex items-center gap-1.5 w-fit";
  const linkRow = `${contactRow} text-primary hover:underline`;
  const ageLine = ageLineOf(appt.ageDisplay ?? null, t.agenda, lang === "en" ? "en-US" : "es-MX");
  return (
    <div className={`flex flex-col text-sm ${roomy ? "gap-0.5" : "gap-1"}`}>
      {(roomy || patientName !== titleText) && (
        <span className={`flex items-center gap-1.5 font-medium text-gray-800 dark:text-gray-200 min-w-0 ${roomy ? "text-base mb-1" : ""}`}>
          <User size={14} className="text-gray-400 shrink-0" aria-hidden="true" />
          <span className="break-words min-w-0">{patientName}</span>
        </span>
      )}
      {/* The age as the person gave it (#247): a year with the two ages it can mean, or the age with the day it was said. */}
      {ageLine && (roomy || patientName !== titleText) && (
        <span className="text-xs text-gray-500 dark:text-gray-400 break-words">{ageLine}</span>
      )}
      {appt.ageUnknown && <span className="text-xs text-gray-500 dark:text-gray-400">{t.agenda.ageUnknown}</span>}
      {appt.companionName && (
        <span className="text-xs text-gray-500 dark:text-gray-400 break-words">{fill(t.agenda.companion, { name: appt.companionName })}</span>
      )}
      {appt.referredByKey && (
        <span className="text-xs text-gray-500 dark:text-gray-400">
          {fill(t.agenda.referredBy, { name: appt.referredByName || `+${appt.referredByKey}` })}
        </span>
      )}
      {appt.pet?.name && (
        <span className="text-xs text-gray-500 dark:text-gray-400">
          {t.crm.history.petUi.petsColumn}: {appt.pet.name}
        </span>
      )}
      {patientPhone ? (
        // The destination is decided before the click (#245 D10): the app's chat when the server sent its id, else WhatsApp Web.
        <a
          href={appt.waChatId ? `/admin/whatsapp?chat=${encodeURIComponent(appt.waChatId)}` : `https://wa.me/${patientPhone.replace(/\D/g, "")}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={fill(appt.waChatId ? t.agenda.phoneLink.chat : t.agenda.phoneLink.web, { phone: patientPhone })}
          className={linkRow}
        >
          <Phone size={14} aria-hidden="true" />
          {patientPhone}
        </a>
      ) : null}
      {contactEmail && !isSyntheticEmail(contactEmail) ? (
        <span className={`${contactRow} text-gray-500 dark:text-gray-400 break-all`}>
          <Mail size={14} className="text-gray-400 shrink-0" aria-hidden="true" />
          {contactEmail}
        </span>
      ) : null}
      {!isDeleted && appt.modality === "ONLINE" && appt.meetUrl ? (
        <a href={appt.meetUrl} target="_blank" rel="noopener noreferrer" className={linkRow}>
          <Video size={14} aria-hidden="true" />
          {t.agenda.openMeeting}
        </a>
      ) : null}
    </div>
  );
}

/**
 * The reason, the clinical notes (only for roles with "appointments.notes") and, on a deleted visit, who deleted or
 * restored it. `notesAction` sits beside the clinical notes' title (the panel's "Notas" button).
 */
export function VisitNotes({
  appt,
  canNotes,
  locale,
  full = false,
  notesAction = null,
}: {
  readonly appt: AppointmentItem;
  readonly canNotes: boolean;
  readonly locale: string;
  /** The panel shows the whole clinical note; the list keeps three lines. */
  readonly full?: boolean;
  readonly notesAction?: ReactNode;
}) {
  const { t } = useTranslation();
  const timeZone = useBusinessTimeZone();
  const isDeleted = Boolean(appt.deletedAt);
  const trailLine = (entry: TrailEntry) =>
    fill(entry.action === "DELETED" ? t.agenda.deletedByLine : t.agenda.restoredByLine, {
      name: entry.by || t.agenda.someone,
      date: new Date(entry.at).toLocaleString(locale, { timeZone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }),
    });
  const showClinical = canNotes && Boolean(appt.internalNotes);
  return (
    <>
      {appt.notes && (
        <div className="rounded-lg bg-gray-50 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-800 px-3 py-2.5">
          <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">{t.agenda.reason}</p>
          <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line break-words">{appt.notes}</p>
        </div>
      )}
      {showClinical && (
        <div className="rounded-lg border border-gray-200 dark:border-gray-800 dark:border-primary/30 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2 mb-1">
            <p className="text-xs font-medium text-primary">{t.agenda.clinicalNotes}</p>
            {notesAction}
          </div>
          <p className={`text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line break-words ${full ? "" : "line-clamp-3"}`}>{appt.internalNotes}</p>
        </div>
      )}
      {!showClinical && notesAction}

      {/* Who deleted or restored this visit, and when (oldest first) */}
      {isDeleted && appt.trail && appt.trail.length > 0 && (
        <ul className="text-xs text-gray-500 dark:text-gray-400 space-y-0.5">
          {appt.trail.map((entry) => (
            <li key={`${entry.action}-${entry.at}`}>{trailLine(entry)}</li>
          ))}
        </ul>
      )}
    </>
  );
}

/** A status change can take a few seconds (calendar and WhatsApp): the pressed button says it is working. */
export function useActionLabel(busy: boolean, busyStatus: VisitStatus | null) {
  const { t } = useTranslation();
  return (status: VisitStatus, label: ReactNode) =>
    busy && busyStatus === status ? (
      <>
        <Loader2 size={13} className="animate-spin" aria-hidden="true" />
        {status === "CANCELLED" ? t.agenda.cancelling : t.agenda.working}
      </>
    ) : (
      label
    );
}
