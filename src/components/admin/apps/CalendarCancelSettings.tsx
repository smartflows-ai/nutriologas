"use client";
// src/components/admin/apps/CalendarCancelSettings.tsx
// The window "Ajustes del calendario" (plan importadas-mover-google): the color of the visits the app puts in Google
// (§C, none by default), and what cancelling does (P12): delete the event, or keep it painted in one of three colors.
// The two colors are never the same. Before saving a cancel color it counts the events of the next four weeks that
// already use it. Admin only (the routes check it). Text from i18n (t.crm.apps.cancelSettings).
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import { fill } from "@/lib/utils";
import { toast } from "@/hooks/useToast";
import RadioOption from "@/components/ui/RadioOption";
import { GOOGLE_EVENT_COLORS } from "@/lib/calendar-color";
import { cancelColorChoices, type CancelColorId, type CancelSetting } from "@/lib/calendar-cancel-mode";
import { eventColorChoices } from "@/lib/calendar-event-color";

interface SettingsReply {
  setting: CancelSetting;
  eventColorId: string | null;
}

type ColorName = keyof ReturnType<typeof useTranslation>["t"]["crm"]["apps"]["cancelSettings"]["colors"];

function Swatch({ id }: { id: string | null }) {
  // Google's own palette tone: the color the event will have in the calendar. None: an empty ring.
  return id ? (
    <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: GOOGLE_EVENT_COLORS[id] }} aria-hidden="true" />
  ) : (
    <span className="h-3 w-3 rounded-full shrink-0 border border-dashed border-gray-400 dark:border-gray-500" aria-hidden="true" />
  );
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
  const [eventColorId, setEventColorId] = useState<string | null>(null);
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
        setEventColorId(reply.eventColorId);
        setColorId(reply.setting.mode === "keep" ? reply.setting.colorId : cancelColorChoices(reply.eventColorId)[0] ?? null);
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
        body: JSON.stringify(mode === "keep" ? { mode, colorId, eventColorId } : { mode, eventColorId }),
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

  // The two colors are never the same: each list leaves out the color chosen in the other.
  const cancelChoices = cancelColorChoices(eventColorId);
  const eventChoices = eventColorChoices(mode === "keep" && colorId ? { mode, colorId } : { mode: "delete" });
  const chooseEventColor = (id: string | null) => {
    setEventColorId(id);
    // The cancel color it would clash with moves to the next one offered.
    if (id && colorId === id) setColorId(cancelColorChoices(id)[0] ?? null);
  };
  const colorName = (id: string) => copy.colors[id as ColorName];
  const canSave = !!loaded && !saving && (mode === "delete" || (!!colorId && cancelChoices.includes(colorId)));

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
            <fieldset>
              <legend className="text-sm font-semibold text-gray-900 dark:text-white">{copy.eventColorTitle}</legend>
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">{copy.eventColorDesc}</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                {[null, ...eventChoices].map((id) => (
                  <RadioOption
                    key={id ?? "none"}
                    name="event-color"
                    value={id ?? "none"}
                    checked={eventColorId === id}
                    onChange={() => chooseEventColor(id)}
                    label={
                      <span className="flex items-center gap-2">
                        <Swatch id={id} />
                        {id ? colorName(id) : copy.eventColorNone}
                      </span>
                    }
                  />
                ))}
              </div>
            </fieldset>

            <h3 className="text-sm font-semibold text-gray-900 dark:text-white pt-2 border-t border-gray-100 dark:border-gray-800">{copy.cancelTitle}</h3>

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
                {cancelChoices.map((id) => (
                  <RadioOption
                    key={id}
                    name="cancel-color"
                    value={id}
                    checked={colorId === id}
                    onChange={() => setColorId(id)}
                    label={
                      <span className="flex items-center gap-2">
                        <Swatch id={id} />
                        {colorName(id)}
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
