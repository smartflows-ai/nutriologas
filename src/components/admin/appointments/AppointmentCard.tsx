"use client";
// src/components/admin/appointments/AppointmentCard.tsx
// One visit in the /admin/citas list (moved out of the page, ticket #103). Native visits get the status buttons,
// Editar and Eliminar; calendar events only open in their calendar and read "En tu calendario" instead of a visit
// status (#210); a deleted visit shows who deleted or restored it and one action, Recuperar.
// Its pieces (status, labels, patient, notes) live in ./VisitParts and its buttons in src/lib/visit-actions.ts, shared
// with the calendar's detail panel (#225).
import Link from "next/link";
import type { ReactNode } from "react";
import { CalendarArrowDown, Check, CheckCircle2, ExternalLink, MessageSquare, Pencil, RotateCcw, Send, Trash2 } from "lucide-react";
import { useTranslation } from "@/i18n";
import type { AppointmentItem, VisitStatus } from "./types";
import { useBusinessTimeZone } from "@/components/shared/BusinessTimeZone";
import { clinicDateKeyOf } from "@/lib/clinic-time";
import { formatDuration } from "@/lib/duration-units";
import { visitActionsOf } from "@/lib/visit-actions";
import { StatusChip, VisitBadges, VisitNotes, VisitPeople, isCalendarRow, useActionLabel } from "./VisitParts";

export interface VisitViewProps {
  appt: AppointmentItem;
  locale: string;
  canNotes: boolean;
  /** True while an action on this visit is running: its buttons are disabled. */
  busy: boolean;
  /** The status being saved right now, so its button shows a spinner and "Cancelando…" (QA 2026-11-20). */
  busyStatus?: VisitStatus | null;
  /** Every status change; "Cancelar" goes through the page's question first (#225, owner 2026-12-20). */
  onStatus: (id: string, status: VisitStatus) => void;
  /** Sends the customer the request to confirm by WhatsApp. */
  onRequestConfirmation: (id: string) => void;
  onNotes: (id: string) => void;
  /** Present only for roles that may edit, delete or restore. */
  onEdit?: (appt: AppointmentItem) => void;
  onDelete?: (appt: AppointmentItem) => void;
  onRestore?: (appt: AppointmentItem) => void;
  /** Where "Importar" leads for a calendar event (#225), or null where it does not show (import-focus.ts). */
  importHref?: string | null;
  /** The fixes of an event marked "No coincide con la cita" (#225, MismatchFix), shown with the event's buttons. */
  mismatchFix?: ReactNode;
  /** Present for roles that may move visits: "Color" in the panel saves, then the page reads again (plan color-de-cita). */
  onColorChanged?: () => void;
}

const TEXT_ACTION = "inline-flex items-center gap-1 px-2 py-1.5 min-h-11 sm:min-h-0 rounded-xl text-xs transition-colors disabled:opacity-50";

export default function AppointmentCard({ appt, locale, canNotes, busy, busyStatus = null, onStatus, onRequestConfirmation, onNotes, onEdit, onDelete, onRestore, importHref = null, mismatchFix = null }: VisitViewProps) {
  const { t } = useTranslation();
  // Dates and times on the business clock (Tenant.timeZone), never the browser's (ticket #111).
  const timeZone = useBusinessTimeZone();
  const dateObj = new Date(appt.appointmentDate);
  const dateStr = dateObj.toLocaleDateString(locale, { timeZone, weekday: "short", year: "numeric", month: "short", day: "numeric" });
  const timeStr = dateObj.toLocaleTimeString(locale, { timeZone, hour: "2-digit", minute: "2-digit", hour12: true });
  const [dayYear, , dayNumber] = clinicDateKeyOf(dateObj, timeZone).split("-");
  const actionLabel = useActionLabel(busy, busyStatus);
  const isExternal = isCalendarRow(appt);
  const isDeleted = Boolean(appt.deletedAt);
  // Which buttons exist: one rule for the list and the calendar's panel (src/lib/visit-actions.ts).
  const actions = visitActionsOf(
    appt,
    { canNotes, canEdit: Boolean(onEdit), canDelete: Boolean(onDelete), canRestore: Boolean(onRestore), canImport: Boolean(importHref) },
    new Date(),
  );
  const has = (key: (typeof actions)[number]) => actions.includes(key);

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
          <h3 className="font-semibold text-gray-900 dark:text-white break-words">{appt.product?.name ?? t.agenda.consultFallback}</h3>
          <VisitBadges appt={appt} locale={locale} warnings />
        </div>
        <VisitPeople appt={appt} />
        <VisitNotes appt={appt} canNotes={canNotes} locale={locale} />
      </div>

      {/* Status + actions */}
      <div className="flex flex-col items-end gap-2 shrink-0 w-full sm:w-auto sm:max-w-[16rem] sm:ml-auto">
        <div className="flex items-center gap-2">
          <StatusChip appt={appt} />
          {has("notes") && (
            <button onClick={() => onNotes(appt.id)} className="text-xs text-primary hover:underline flex items-center gap-1 font-semibold">
              <MessageSquare size={12} />
              {appt.internalNotes ? t.agenda.edit : t.agenda.notes}
            </button>
          )}
        </div>

        {isDeleted ? (
          onRestore && has("restore") && (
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
            {/* #225: bring this event into Citas, on the import screen with this row marked. */}
            {importHref && has("import") && (
              <Link
                href={importHref}
                className="px-3 py-1.5 min-h-11 sm:min-h-0 rounded-xl bg-primary hover:opacity-90 text-[color:var(--on-primary)] font-semibold text-xs flex items-center gap-1.5 transition-colors"
              >
                <CalendarArrowDown size={13} aria-hidden="true" />
                {t.agenda.importThisEvent}
              </Link>
            )}

            {(isExternal || appt.calendarMismatch) && mismatchFix}

            {/* External event direct link */}
            {has("openCalendar") && (
              <a
                href={appt.htmlLink ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 font-semibold text-xs flex items-center gap-1.5 transition-colors"
              >
                <span>{t.agenda.openCalendar}</span>
                <ExternalLink size={12} />
              </a>
            )}

            {/* Native appointment status buttons */}
            {has("confirm") && (
              <button
                disabled={busy}
                onClick={() => onStatus(appt.id, "CONFIRMED")}
                className="px-3 py-1.5 min-h-11 sm:min-h-0 rounded-xl bg-primary hover:bg-secondary text-[color:var(--on-primary)] font-semibold text-xs flex items-center gap-1 transition-colors disabled:opacity-50"
              >
                {actionLabel(
                  "CONFIRMED",
                  <>
                    <Check size={13} />
                    {t.agenda.confirm}
                  </>,
                )}
              </button>
            )}
            {has("ask") && (
              <button
                disabled={busy}
                onClick={() => onRequestConfirmation(appt.id)}
                className={`${TEXT_ACTION} border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800`}
              >
                <Send size={12} aria-hidden="true" />
                {t.agenda.requestConfirmation}
              </button>
            )}
            {has("attended") && (
              <button
                disabled={busy}
                onClick={() => onStatus(appt.id, "COMPLETED")}
                className="px-3 py-1.5 min-h-11 sm:min-h-0 rounded-xl border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 font-semibold text-xs flex items-center gap-1 transition-colors disabled:opacity-50"
              >
                {actionLabel(
                  "COMPLETED",
                  <>
                    <CheckCircle2 size={13} />
                    {t.agenda.attended}
                  </>,
                )}
              </button>
            )}
            {has("noShow") && (
              <button
                disabled={busy}
                onClick={() => onStatus(appt.id, "NO_SHOW")}
                className="px-2 py-1.5 rounded-xl text-gray-500 text-xs hover:underline transition-all disabled:opacity-50 inline-flex items-center gap-1"
              >
                {actionLabel("NO_SHOW", t.agenda.noShow)}
              </button>
            )}
            {has("cancel") && (
              <button
                disabled={busy}
                onClick={() => onStatus(appt.id, "CANCELLED")}
                aria-busy={busy && busyStatus === "CANCELLED"}
                className="px-2 py-1.5 rounded-xl text-red-600 dark:text-red-400 text-xs hover:underline transition-all disabled:opacity-50 inline-flex items-center gap-1"
              >
                {actionLabel("CANCELLED", t.agenda.cancel)}
              </button>
            )}
            {has("reopen") && (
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
        {(has("edit") || has("delete")) && (
          <div className="flex items-center gap-1 justify-end">
            {onEdit && has("edit") && (
              <button
                disabled={busy}
                onClick={() => onEdit(appt)}
                className={`${TEXT_ACTION} text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800`}
              >
                <Pencil size={12} aria-hidden="true" />
                {t.agenda.editAction}
              </button>
            )}
            {onDelete && has("delete") && (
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
