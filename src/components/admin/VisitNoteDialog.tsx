"use client";
// src/components/admin/VisitNoteDialog.tsx
// Clinical note of one visit, plus the patient's notes from earlier visits. Used by the agenda and the patient page.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CircleAlert, MessageSquare } from "lucide-react";
import Dialog from "@/components/ui/feedback/Dialog";
import { notify } from "@/components/ui/feedback/notify";
import { useTranslation } from "@/i18n";
import { localeFor } from "@/lib/utils";
import { useBusinessTimeZone } from "@/components/shared/BusinessTimeZone";

interface HistoryNote {
  id: string;
  body: string;
  authorName: string | null;
  createdAt: string;
  appointment: { id: string; appointmentDate: string; product: { name: string } | null } | null;
}

interface Props {
  visitId: string;
  initialText: string;
  onClose: () => void;
  onSaved: () => void;
}

export default function VisitNoteDialog({ visitId, initialText, onClose, onSaved }: Props) {
  const { t, lang } = useTranslation();
  // Dates on the business clock (Tenant.timeZone, ticket #111), whatever zone the browser is in.
  const zone = useBusinessTimeZone();
  const locale = localeFor(lang);
  const [draft, setDraft] = useState(initialText);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<HistoryNote[]>([]);
  const [patientKey, setPatientKey] = useState<string | null>(null);
  const [linked, setLinked] = useState(true);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    fetch(`/api/appointments/${visitId}/history`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (ignore || !d) return;
        setHistory(d.notes ?? []);
        setPatientKey(d.patientKey ?? null);
        setLinked(!!d.linked);
      })
      .catch((e) => console.error("Error loading patient history:", e))
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [visitId]);

  const save = async () => {
    setSaving(true);
    setSaveError(false);
    try {
      const res = await fetch(`/api/appointments/${visitId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ internalNotes: draft }),
      });
      if (!res.ok) throw new Error("save_failed");
      notify.success(t.agenda.toastNotesSaved);
      onSaved();
      onClose();
    } catch {
      // The dialog stays open with what was typed; the error shows inside it.
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={t.agenda.notesModalTitle}
      description={t.agenda.notesPrivate}
      icon={<MessageSquare size={18} className="text-primary dark:text-gray-200 mt-1 shrink-0" aria-hidden="true" />}
      onClose={onClose}
      // A click outside or Escape must not lose a typed note.
      dismissible={draft === initialText}
      busy={saving}
      initialFocusRef={textRef}
    >
      <div className="mt-4 space-y-3">
        <textarea
          ref={textRef}
          rows={5}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t.agenda.notesPlaceholder}
          aria-label={t.agenda.notesModalTitle}
          className="w-full text-xs p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 focus:bg-white dark:focus:bg-gray-900 text-gray-800 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary"
        />

        <div className="pt-3 border-t border-gray-100 dark:border-gray-800">
          <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">{t.agenda.patientHistory}</p>
          {loading ? (
            <p className="text-xs text-gray-400">{t.agenda.loading}</p>
          ) : !linked ? (
            <p className="text-xs text-gray-400">{t.agenda.notLinked}</p>
          ) : history.length === 0 ? (
            <p className="text-xs text-gray-400">{t.agenda.historyEmpty}</p>
          ) : (
            <ul className="max-h-60 overflow-y-auto space-y-2">
              {history.map((n) => (
                <li key={n.id} className="rounded-lg border border-gray-200 dark:border-gray-800 px-3 py-2">
                  <p className="text-xs text-gray-500 mb-1">
                    {new Date(n.appointment?.appointmentDate ?? n.createdAt).toLocaleString(locale, {
                      timeZone: zone,
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                    {n.appointment?.product?.name ? ` · ${n.appointment.product.name}` : ""}
                    {n.appointment?.id === visitId ? ` · ${t.agenda.historyThisVisit}` : ""}
                  </p>
                  <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line break-words">{n.body}</p>
                </li>
              ))}
            </ul>
          )}
          {linked && patientKey && (
            <Link href={`/admin/historial/${patientKey}`} className="inline-block mt-3 text-xs font-medium text-primary hover:underline">
              {t.agenda.viewFullHistory}
            </Link>
          )}
        </div>

        {saveError && (
          <p role="alert" className="flex items-start gap-2 text-sm text-[color:var(--feedback-danger)]">
            <CircleAlert size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>{t.agenda.toastNotesError}</span>
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100 dark:border-gray-800">
          <button type="button" onClick={onClose} disabled={saving} className="btn-ghost px-4 py-2 text-xs font-semibold text-gray-600 dark:text-gray-300 disabled:opacity-50">
            {t.agenda.cancel}
          </button>
          <button type="button" onClick={save} disabled={saving} className="btn-primary text-xs px-5 py-2 disabled:opacity-50">
            {saving ? t.feedback.saving : t.agenda.save}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
