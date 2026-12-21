"use client";
// src/components/admin/appointments/calendar/VisitDetail.tsx
// One visit in the calendar's detail panel (#225, owner 2026-12-20): read from top to bottom, with the buttons at the
// panel's foot. The list keeps its wide card (AppointmentCard); both use the same pieces (../VisitParts) and the same
// rule for which buttons exist (src/lib/visit-actions.ts). Only the level of each button is the panel's own:
// - top: status, the service, and when (the whole range on one line; "Todo el día" for an all-day event);
// - the labels, then the ones that ask for attention with their explanation (a phone has no hover);
// - the patient and how to reach them, then the reason and the clinical notes;
// - "Cancelar" and "Eliminar" apart at the end of the content, away from the thumb (arch);
// - the main buttons at the foot, held in place while the content scrolls, except on a short screen (a phone
//   turned sideways), where they follow the content so they never cover it.
import Link from "next/link";
import type { ReactNode } from "react";
import { CalendarArrowDown, Check, CheckCircle2, Clock, ExternalLink, Inbox, MessageSquare, Pencil, RotateCcw, Send, Trash2, UserX, X } from "lucide-react";
import { useTranslation } from "@/i18n";
import { useBusinessTimeZone } from "@/components/shared/BusinessTimeZone";
import { whenLineOf } from "@/lib/visit-when";
import { shownBookingChannel } from "@/lib/booking-channel-label";
import { panelActionsOf, visitActionsOf, type VisitActionKey } from "@/lib/visit-actions";
import { StatusChip, VisitBadges, VisitNotes, VisitPeople, isCalendarRow, useActionLabel, useVisitWarnings } from "../VisitParts";
import type { VisitViewProps } from "../AppointmentCard";
import VisitColorPicker from "../VisitColorPicker";

const BUTTON = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold transition-colors disabled:opacity-50";
const FILL = `${BUTTON} bg-primary text-[color:var(--on-primary)] hover:opacity-90`;
const LINE = `${BUTTON} border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-800`;
const DANGER = "inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50";

export default function VisitDetail({ appt, locale, canNotes, busy, busyStatus = null, onStatus, onRequestConfirmation, onNotes, onEdit, onDelete, onRestore, importHref = null, mismatchFix = null, onColorChanged }: VisitViewProps) {
  const { t } = useTranslation();
  const zone = useBusinessTimeZone();
  const actionLabel = useActionLabel(busy, busyStatus);
  const warnings = useVisitWarnings(appt);
  const isExternal = isCalendarRow(appt);
  const now = new Date();
  const keys = visitActionsOf(
    appt,
    { canNotes, canEdit: Boolean(onEdit), canDelete: Boolean(onDelete), canRestore: Boolean(onRestore), canImport: Boolean(importHref) },
    now,
  );
  const tiers = panelActionsOf(keys, appt, now);
  const title = appt.product?.name ?? t.agenda.consultFallback;
  // By which means the visit was created (#245 D9): a fact of origin, shown also for a cancelled or deleted visit.
  const channel = shownBookingChannel(appt);
  const when = whenLineOf(appt, locale, zone, t.agenda.detail.allDay, t.productUi.durationUnits);
  // "Color" (plan color-de-cita): an active visit still to come whose Google event was read; the server checks again.
  const colorView = appt.calendarColor;
  const canPaint =
    !!onColorChanged &&
    !!colorView &&
    !appt.deletedAt &&
    (appt.status === "PENDING" || appt.status === "CONFIRMED") &&
    new Date(appt.appointmentDate).getTime() > now.getTime();

  /** One button in the given look (the first main one is filled with the business's color). */
  const button = (key: VisitActionKey, look: string): ReactNode => {
    switch (key) {
      case "confirm":
        return (
          <button key={key} type="button" disabled={busy} onClick={() => onStatus(appt.id, "CONFIRMED")} className={look}>
            {actionLabel("CONFIRMED", <><Check size={15} aria-hidden="true" />{t.agenda.confirm}</>)}
          </button>
        );
      case "ask":
        return (
          <button key={key} type="button" disabled={busy} onClick={() => onRequestConfirmation(appt.id)} className={look}>
            <Send size={14} aria-hidden="true" />
            {t.agenda.requestConfirmation}
          </button>
        );
      case "attended":
        return (
          <button key={key} type="button" disabled={busy} onClick={() => onStatus(appt.id, "COMPLETED")} className={look}>
            {actionLabel("COMPLETED", <><CheckCircle2 size={15} aria-hidden="true" />{t.agenda.attended}</>)}
          </button>
        );
      case "noShow":
        return (
          <button key={key} type="button" disabled={busy} onClick={() => onStatus(appt.id, "NO_SHOW")} className={look}>
            {actionLabel("NO_SHOW", <><UserX size={15} aria-hidden="true" />{t.agenda.noShow}</>)}
          </button>
        );
      case "reopen":
        return (
          <button key={key} type="button" disabled={busy} onClick={() => onStatus(appt.id, "CONFIRMED")} className={look}>
            {actionLabel("CONFIRMED", <><RotateCcw size={15} aria-hidden="true" />{t.agenda.reopen}</>)}
          </button>
        );
      case "restore":
        return onRestore ? (
          <button key={key} type="button" disabled={busy} onClick={() => onRestore(appt)} className={look}>
            <RotateCcw size={15} aria-hidden="true" />
            {t.agenda.restoreAction}
          </button>
        ) : null;
      case "import":
        return importHref ? (
          <Link key={key} href={importHref} className={look}>
            <CalendarArrowDown size={15} aria-hidden="true" />
            {t.agenda.importThisEvent}
          </Link>
        ) : null;
      case "openCalendar":
        return (
          <a key={key} href={appt.htmlLink ?? undefined} target="_blank" rel="noopener noreferrer" className={look}>
            {t.agenda.openCalendar}
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        );
      case "edit":
        return onEdit ? (
          <button key={key} type="button" disabled={busy} onClick={() => onEdit(appt)} className={look}>
            <Pencil size={14} aria-hidden="true" />
            {t.agenda.editAction}
          </button>
        ) : null;
      case "cancel":
        return (
          <button key={key} type="button" disabled={busy} onClick={() => onStatus(appt.id, "CANCELLED")} aria-busy={busy && busyStatus === "CANCELLED"} className={look}>
            {actionLabel("CANCELLED", <><X size={15} aria-hidden="true" />{t.agenda.cancel}</>)}
          </button>
        );
      case "delete":
        return onDelete ? (
          <button key={key} type="button" disabled={busy} onClick={() => onDelete(appt)} className={look}>
            <Trash2 size={14} aria-hidden="true" />
            {t.agenda.deleteAction}
          </button>
        ) : null;
      default:
        return null;
    }
  };

  const notesButton = tiers.notes.length > 0 && (
    <button
      type="button"
      onClick={() => onNotes(appt.id)}
      className="inline-flex min-h-11 sm:min-h-0 items-center gap-1.5 self-start text-sm font-semibold text-primary hover:underline"
    >
      <MessageSquare size={14} aria-hidden="true" />
      {appt.internalNotes ? t.agenda.edit : t.agenda.notes}
    </button>
  );
  const hasFoot = tiers.primary.length > 0 || tiers.secondary.length > 0;

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex-1 space-y-6 px-5 pt-5 pb-6">
        <header className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip appt={appt} />
            {appt.deletedAt && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-gray-300 dark:border-gray-600 px-2.5 py-1 text-xs font-semibold text-gray-700 dark:text-gray-200">
                <Trash2 size={12} aria-hidden="true" />
                {t.agenda.calendarView.legendDeleted}
              </span>
            )}
          </div>
          <h3 className="text-xl font-semibold leading-snug text-gray-900 dark:text-white break-words [text-wrap:balance]">{title}</h3>
          <p className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
            <Clock size={16} className="mt-0.5 shrink-0 text-gray-400" aria-hidden="true" />
            <span className="first-letter:uppercase">{when}</span>
          </p>
          {channel && (
            <p className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
              <Inbox size={16} className="mt-0.5 shrink-0 text-gray-400" aria-hidden="true" />
              <span className="min-w-0 break-words">
                <span className="text-gray-500 dark:text-gray-400">{t.agenda.bookingChannel.label}: </span>
                {t.agenda.bookingChannel[channel]}
              </span>
            </p>
          )}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <VisitBadges appt={appt} locale={locale} warnings={false} />
          </div>
        </header>

        {warnings.length > 0 && (
          <ul className="space-y-2">
            {warnings.map(({ key, icon: Icon, label, hint }) => (
              <li key={key} className="flex items-start gap-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 px-3.5 py-3">
                <Icon size={16} className="mt-0.5 shrink-0 text-gray-600 dark:text-gray-300" aria-hidden="true" />
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-gray-900 dark:text-white">{label}</p>
                  <p className="text-sm text-gray-600 dark:text-gray-300">{hint}</p>
                  {/* "No coincide": its two fixes live with the explanation they answer. */}
                  {(key === "mismatch" || key === "nativeMismatch" || key === "noEvent") && mismatchFix && <div className="flex flex-wrap items-center gap-2 pt-2.5 [&_p]:text-left">{mismatchFix}</div>}
                </div>
              </li>
            ))}
          </ul>
        )}

        {isExternal ? (
          <VisitPeople appt={appt} />
        ) : (
          <section aria-labelledby={`visit-patient-${appt.id}`} className="space-y-2">
            <h4 id={`visit-patient-${appt.id}`} className="text-sm font-semibold text-gray-500 dark:text-gray-400">
              {t.agenda.detail.patient}
            </h4>
            <VisitPeople appt={appt} roomy />
          </section>
        )}

        <div className="flex flex-col gap-3">
          <VisitNotes appt={appt} canNotes={canNotes} locale={locale} full notesAction={notesButton || null} />
        </div>

        {canPaint && colorView && onColorChanged && <VisitColorPicker appt={appt} view={colorView} onChanged={onColorChanged} />}

        {tiers.danger.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 dark:border-gray-800 pt-4">
            {tiers.danger.map((key) => button(key, DANGER))}
          </div>
        )}
      </div>

      {hasFoot && (
        <div className="sticky bottom-0 [@media(max-height:560px)]:static border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2">
          {tiers.primary.length > 0 && (
            <div className="flex flex-wrap gap-2 [&>*]:flex-1 [&>*]:basis-[10rem]">
              {tiers.primary.map((key, index) => button(key, index === 0 ? FILL : LINE))}
            </div>
          )}
          {tiers.secondary.length > 0 && (
            <div className="flex flex-wrap gap-2 [&>*]:flex-1 [&>*]:basis-[7rem]">
              {tiers.secondary.map((key) => button(key, LINE))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
