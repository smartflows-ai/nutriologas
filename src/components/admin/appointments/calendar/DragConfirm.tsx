"use client";
// src/components/admin/appointments/calendar/DragConfirm.tsx
// Ticket #225 part 3: the question after a visit is dropped on another time or stretched on the agenda calendar.
// It shows the time before and after, and only promises what will really happen (agenda-drag.ts): a WhatsApp notice
// only on a move the server would try, the calendar's email to the guest on both. Cancelar puts the visit back.
// A refused time shows the server's reason and its free times; a person who may overbook can save it anyway.
// There is no undo: the visit is saved only after "Mover" or "Guardar".
// Also used by "Usar la hora de tu calendario" on a mismatched event (MismatchFix): there the free times are not
// offered (another time would not match the event either, arch), and the minutes show whenever the length changes.
import { useRef, useState } from "react";
import { CalendarClock, Mail, MessageCircle, RotateCcw } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import { fill } from "@/lib/utils";
import { withNoticeChoice } from "@/lib/move-notice-choice";
import { alternativeBodyOf, dragLinesOf, type DragKind, type DragNotices, type DragTimes } from "@/lib/agenda-drag";
import { AlternativesPicker } from "../SlotGrid";
import { REFUSED_WITH_TIMES } from "../useAppointmentForm";
import type { FreeSlot } from "../types";
import { useTopDialog } from "./useTopDialog";

export interface PendingDrag {
  readonly kind: DragKind;
  readonly visitId: string;
  readonly name: string;
  readonly before: DragTimes;
  readonly after: DragTimes;
  /** What dragChangeOf decided to send. */
  readonly body: Readonly<Record<string, unknown>>;
  readonly notices: DragNotices | undefined;
  /** Confirmed, or waiting for the patient's answer: a new start puts it back to "Agendada". */
  readonly wasAsked: boolean;
}

interface Props {
  readonly pending: PendingDrag;
  readonly zone: string;
  readonly locale: string;
  readonly canOverbook: boolean;
  /** Another title than the drag's ("Mover cita" / "Cambiar duración"). */
  readonly title?: string;
  /** A refused time offers the server's free times (default). Off for "Usar la hora de tu calendario". */
  readonly offerAlternatives?: boolean;
  /** Cancelled or closed: the calendar puts the visit back. */
  readonly onCancel: () => void;
  readonly onSaved: (calendarSynced: boolean, note?: "calendar_changed") => void;
}

/** "lun 29 dic, 10:00 a. m. – 11:00 a. m." on the business clock. */
function rangeText(times: DragTimes, zone: string, locale: string): string {
  const start = new Date(times.start);
  const end = new Date(start.getTime() + times.minutes * 60_000);
  const day = new Intl.DateTimeFormat(locale, { timeZone: zone, weekday: "short", day: "numeric", month: "short" }).format(start);
  const time = new Intl.DateTimeFormat(locale, { timeZone: zone, hour: "numeric", minute: "2-digit", hour12: true });
  return `${day}, ${time.format(start)} – ${time.format(end)}`;
}

export default function DragConfirm({ pending, zone, locale, canOverbook, title, offerAlternatives = true, onCancel, onSaved }: Props) {
  const { t } = useTranslation();
  const tc = t.agenda.calendarView;
  const dialogRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alternatives, setAlternatives] = useState<FreeSlot[] | null>(null);
  const [canOverride, setCanOverride] = useState(false);
  // A failed connection may be tried again; a refusal by the server may not (the same request would be refused).
  const [retryable, setRetryable] = useState(false);
  // "Avisar al paciente por WhatsApp" (owner, 2026-12-20): checked on open, only where a notice would be tried.
  const [notify, setNotify] = useState(true);
  const lines = dragLinesOf(pending.kind, pending.notices, {
    choosingOtherTime: alternatives !== null && alternatives.length > 0,
    wasAsked: pending.wasAsked,
  });

  useTopDialog(dialogRef, onCancel, busy);

  const save = async (body: Record<string, unknown>, override: boolean) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setRetryable(false);
    try {
      const res = await fetch(`/api/appointments/${pending.visitId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withNoticeChoice({ ...body, override }, notify || !lines.whatsapp)),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        onSaved(data.calendarSynced !== false, data.calendarNote === "calendar_changed" ? "calendar_changed" : undefined);
        return;
      }
      const refusedWithTimes = REFUSED_WITH_TIMES.has(data.error);
      setAlternatives(offerAlternatives && refusedWithTimes && Array.isArray(data.alternatives) ? data.alternatives : null);
      setCanOverride(refusedWithTimes && canOverbook && !override);
      setError(translateApiError(t, data.error) || t.agenda.toastUpdateError);
    } catch {
      setError(t.agenda.toastUpdateErrorNet);
      setRetryable(true);
    } finally {
      setBusy(false);
    }
  };

  const heading = title ?? (pending.kind === "move" ? tc.dragMoveTitle : tc.dragResizeTitle);
  // The minutes show whenever the length changes (a stretch, or a move that also changes it).
  const lengthChanged = pending.after.minutes !== pending.before.minutes;
  const minutes = (m: number) => fill(tc.dragMinutes, { minutes: String(m) });
  const buttonBase = "inline-flex min-h-11 sm:min-h-9 items-center justify-center rounded-lg px-4 text-sm font-semibold transition-colors disabled:opacity-50";

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onClick={() => !busy && onCancel()}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="drag-confirm-title"
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-4"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <CalendarClock size={20} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <h2 id="drag-confirm-title" className="text-base font-semibold text-gray-900 dark:text-white">
              {heading}
            </h2>
            <p className="text-sm text-gray-600 dark:text-gray-300 break-words">{pending.name}</p>
          </div>
        </div>

        <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-gray-500 dark:text-gray-400">{tc.dragBefore}</dt>
          <dd className="text-gray-500 dark:text-gray-400 line-through decoration-gray-400">
            {rangeText(pending.before, zone, locale)}
            {lengthChanged && ` · ${minutes(pending.before.minutes)}`}
          </dd>
          <dt className="font-medium text-gray-900 dark:text-white">{tc.dragAfter}</dt>
          <dd className="font-medium text-gray-900 dark:text-white">
            {rangeText(pending.after, zone, locale)}
            {lengthChanged && ` · ${minutes(pending.after.minutes)}`}
          </dd>
        </dl>

        {(lines.whatsapp || lines.calendarGuest || lines.backToScheduled) && (
          <ul className="space-y-1.5 text-sm text-gray-700 dark:text-gray-200">
            {lines.backToScheduled && (
              <li className="flex items-start gap-2">
                <RotateCcw size={16} className="mt-0.5 shrink-0 text-gray-500" aria-hidden="true" />
                <span>{tc.dragBackToScheduled}</span>
              </li>
            )}
            {lines.whatsapp && (
              <li>
                <label className="flex items-start gap-2 cursor-pointer min-h-11 sm:min-h-0">
                  <input
                    type="checkbox"
                    checked={notify}
                    disabled={busy}
                    onChange={(change) => setNotify(change.target.checked)}
                    className="check-themed mt-0.5 shrink-0"
                  />
                  <MessageCircle size={16} className="mt-0.5 shrink-0 text-gray-500" aria-hidden="true" />
                  <span>{tc.dragWhatsapp}</span>
                </label>
                {/* Unchecking never stops the visit's reminders: say so, without promising a message (arch). */}
                {!notify && <p className="ml-6 mt-1 text-xs text-gray-500 dark:text-gray-400">{t.agenda.form.remindersUnchanged}</p>}
              </li>
            )}
            {lines.calendarGuest && (
              <li className="flex items-start gap-2">
                <Mail size={16} className="mt-0.5 shrink-0 text-gray-500" aria-hidden="true" />
                <span className="break-words">{fill(tc.dragGuestEmail, { email: lines.calendarGuest })}</span>
              </li>
            )}
          </ul>
        )}

        {error && (
          <div role="alert" className="space-y-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 p-3">
            <p className="text-sm font-medium text-gray-900 dark:text-white">{error}</p>
            {alternatives && (
              <AlternativesPicker
                alternatives={alternatives}
                locale={locale}
                disabled={busy}
                onPick={(slot) => void save(alternativeBodyOf(pending.kind, slot.iso, pending.after), false)}
              />
            )}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={`${buttonBase} border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800`}
          >
            {t.agenda.form.cancel}
          </button>
          {canOverride ? (
            <button
              type="button"
              data-main
              disabled={busy}
              onClick={() => void save({ ...pending.body }, true)}
              className={`${buttonBase} bg-primary text-[color:var(--on-primary)] hover:opacity-90`}
            >
              {busy ? tc.dragSaving : tc.dragOverride}
            </button>
          ) : (
            (!error || retryable) && (
              <button
                type="button"
                data-main
                disabled={busy}
                onClick={() => void save({ ...pending.body }, false)}
                className={`${buttonBase} bg-primary text-[color:var(--on-primary)] hover:opacity-90`}
              >
                {busy ? tc.dragSaving : pending.kind === "move" ? tc.dragMove : tc.dragSaveLength}
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
