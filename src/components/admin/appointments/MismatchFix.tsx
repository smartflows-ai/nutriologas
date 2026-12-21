"use client";
// src/components/admin/appointments/MismatchFix.tsx
// Ticket #225 (owner, 2026-12-20): the two fixes on a calendar event marked "No coincide con la cita"; the person
// chooses which time stays. "Usar la hora de tu calendario" moves the visit to the event's real time with the same
// question and save as a drag (DragConfirm), without other free times. "Regresar tu calendario a la hora de la cita"
// asks once, then puts the event back at the visit's stored time (POST /api/appointments/[id]/calendar-time).
// Which fix shows, and why one does not: src/lib/import-mismatch.ts.
import { useRef, useState } from "react";
import { CalendarCheck, CalendarClock, Undo2 } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import { fill } from "@/lib/utils";
import { lookOf } from "@/lib/agenda-event-look";
import { calendarTimeMoveOf, mismatchFixesOf, type CalendarTimeBlock, type MismatchEvent } from "@/lib/import-mismatch";
import DragConfirm, { type PendingDrag } from "./calendar/DragConfirm";
import { useTopDialog } from "./calendar/useTopDialog";
import type { AppointmentItem } from "./types";

interface Props {
  /** A calendar event marked "No coincide" with its visit nested, or a visit made in the app seen that way (#245). */
  readonly event: MismatchEvent & { readonly importVisit?: AppointmentItem | null };
  /** A visit made in the app (#245): its guests are told by the calendar, so the question says so. */
  readonly native?: boolean;
  readonly zone: string;
  readonly locale: string;
  readonly canEdit: boolean;
  readonly canOverbook: boolean;
  readonly onMoved: (calendarSynced: boolean, note?: "calendar_changed") => void;
  readonly onRestored: (linkCleared: boolean) => void;
}

const BUTTON =
  "px-3 py-1.5 min-h-11 sm:min-h-0 rounded-xl font-semibold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50";

/** "mié 23 dic, 1:00 p. m." on the business clock. */
export function startText(iso: string, zone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { timeZone: zone, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
}

export default function MismatchFix({ event, native = false, zone, locale, canEdit, canOverbook, onMoved, onRestored }: Props) {
  const { t } = useTranslation();
  const tm = t.agenda.mismatch;
  const visit = event.importVisit ?? null;
  const [moving, setMoving] = useState<PendingDrag | null>(null);
  const [restoring, setRestoring] = useState(false);
  // Saved: the buttons go at once, before the new read arrives, so a second press cannot send the move again (arch).
  const [done, setDone] = useState(false);
  const fixes = mismatchFixesOf(event, visit, canEdit, new Date(), zone);
  if (done || !visit || (!fixes.useCalendarTime && !fixes.restoreCalendar && !fixes.useCalendarBlock)) return null;

  const openMove = () => {
    const move = calendarTimeMoveOf(event, visit);
    if (!move) return;
    const look = lookOf(visit);
    setMoving({
      ...move,
      visitId: visit.id,
      name: visit.customerName ?? "",
      notices: visit.dragNotices,
      wasAsked: look === "confirmed" || look === "waiting",
    });
  };
  const blockText: Record<CalendarTimeBlock, string> = {
    all_day: tm.blockAllDay,
    other_calendar: tm.blockOtherCalendar,
    event_past: tm.blockEventPast,
    length_invalid: tm.blockLength,
    crosses_day: tm.blockCrossesDay,
  };

  return (
    <>
      {fixes.useCalendarTime && (
        <button type="button" onClick={openMove} className={`${BUTTON} bg-primary hover:opacity-90 text-[color:var(--on-primary)]`}>
          <CalendarCheck size={13} aria-hidden="true" />
          {tm.useCalendar}
        </button>
      )}
      {fixes.restoreCalendar && (
        <button
          type="button"
          onClick={() => setRestoring(true)}
          className={`${BUTTON} bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200`}
        >
          <Undo2 size={13} aria-hidden="true" />
          {tm.restoreCalendar}
        </button>
      )}
      {fixes.useCalendarBlock && <p className="w-full text-right text-xs text-gray-500 dark:text-gray-400">{blockText[fixes.useCalendarBlock]}</p>}
      {moving && (
        <DragConfirm
          pending={moving}
          zone={zone}
          locale={locale}
          canOverbook={canOverbook}
          title={tm.useCalendarTitle}
          offerAlternatives={false}
          onCancel={() => setMoving(null)}
          onSaved={(synced, note) => {
            setMoving(null);
            setDone(true);
            onMoved(synced, note);
          }}
        />
      )}
      {restoring && (
        <RestoreConfirm
          visitId={visit.id}
          native={native}
          when={startText(visit.appointmentDate, zone, locale)}
          onCancel={() => setRestoring(false)}
          onDone={(linkCleared) => {
            setRestoring(false);
            setDone(true);
            onRestored(linkCleared);
          }}
        />
      )}
    </>
  );
}

/** The one question before the business's calendar is written: where the event goes, and that nobody is emailed. */
function RestoreConfirm({ visitId, native, when, onCancel, onDone }: { visitId: string; native: boolean; when: string; onCancel: () => void; onDone: (linkCleared: boolean) => void }) {
  const { t } = useTranslation();
  const tm = t.agenda.mismatch;
  const dialogRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useTopDialog(dialogRef, onCancel, busy);

  const restore = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/appointments/${visitId}/calendar-time`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return onDone(data.linkCleared === true);
      setError(translateApiError(t, data.error) || t.agenda.toastUpdateError);
    } catch {
      setError(t.agenda.toastUpdateErrorNet);
    } finally {
      setBusy(false);
    }
  };

  const buttonBase = "inline-flex min-h-11 sm:min-h-9 items-center justify-center rounded-lg px-4 text-sm font-semibold transition-colors disabled:opacity-50";
  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onClick={() => !busy && onCancel()}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="restore-calendar-title"
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-4"
        onClick={(click) => click.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <CalendarClock size={20} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <h2 id="restore-calendar-title" className="text-base font-semibold text-gray-900 dark:text-white">
              {tm.restoreTitle}
            </h2>
            <p className="text-sm text-gray-700 dark:text-gray-200">{fill(tm.restoreBody, { when })}</p>
            <p className="text-sm text-gray-500 dark:text-gray-400">{native ? tm.restoreEmailNative : tm.restoreNoEmail}</p>
          </div>
        </div>
        {error && (
          <p role="alert" className="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 p-3 text-sm font-medium text-gray-900 dark:text-white">
            {error}
          </p>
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
          <button
            type="button"
            data-main
            disabled={busy}
            onClick={() => void restore()}
            className={`${buttonBase} bg-primary text-[color:var(--on-primary)] hover:opacity-90`}
          >
            {busy ? t.agenda.calendarView.dragSaving : tm.restoreConfirm}
          </button>
        </div>
      </div>
    </div>
  );
}
