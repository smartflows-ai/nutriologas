"use client";
// src/components/admin/appointments/RecreateEvent.tsx
// Ticket #245, D6: "Crear el evento de nuevo" on a visit made in the app whose Google event is gone. A person presses it
// and confirms once; the app never makes the event alone. POST /api/appointments/[id]/calendar-event.
import { useRef, useState } from "react";
import { CalendarPlus } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import { fill } from "@/lib/utils";
import { useTopDialog } from "./calendar/useTopDialog";

interface Props {
  readonly visitId: string;
  /** An imported visit with no event (D8): the question says what is different for it. */
  readonly imported?: boolean;
  /** The visit's time on the business clock, already formatted. */
  readonly when: string;
  readonly onDone: () => void;
}

const BUTTON = "px-3 py-1.5 min-h-11 sm:min-h-0 rounded-xl font-semibold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50";
const DIALOG_BUTTON = "inline-flex min-h-11 sm:min-h-9 items-center justify-center rounded-lg px-4 text-sm font-semibold transition-colors disabled:opacity-50";

export default function RecreateEvent({ visitId, imported = false, when, onDone }: Props) {
  const { t } = useTranslation();
  const tm = t.agenda.mismatch;
  const dialogRef = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  // Made: the button goes at once, so a second press cannot ask for a second event.
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => !busy && setAsking(false);
  useTopDialog(dialogRef, close, busy);
  if (done) return null;

  const create = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/appointments/${visitId}/calendar-event`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setDone(true);
        setAsking(false);
        return onDone();
      }
      setError(translateApiError(t, data.error) || t.agenda.toastUpdateError);
    } catch {
      setError(t.agenda.toastUpdateErrorNet);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" onClick={() => setAsking(true)} className={`${BUTTON} bg-primary hover:opacity-90 text-[color:var(--on-primary)]`}>
        <CalendarPlus size={13} aria-hidden="true" />
        {tm.recreateButton}
      </button>
      {asking && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onClick={close}>
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="recreate-event-title"
            style={{ fontFamily: "var(--font-family-base), system-ui, sans-serif" }}
            className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-4"
            onClick={(click) => click.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <CalendarPlus size={20} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0 space-y-1">
                <h2 id="recreate-event-title" className="text-base font-semibold text-gray-900 dark:text-white">
                  {tm.recreateTitle}
                </h2>
                <p className="text-sm text-gray-700 dark:text-gray-200">{fill(imported ? tm.recreateBodyImported : tm.recreateBody, { when })}</p>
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
                onClick={close}
                className={`${DIALOG_BUTTON} border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800`}
              >
                {t.agenda.form.cancel}
              </button>
              <button type="button" data-main disabled={busy} onClick={() => void create()} className={`${DIALOG_BUTTON} bg-primary text-[color:var(--on-primary)] hover:opacity-90`}>
                {busy ? t.agenda.calendarView.dragSaving : tm.recreateConfirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
