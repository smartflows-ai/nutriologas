"use client";
// src/components/admin/appointments/AppointmentCard.tsx
// One visit in the /admin/citas list (moved out of the page, ticket #103). Native visits get the status buttons,
// Editar and Eliminar; calendar events only open in their calendar and read "En tu calendario" instead of a visit
// status (#210); a deleted visit shows who deleted or restored it and one action, Recuperar.
import { AlertTriangle, CalendarCheck, CalendarDays, CalendarX2, Check, CheckCircle2, ExternalLink, Layers, Mail, MapPin, MessageSquare, Pencil, Phone, RotateCcw, Send, Trash2, User, Video, ShieldAlert, Loader2 } from "lucide-react";
import { useTranslation } from "@/i18n";
import { fill } from "@/lib/utils";
import { priceViewFor } from "@/lib/price-display";
import { reminderNotDelivered } from "@/lib/reminder-badge";
import { isSyntheticEmail } from "@/lib/patient-intake";
import type { AppointmentItem, TrailEntry, VisitStatus } from "./types";
import { useBusinessTimeZone } from "@/components/shared/BusinessTimeZone";
import { clinicDateKeyOf } from "@/lib/clinic-time";
import { needsPermissionBadge } from "@/lib/whatsapp-permission";
import { canOfferConfirm, canOfferReopen, canOfferRestore } from "@/lib/appointment-admin-rules";
import { CANCELLED_IN_CALENDAR, IN_CALENDAR } from "@/lib/agenda-calendar-rows";
import { formatDuration } from "@/lib/duration-units";
import { confirmationState } from "@/lib/confirmation-state";

// Status colors are semantic (pending, confirmed, cancelled), so they stay fixed and do not follow the tenant theme.
const STATUS_STYLE: Record<string, { bg: string; text: string; border: string; dot: string }> = {
  PENDING:   { bg: "bg-gray-500/10",    text: "text-gray-600 dark:text-gray-300", border: "border-gray-500/30", dot: "bg-gray-400" },
  CONFIRMED: { bg: "bg-primary/10",     text: "text-primary",     border: "border-primary/30",     dot: "bg-primary" },
  COMPLETED: { bg: "bg-gray-900/10 dark:bg-white/10", text: "text-gray-900 dark:text-white", border: "border-gray-900/20 dark:border-white/20", dot: "bg-gray-900 dark:bg-white" },
  CANCELLED: { bg: "bg-red-500/10",     text: "text-red-600 dark:text-red-400", border: "border-red-500/20", dot: "bg-red-500" },
  NO_SHOW:   { bg: "bg-gray-500/10",    text: "text-gray-400",    border: "border-gray-500/20",    dot: "bg-gray-300 dark:bg-gray-600" },
};

// A calendar event that is not a visit (#210) has no status color: a neutral tag with a calendar icon and a word.
const CALENDAR_TAG = "bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-200 border-gray-300 dark:border-gray-600";

const EDITABLE: readonly VisitStatus[] = ["PENDING", "CONFIRMED"];

interface Props {
  appt: AppointmentItem;
  locale: string;
  canNotes: boolean;
  /** True while an action on this visit is running: its buttons are disabled. */
  busy: boolean;
  /** The status being saved right now, so its button shows a spinner and "Cancelando…" (QA 2026-11-20). */
  busyStatus?: VisitStatus | null;
  onStatus: (id: string, status: VisitStatus) => void;
  /** Sends the customer the request to confirm by WhatsApp. */
  onRequestConfirmation: (id: string) => void;
  onNotes: (id: string) => void;
  /** Present only for roles that may edit, delete or restore. */
  onEdit?: (appt: AppointmentItem) => void;
  onDelete?: (appt: AppointmentItem) => void;
  onRestore?: (appt: AppointmentItem) => void;
}

const TEXT_ACTION = "inline-flex items-center gap-1 px-2 py-1.5 min-h-11 sm:min-h-0 rounded-xl text-xs transition-colors disabled:opacity-50";

export default function AppointmentCard({ appt, locale, canNotes, busy, busyStatus = null, onStatus, onRequestConfirmation, onNotes, onEdit, onDelete, onRestore }: Props) {
  const { t } = useTranslation();
  const statusLabel: Record<string, string> = {
    PENDING: t.agenda.statusPending,
    CONFIRMED: t.agenda.statusConfirmed,
    COMPLETED: t.agenda.statusCompleted,
    CANCELLED: t.agenda.statusCancelled,
    NO_SHOW: t.agenda.statusNoShow,
    [IN_CALENDAR]: t.agenda.statusInCalendar,
    [CANCELLED_IN_CALENDAR]: t.agenda.statusCancelledInCalendar,
  };

  // Dates and times on the business clock (Tenant.timeZone), never the browser's (ticket #111).
  const timeZone = useBusinessTimeZone();
  const dateObj = new Date(appt.appointmentDate);
  const dateStr = dateObj.toLocaleDateString(locale, { timeZone, weekday: "short", year: "numeric", month: "short", day: "numeric" });
  const timeStr = dateObj.toLocaleTimeString(locale, { timeZone, hour: "2-digit", minute: "2-digit", hour12: true });
  const [dayYear, , dayNumber] = clinicDateKeyOf(dateObj, timeZone).split("-");
  // A status change can take a few seconds (calendar and WhatsApp): the pressed button says it is working.
  const actionLabel = (status: VisitStatus, label: string) =>
    busy && busyStatus === status ? (
      <>
        <Loader2 size={13} className="animate-spin" aria-hidden="true" />
        {status === "CANCELLED" ? t.agenda.cancelling : t.agenda.working}
      </>
    ) : (
      label
    );
  const isExternal = appt.source === "google" || appt.source === "microsoft";
  // An event from the calendar never shows a visit status, whatever its status field says (#210).
  const calendarStatus = isExternal ? (appt.status === CANCELLED_IN_CALENDAR ? CANCELLED_IN_CALENDAR : IN_CALENDAR) : null;
  // An active visit reads by its confirmation facts, never by `status` (the bot books CONFIRMED before anyone answers).
  const isActive = appt.status === "PENDING" || appt.status === "CONFIRMED";
  const confirmation = confirmationState({
    customerConfirmedAt: appt.customerConfirmedAt,
    confirmationRequestedAt: appt.confirmationRequestedAt,
    autoReleasedAt: appt.autoReleasedAt,
  });
  const needsConfirmation = isActive && confirmation !== "confirmed";
  const style = STATUS_STYLE[needsConfirmation ? "PENDING" : appt.status] || STATUS_STYLE.PENDING;
  const activeLabel =
    confirmation === "confirmed" ? t.agenda.statusConfirmed : confirmation === "waiting" ? t.agenda.statusWaiting : t.agenda.statusScheduled;
  const canAsk =
    needsConfirmation &&
    confirmation === "not_asked" &&
    Boolean(appt.customerPhone) &&
    appt.whatsappPermission !== "OPTED_OUT" &&
    new Date(appt.appointmentDate).getTime() > Date.now();
  const patientName = appt.customerName || appt.user?.name || t.agenda.patientFallback;
  const titleText = appt.product?.name ?? t.agenda.consultFallback;
  const patientPhone = appt.customerPhone;
  const contactEmail = appt.customerEmail || appt.user?.email;
  const isDeleted = Boolean(appt.deletedAt);

  const trailLine = (entry: TrailEntry) =>
    fill(entry.action === "DELETED" ? t.agenda.deletedByLine : t.agenda.restoredByLine, {
      name: entry.by || t.agenda.someone,
      date: new Date(entry.at).toLocaleString(locale, { timeZone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }),
    });

  return (
    <div className="card p-5 flex flex-col sm:flex-row sm:flex-wrap items-start gap-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
      {/* Date and time */}
      <div className="flex sm:flex-col items-center sm:items-start gap-3 sm:w-36 shrink-0">
        <div className="w-14 h-14 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex flex-col items-center justify-center text-primary">
          <span className="text-xs font-medium leading-tight">{dateObj.toLocaleDateString(locale, { timeZone, month: "short" })}</span>
          <span className="text-xl font-semibold leading-none">{Number(dayNumber)}</span>
          <span className="text-xs font-medium leading-tight">{dayYear}</span>
        </div>
        <div className="space-y-0.5">
          <p className="text-sm font-semibold text-gray-900 dark:text-white">{timeStr}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">{formatDuration(appt.durationMinutes, t.productUi.durationUnits)}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 capitalize">{dateStr}</p>
        </div>
      </div>

      {/* Service, patient and notes */}
      <div className="flex-1 w-full min-w-0 sm:min-w-[14rem] space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="font-semibold text-gray-900 dark:text-white break-words">{titleText}</h3>

          {/* Integration source badge */}
          {appt.source === "google" && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-50 text-gray-700 dark:bg-gray-800 dark:text-gray-300 border border-gray-200 dark:border-gray-700">
              <svg className="w-2.5 h-2.5" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
              </svg>
              Google Calendar
            </span>
          )}
          {appt.source === "microsoft" && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-50 text-gray-700 dark:bg-gray-800 dark:text-gray-300 border border-gray-200 dark:border-gray-700">
              Outlook
            </span>
          )}

          {/* Brought in from the business's calendar (#189): changes here stay in the app */}
          {appt.source === "native" && appt.bookingChannel === "IMPORT" && (
            <span
              title={t.agenda.importedBadgeHint}
              className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800"
            >
              <CalendarCheck size={12} strokeWidth={2} aria-hidden="true" />
              {t.agenda.importedBadge}
            </span>
          )}

          {/* An imported visit reopened after its event was deleted on cancel (P12, owner Q24): it holds its hour here */}
          {appt.source === "native" && appt.bookingChannel === "IMPORT" && !appt.externalEventId && appt.status !== "CANCELLED" && (
            <span
              title={t.agenda.importedNoEventHint}
              className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800"
            >
              <CalendarX2 size={12} strokeWidth={2} aria-hidden="true" />
              {t.agenda.importedNoEvent}
            </span>
          )}

          {/* A calendar event left at another time than its imported visit (plan v14, owner Q28): the app's time is the right one */}
          {isExternal && appt.importMismatch && (
            <span
              title={t.agenda.importMismatchHint}
              className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800"
            >
              <AlertTriangle size={12} strokeWidth={2} aria-hidden="true" />
              {t.agenda.importMismatch}
            </span>
          )}

          {/* Reminder that failed to send: neutral style so it follows the tenant theme in light and dark */}
          {!isDeleted && reminderNotDelivered(appt) && (
            <span
              title={fill(t.agenda.reminderNotDeliveredHint, { count: appt.reminderAttempts ?? 0 })}
              className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800"
            >
              <AlertTriangle size={12} strokeWidth={2} aria-hidden="true" />
              {t.agenda.reminderNotDelivered}
            </span>
          )}

          {/* Holes 4 and 5: no WhatsApp permission, or the patient asked not to receive messages. Icon and word, neutral. */}
          {needsPermissionBadge(appt.whatsappPermission ?? "YES", { status: appt.status, customerPhone: appt.customerPhone, deleted: isDeleted }) && (
            <span
              title={appt.whatsappPermission === "OPTED_OUT" ? t.crm.waRisk.optedOutHint : t.crm.waRisk.noPermissionHint}
              className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200"
            >
              <ShieldAlert size={12} strokeWidth={2} aria-hidden="true" />
              {appt.whatsappPermission === "OPTED_OUT" ? t.crm.waRisk.optedOutBadge : t.crm.waRisk.noPermissionBadge}
            </span>
          )}

          {/* In person or online: neutral style so it follows the tenant theme in light and dark */}
          {appt.modality && (
            <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800">
              {appt.modality === "ONLINE" ? <Video size={12} strokeWidth={2} aria-hidden="true" /> : <MapPin size={12} strokeWidth={2} aria-hidden="true" />}
              {appt.modality === "ONLINE" ? t.agenda.modalityOnline : t.agenda.modalityInPerson}
            </span>
          )}

          {/* Shared space of the service (chairs, a room, a nursing area): tells why several visits share the hour. */}
          {appt.product?.resources?.[0]?.resource.name && (
            <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800">
              <Layers size={12} strokeWidth={2} aria-hidden="true" />
              {appt.product.resources[0].resource.name}
            </span>
          )}

          {/* Price badge for native consultations */}
          {!isExternal && appt.product && (appt.product.price > 0 || appt.product.priceMode === "ON_REQUEST") ? (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
              {priceViewFor(appt.product, t.price, locale).text}
            </span>
          ) : null}
        </div>

        <div className="flex flex-col gap-1 text-sm">
          {patientName !== titleText && (
            <span className="flex items-center gap-1.5 font-medium text-gray-800 dark:text-gray-200 min-w-0">
              <User size={14} className="text-gray-400 shrink-0" />
              <span className="break-words min-w-0">{patientName}</span>
              {appt.customerAge != null && (
                <span className="font-normal text-gray-500 dark:text-gray-400 shrink-0">{fill(t.agenda.ageYears, { age: appt.customerAge })}</span>
              )}
            </span>
          )}
          {appt.ageUnknown && (
            <span className="text-xs text-gray-500 dark:text-gray-400">{t.agenda.ageUnknown}</span>
          )}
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
            <a
              href={`https://wa.me/${patientPhone.replace(/\D/g, "")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-primary hover:underline w-fit"
            >
              <Phone size={14} />
              {patientPhone}
            </a>
          ) : null}
          {contactEmail && !isSyntheticEmail(contactEmail) ? (
            <span className="flex items-center gap-1.5 text-gray-500 dark:text-gray-400 break-all">
              <Mail size={14} className="text-gray-400 shrink-0" />
              {contactEmail}
            </span>
          ) : null}
          {!isDeleted && appt.modality === "ONLINE" && appt.meetUrl ? (
            <a href={appt.meetUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-primary hover:underline w-fit">
              <Video size={14} aria-hidden="true" />
              {t.agenda.openMeeting}
            </a>
          ) : null}
        </div>

        {appt.notes && (
          <div className="rounded-lg bg-gray-50 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-800 px-3 py-2.5">
            <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">{t.agenda.reason}</p>
            <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line break-words">{appt.notes}</p>
          </div>
        )}
        {canNotes && appt.internalNotes && (
          <div className="rounded-lg border border-gray-200 dark:border-gray-800 dark:border-primary/30 px-3 py-2.5">
            <p className="text-xs font-medium text-primary mb-1">{t.agenda.clinicalNotes}</p>
            <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line break-words line-clamp-3">{appt.internalNotes}</p>
          </div>
        )}

        {/* Who deleted or restored this visit, and when (oldest first) */}
        {isDeleted && appt.trail && appt.trail.length > 0 && (
          <ul className="text-xs text-gray-500 dark:text-gray-400 space-y-0.5">
            {appt.trail.map((entry) => (
              <li key={`${entry.action}-${entry.at}`}>{trailLine(entry)}</li>
            ))}
          </ul>
        )}
      </div>

      {/* Status + actions */}
      <div className="flex flex-col items-end gap-2 shrink-0 w-full sm:w-auto sm:max-w-[16rem] sm:ml-auto">
        <div className="flex items-center gap-2">
          {calendarStatus ? (
            <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${CALENDAR_TAG}`}>
              {calendarStatus === CANCELLED_IN_CALENDAR ? (
                <CalendarX2 size={12} aria-hidden="true" />
              ) : (
                <CalendarDays size={12} aria-hidden="true" />
              )}
              {statusLabel[calendarStatus]}
            </span>
          ) : (
            <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${style.bg} ${style.text} ${style.border}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
              {isActive ? activeLabel : statusLabel[appt.status] || statusLabel.PENDING}
            </span>
          )}
          {!isExternal && !isDeleted && canNotes && (
            <button onClick={() => onNotes(appt.id)} className="text-xs text-primary hover:underline flex items-center gap-1 font-semibold">
              <MessageSquare size={12} />
              {appt.internalNotes ? t.agenda.edit : t.agenda.notes}
            </button>
          )}
        </div>

        {isDeleted ? (
          onRestore && canOfferRestore(new Date(appt.appointmentDate), new Date()) && (
            <button
              disabled={busy}
              onClick={() => onRestore(appt)}
              className="px-3 py-1.5 min-h-11 sm:min-h-0 rounded-xl bg-primary hover:opacity-90 text-[color:var(--on-primary)] font-semibold text-xs flex items-center gap-1 transition-colors disabled:opacity-50"
            >
              <RotateCcw size={13} aria-hidden="true" />
              {t.agenda.restoreAction}
            </button>
          )
        ) : (
          <div className="flex items-center gap-1.5 justify-end flex-wrap">
            {/* External event direct link */}
            {isExternal && appt.htmlLink && (
              <a
                href={appt.htmlLink}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 font-semibold text-xs flex items-center gap-1.5 transition-colors"
              >
                <span>{t.agenda.openCalendar}</span>
                <ExternalLink size={12} />
              </a>
            )}

            {/* Native appointment status buttons */}
            {!isExternal && canOfferConfirm(appt.status, confirmation === "confirmed", new Date(appt.appointmentDate), new Date()) && (
              <button
                disabled={busy}
                onClick={() => onStatus(appt.id, "CONFIRMED")}
                className="px-3 py-1.5 min-h-11 sm:min-h-0 rounded-xl bg-primary hover:bg-secondary text-[color:var(--on-primary)] font-semibold text-xs flex items-center gap-1 transition-colors disabled:opacity-50"
              >
                {busy && busyStatus === "CONFIRMED" ? actionLabel("CONFIRMED", t.agenda.confirm) : (
                  <>
                    <Check size={13} />
                    {t.agenda.confirm}
                  </>
                )}
              </button>
            )}
            {!isExternal && canAsk && (
              <button
                disabled={busy}
                onClick={() => onRequestConfirmation(appt.id)}
                className={`${TEXT_ACTION} border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800`}
              >
                <Send size={12} aria-hidden="true" />
                {t.agenda.requestConfirmation}
              </button>
            )}
            {!isExternal && appt.status === "CONFIRMED" && (
              <>
                <button
                  disabled={busy}
                  onClick={() => onStatus(appt.id, "COMPLETED")}
                  className="px-3 py-1.5 min-h-11 sm:min-h-0 rounded-xl border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 font-semibold text-xs flex items-center gap-1 transition-colors disabled:opacity-50"
                >
                  {busy && busyStatus === "COMPLETED" ? actionLabel("COMPLETED", t.agenda.attended) : (
                    <>
                      <CheckCircle2 size={13} />
                      {t.agenda.attended}
                    </>
                  )}
                </button>
                <button
                  disabled={busy}
                  onClick={() => onStatus(appt.id, "NO_SHOW")}
                  className="px-2 py-1.5 rounded-xl text-gray-500 text-xs hover:underline transition-all disabled:opacity-50 inline-flex items-center gap-1"
                >
                  {actionLabel("NO_SHOW", t.agenda.noShow)}
                </button>
              </>
            )}
            {!isExternal && isActive && (
              <button
                disabled={busy}
                onClick={() => onStatus(appt.id, "CANCELLED")}
                aria-busy={busy && busyStatus === "CANCELLED"}
                className="px-2 py-1.5 rounded-xl text-red-600 dark:text-red-400 text-xs hover:underline transition-all disabled:opacity-50 inline-flex items-center gap-1"
              >
                {actionLabel("CANCELLED", t.agenda.cancel)}
              </button>
            )}
            {!isExternal &&
              (appt.status === "COMPLETED" || appt.status === "CANCELLED" || appt.status === "NO_SHOW") &&
              canOfferReopen(appt.status, new Date(appt.appointmentDate), new Date()) && (
              <button
                disabled={busy}
                onClick={() => onStatus(appt.id, "CONFIRMED")}
                className="px-2.5 py-1 rounded-lg text-xs text-gray-500 hover:text-gray-800 hover:bg-gray-100 transition-colors disabled:opacity-50 inline-flex items-center gap-1"
              >
                {actionLabel("CONFIRMED", t.agenda.reopen)}
              </button>
            )}
          </div>
        )}

        {/* Edit and delete (ticket #103): native visits only */}
        {!isExternal && !isDeleted && (onEdit || onDelete) && (
          <div className="flex items-center gap-1 justify-end">
            {onEdit && (EDITABLE as readonly string[]).includes(appt.status) && (
              <button
                disabled={busy}
                onClick={() => onEdit(appt)}
                className={`${TEXT_ACTION} text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800`}
              >
                <Pencil size={12} aria-hidden="true" />
                {t.agenda.editAction}
              </button>
            )}
            {onDelete && (
              <button
                disabled={busy}
                onClick={() => onDelete(appt)}
                className={`${TEXT_ACTION} text-red-600 dark:text-red-400 hover:bg-gray-100 dark:hover:bg-gray-800`}
              >
                <Trash2 size={12} aria-hidden="true" />
                {t.agenda.deleteAction}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
