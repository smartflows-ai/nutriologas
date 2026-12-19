"use client";
// src/components/admin/apps/CalendarCancelSettings.tsx
// The window "Al cancelar una cita" (plan importadas-mover-google, P12): delete the Google event, or keep it painted
// in one of three colors. Before saving a color it counts the events of the next four weeks that already use it.
// Admin only (the routes check it). Text from i18n (t.crm.apps.cancelSettings).
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import { fill } from "@/lib/utils";
import { toast } from "@/hooks/useToast";
import RadioOption from "@/components/ui/RadioOption";
import { GOOGLE_EVENT_COLORS } from "@/lib/calendar-color";
import type { CancelColorId, CancelSetting } from "@/lib/calendar-cancel-mode";

interface SettingsReply {
  setting: CancelSetting;
  choices: CancelColorId[];
  clash: boolean;
}

type Preview = { state: "idle" } | { state: "loading" } | { state: "ready"; count: number } | { state: "error" };

const SETTINGS_URL = "/api/apps/calendar/settings";

export default function CalendarCancelSettings({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const copy = t.crm.apps.cancelSettings;
  const [loaded, setLoaded] = useState<SettingsReply | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [mode, setMode] = useState<CancelSetting["mode"]>("delete");
  const [colorId, setColorId] = useState<CancelColorId | null>(null);
  const [preview, setPreview] = useState<Preview>({ state: "idle" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let alive = true;
    fetch(SETTINGS_URL)
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        return (await res.json()) as SettingsReply;
      })
      .then((reply) => {
        if (!alive) return;
        setLoaded(reply);
        setMode(reply.setting.mode);
        setColorId(reply.setting.mode === "keep" ? reply.setting.colorId : reply.choices[0] ?? null);
      })
      .catch(() => alive && setLoadFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  // Only the answer for the color chosen last is shown: a slower answer for an earlier choice is dropped.
  const latestPreview = useRef(0);
  const loadPreview = useCallback(async (id: CancelColorId) => {
    const request = ++latestPreview.current;
    setPreview({ state: "loading" });
    let next: Preview;
    try {
      const res = await fetch(`${SETTINGS_URL}/preview?colorId=${encodeURIComponent(id)}`);
      const body = (await res.json()) as { available?: boolean; count?: number };
      next = res.ok && body.available ? { state: "ready", count: body.count ?? 0 } : { state: "error" };
    } catch {
      next = { state: "error" };
    }
    if (request === latestPreview.current) setPreview(next);
  }, []);

  useEffect(() => {
    if (mode === "keep" && colorId) void loadPreview(colorId);
  }, [mode, colorId, loadPreview]);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(SETTINGS_URL, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "keep" ? { mode, colorId } : { mode }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(translateApiError(t, body?.error) ?? copy.loadError);
        return;
      }
      toast(copy.saved);
      onClose();
    } catch {
      toast(copy.loadError);
    } finally {
      setSaving(false);
    }
  };

  const previewText = (() => {
    if (preview.state === "loading") return copy.previewLoading;
    if (preview.state === "error") return copy.previewError;
    if (preview.state !== "ready") return "";
    if (preview.count === 0) return copy.previewNone;
    return preview.count === 1 ? copy.previewOne : fill(copy.previewMany, { count: preview.count });
  })();

  // The color already stored stays visible even if it is now the confirmed color, so the clash can be fixed.
  const shownColors: CancelColorId[] = loaded
    ? Array.from(new Set([...loaded.choices, ...(loaded.setting.mode === "keep" ? [loaded.setting.colorId] : [])]))
    : [];
  const canSave = !!loaded && !saving && (mode === "delete" || (!!colorId && loaded.choices.includes(colorId)));

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-cancel-title"
        className="bg-white dark:bg-gray-900 rounded-xl shadow-lg w-full max-w-md p-6 relative max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-2">
          <h2 id="calendar-cancel-title" className="font-semibold text-gray-900 dark:text-white">{copy.title}</h2>
          <button type="button" onClick={onClose} aria-label={t.common.close} className="text-gray-400 hover:text-gray-600 dark:text-gray-400">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">{copy.intro}</p>

        {!loaded && !loadFailed && (
          <p className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            {copy.previewLoading}
          </p>
        )}
        {loadFailed && <p className="text-sm text-gray-600 dark:text-gray-300">{copy.loadError}</p>}

        {loaded && (
          <div className="space-y-4">
            {loaded.clash && (
              <p className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-200 p-2.5 rounded-lg border border-gray-200 dark:border-gray-700">
                <AlertTriangle size={14} className="shrink-0 mt-0.5 text-primary" aria-hidden="true" />
                {copy.clash}
              </p>
            )}

            <div>
              <RadioOption name="cancel-mode" value="delete" checked={mode === "delete"} onChange={() => setMode("delete")} label={copy.deleteLabel} />
              <p className="ml-7 text-xs text-gray-500 dark:text-gray-400">{copy.deleteDesc}</p>
            </div>

            <div>
              <RadioOption name="cancel-mode" value="keep" checked={mode === "keep"} onChange={() => setMode("keep")} label={copy.keepLabel} />
              <p className="ml-7 text-xs text-gray-500 dark:text-gray-400">{copy.keepDesc}</p>
            </div>

            {mode === "keep" && (
              <fieldset className="ml-7 space-y-2">
                <legend className="text-xs font-medium text-gray-700 dark:text-gray-200 mb-1">{copy.colorLabel}</legend>
                {shownColors.map((id) => (
                  <RadioOption
                    key={id}
                    name="cancel-color"
                    value={id}
                    checked={colorId === id}
                    onChange={() => setColorId(id)}
                    label={
                      <span className="flex items-center gap-2">
                        {/* Google's own palette tone: the color the event will have in the calendar. */}
                        <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: GOOGLE_EVENT_COLORS[id] }} aria-hidden="true" />
                        {copy.colors[id]}
                      </span>
                    }
                  />
                ))}
                {previewText && <p className="text-xs text-gray-600 dark:text-gray-300" aria-live="polite">{previewText}</p>}
              </fieldset>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 mt-6">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            {copy.cancel}
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!canSave}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-primary text-[color:var(--on-primary)] hover:opacity-90 disabled:opacity-50"
          >
            {saving ? copy.saving : copy.save}
          </button>
        </div>
      </div>
    </div>
  );
}
