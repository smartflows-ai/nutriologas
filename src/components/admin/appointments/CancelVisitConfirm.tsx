"use client";
// src/components/admin/appointments/CancelVisitConfirm.tsx
// "¿Cancelar la cita?" (#225, owner 2026-12-20): cancelling changes the calendar and may tell the patient, so it asks
// first, in the list and in the calendar's panel alike. Nothing is sent until "Sí, cancelar". No button is called
// only "Cancelar" here: "No, regresar" closes the question and keeps the visit. The WhatsApp line shows only when the
// server says the cancellation notice would be tried (cancelNoticeOf, the same rule as notifyCancelledFromPanel).
import { useRef } from "react";
import { CalendarX2, Loader2, MessageCircle } from "lucide-react";
import { useTranslation } from "@/i18n";
import { useTopDialog } from "./calendar/useTopDialog";
import type { AppointmentItem } from "./types";

interface Props {
  readonly visit: AppointmentItem;
  readonly zone: string;
  readonly locale: string;
  readonly busy: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

const BUTTON = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold transition-colors disabled:opacity-50";

export default function CancelVisitConfirm({ visit, zone, locale, busy, onConfirm, onCancel }: Props) {
  const { t } = useTranslation();
  const tc = t.agenda.cancelAsk;
  const dialogRef = useRef<HTMLDivElement>(null);
  // Escape and the backdrop close only this question, and do nothing while it saves.
  useTopDialog(dialogRef, onCancel, busy);
  // One "Sí, cancelar" sends one request, even on a double tap before the button turns busy.
  const sentRef = useRef(false);
  const confirm = () => {
    if (sentRef.current || busy) return;
    sentRef.current = true;
    onConfirm();
  };
  const when = new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(visit.appointmentDate));
  const patient = visit.customerName || visit.user?.name || t.agenda.patientFallback;
  const service = visit.product?.name ?? t.agenda.consultFallback;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4"
      style={{ fontFamily: "var(--font-family-base), system-ui, sans-serif" }}
      onClick={() => !busy && onCancel()}
    >
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="cancel-visit-title"
        aria-describedby="cancel-visit-facts"
        aria-busy={busy}
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <CalendarX2 size={20} className="mt-0.5 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
          <h2 id="cancel-visit-title" className="text-base font-semibold text-gray-900 dark:text-white">
            {tc.title}
          </h2>
        </div>

        <dl id="cancel-visit-facts" className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-gray-500 dark:text-gray-400">{tc.patient}</dt>
          <dd className="font-medium text-gray-900 dark:text-white break-words">{patient}</dd>
          <dt className="text-gray-500 dark:text-gray-400">{tc.service}</dt>
          <dd className="text-gray-800 dark:text-gray-100 break-words">{service}</dd>
          <dt className="text-gray-500 dark:text-gray-400">{tc.when}</dt>
          <dd className="text-gray-800 dark:text-gray-100 first-letter:uppercase">{when}</dd>
        </dl>

        {visit.cancelNotice === true && (
          <p className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-200">
            <MessageCircle size={16} className="mt-0.5 shrink-0 text-gray-500" aria-hidden="true" />
            <span>{tc.whatsapp}</span>
          </p>
        )}

        {/* On a phone "No, regresar" sits at the bottom, under the thumb; "Sí, cancelar" stays above it. */}
        <div className="flex flex-col sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={confirm}
            className={`${BUTTON} border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10`}
          >
            {busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}
            {busy ? t.agenda.cancelling : tc.yes}
          </button>
          <button
            type="button"
            data-main
            disabled={busy}
            onClick={onCancel}
            className={`${BUTTON} bg-primary text-[color:var(--on-primary)] hover:opacity-90`}
          >
            {tc.no}
          </button>
        </div>
      </div>
    </div>
  );
}
