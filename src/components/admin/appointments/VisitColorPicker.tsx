"use client";
// src/components/admin/appointments/VisitColorPicker.tsx
// "Color" in the visit panel (plan color-de-cita v3; owner, 2026-12-20): the visit's own color, shown in the app and
// painted on its Google event. One tap saves (POST /api/appointments/[id]/calendar-color); "Sin color propio" takes it
// away. The colors offered come from the server (never the cancel or the confirmed color). Each choice says its name,
// so the color is never the only clue.
import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import type { AppointmentItem, CalendarColorView } from "./types";
import OwnColorDot, { useColorName } from "./OwnColorDot";

interface Props {
  readonly appt: AppointmentItem;
  readonly view: CalendarColorView;
  /** After a saved change: the page reads the agenda again. */
  readonly onChanged: () => void;
}

const NONE = "none";

export default function VisitColorPicker({ appt, view, onChanged }: Props) {
  const { t } = useTranslation();
  const copy = t.agenda.ownColor;
  const colorName = useColorName();
  const [shown, setShown] = useState<CalendarColorView>(view);
  const [saving, setSaving] = useState<string | null>(null);
  // A fresh read of the agenda (or another visit) replaces what this panel showed.
  useEffect(() => setShown(view), [view]);

  const choose = async (colorId: string | null) => {
    if (saving) return;
    setSaving(colorId ?? NONE);
    try {
      const res = await fetch(`/api/appointments/${appt.id}/calendar-color`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ colorId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(translateApiError(t, data.error) || copy.failed);
        return;
      }
      if (data.calendarColor) setShown(data.calendarColor);
      toast.success(copy.saved);
      onChanged();
    } catch {
      toast.error(copy.failed);
    } finally {
      setSaving(null);
    }
  };

  const current = shown.colorId;
  const options: { id: string | null; label: string }[] = [
    { id: null, label: copy.none },
    ...shown.choices.map((id) => ({ id, label: colorName(id) })),
  ];
  // A color painted by hand that the panel does not offer still shows as the current one.
  const currentLabel = current ? colorName(current) : copy.none;

  return (
    <section aria-labelledby={`visit-color-${appt.id}`} className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h4 id={`visit-color-${appt.id}`} className="text-sm font-semibold text-gray-500 dark:text-gray-400">
          {copy.title}
        </h4>
        <p className="inline-flex items-center gap-1.5 text-sm text-gray-700 dark:text-gray-300">
          {current && <OwnColorDot colorId={current} />}
          <span>{currentLabel}</span>
          {shown.by === "hand" && <span className="text-gray-500 dark:text-gray-400">· {copy.byHand}</span>}
        </p>
      </div>
      <div role="radiogroup" aria-labelledby={`visit-color-${appt.id}`} className="flex flex-wrap gap-1.5">
        {options.map(({ id, label }) => {
          const checked = id === current;
          const key = id ?? NONE;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={label}
              title={label}
              disabled={saving !== null}
              onClick={() => (checked ? undefined : void choose(id))}
              className={`inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors disabled:cursor-wait ${
                checked
                  ? "border-primary bg-primary/10 text-gray-900 dark:text-white"
                  : "border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
              }`}
            >
              {saving === key ? (
                <Loader2 size={12} className="animate-spin" aria-hidden="true" />
              ) : id ? (
                <OwnColorDot colorId={id} size={12} />
              ) : checked ? (
                <Check size={12} aria-hidden="true" />
              ) : null}
              <span>{label}</span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400">{copy.hint}</p>
    </section>
  );
}
