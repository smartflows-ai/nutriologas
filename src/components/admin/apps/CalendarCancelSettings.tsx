"use client";
// src/components/admin/apps/CalendarCancelSettings.tsx
// The window "Ajustes del calendario" (plan importadas-mover-google): the color of the visits the app puts in Google
// (§C, none by default), and what cancelling does (P12): delete the event, or keep it painted in one of three colors.
// The two colors are never the same. Every choice saves at once, with no Save button (§C v11, owner 2026-12-19); only a
// new cancel color that events of the next four weeks already use, or that could not be counted, asks first.
// Saves go one after another and the last choice wins. Admin only (the routes check it). Text from i18n.
import { useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import { fill } from "@/lib/utils";
import RadioOption from "@/components/ui/RadioOption";
import { GOOGLE_EVENT_COLORS } from "@/lib/calendar-color";
import { cancelColorChoices } from "@/lib/calendar-cancel-mode";
import { eventColorChoices } from "@/lib/calendar-event-color";
import {
  isLatestReply,
  needsCount,
  saveDecision,
  withCancelColorChoice,
  withEventColorChoice,
  withModeChoice,
  type CountResult,
  type SavedSettings,
} from "@/lib/calendar-settings-autosave";

type ColorName = keyof ReturnType<typeof useTranslation>["t"]["crm"]["apps"]["cancelSettings"]["colors"];

type Status =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; message: string };

type SaveResult = { ok: true; saved: SavedSettings } | { ok: false; message: string };

const SETTINGS_URL = "/api/apps/calendar/settings";

function Swatch({ id }: { id: string | null }) {
  // Google's own palette tone: the color the event will have in the calendar. None: an empty ring.
  return id ? (
    <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: GOOGLE_EVENT_COLORS[id] }} aria-hidden="true" />
  ) : (
    <span className="h-3 w-3 rounded-full shrink-0 border border-dashed border-gray-400 dark:border-gray-500" aria-hidden="true" />
  );
}

async function countEvents(colorId: string): Promise<CountResult> {
  try {
    const res = await fetch(`${SETTINGS_URL}/preview?colorId=${encodeURIComponent(colorId)}`);
    const body = (await res.json()) as { available?: boolean; count?: number };
    return res.ok && body.available ? { kind: "count", count: body.count ?? 0 } : { kind: "unknown" };
  } catch {
    return { kind: "unknown" };
  }
}

export default function CalendarCancelSettings({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const copy = t.crm.apps.cancelSettings;
  const [shown, setShown] = useState<SavedSettings | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [ask, setAsk] = useState<{ next: SavedSettings; count: number | null } | null>(null);
  // What the server holds now (the value to go back to), the latest choice, and the save queue.
  const stored = useRef<SavedSettings | null>(null);
  // What the server will hold once the saves in flight land: the base for the next choice and for "No".
  const expected = useRef<SavedSettings | null>(null);
  const latest = useRef(0);
  const inFlight = useRef(false);
  const queued = useRef<SavedSettings | null>(null);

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
        return (await res.json()) as SavedSettings;
      })
      .then((reply) => {
        if (!alive) return;
        const saved = { setting: reply.setting, eventColorId: reply.eventColorId };
        stored.current = saved;
        expected.current = saved;
        setShown(saved);
      })
      .catch(() => alive && setLoadFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  const patch = async (next: SavedSettings): Promise<SaveResult> => {
    const body =
      next.setting.mode === "keep"
        ? { mode: "keep", colorId: next.setting.colorId, eventColorId: next.eventColorId }
        : { mode: "delete", eventColorId: next.eventColorId };
    try {
      const res = await fetch(SETTINGS_URL, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const reply = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, message: translateApiError(t, reply?.error) ?? copy.loadError };
      return { ok: true, saved: { setting: reply.setting, eventColorId: reply.eventColorId ?? null } };
    } catch {
      return { ok: false, message: copy.loadError };
    }
  };

  // One save at a time, in order; while one is in flight only the newest choice waits. A save keeps going if the
  // window closes.
  const send = async (next: SavedSettings) => {
    expected.current = next;
    if (inFlight.current) {
      queued.current = next;
      return;
    }
    inFlight.current = true;
    setStatus({ kind: "saving" });
    let current: SavedSettings | null = next;
    while (current) {
      queued.current = null;
      const result = await patch(current);
      if (result.ok) stored.current = result.saved;
      const following: SavedSettings | null = queued.current;
      if (!following) {
        if (result.ok) setStatus({ kind: "saved" });
        else {
          expected.current = stored.current;
          setAsk(null);
          setShown(stored.current);
          setStatus({ kind: "error", message: result.message });
        }
      }
      current = following;
    }
    inFlight.current = false;
  };

  const choose = async (next: SavedSettings) => {
    const request = ++latest.current;
    const before = expected.current;
    setAsk(null);
    setShown(next);
    if (!before || !needsCount(before, next) || next.setting.mode !== "keep") return void send(next);
    setStatus({ kind: "checking" });
    const count = await countEvents(next.setting.colorId);
    // A slower count for an earlier choice never decides for the latest one.
    if (!isLatestReply(request, latest.current)) return;
    const decision = saveDecision(before, next, count);
    if (decision.kind === "save") return void send(next);
    setAsk({ next, count: decision.count });
    setStatus({ kind: "idle" });
  };

  const answer = (useIt: boolean) => {
    if (!ask) return;
    ++latest.current;
    if (useIt) {
      setAsk(null);
      void send(ask.next);
      return;
    }
    setAsk(null);
    setShown(expected.current);
  };

  const statusText = (() => {
    if (status.kind === "checking") return copy.previewLoading;
    if (status.kind === "saving") return copy.saving;
    if (status.kind === "saved") return copy.saved;
    if (status.kind === "error") return status.message;
    return "";
  })();

  const askText = (() => {
    if (!ask) return "";
    if (ask.count === null) return copy.confirmUnknown;
    return ask.count === 1 ? copy.confirmOne : fill(copy.confirmMany, { count: ask.count });
  })();

  const colorName = (id: string) => copy.colors[id as ColorName];
  // The two colors are never the same: each list leaves out the color chosen in the other.
  const cancelChoices = shown ? cancelColorChoices(shown.eventColorId) : [];
  const eventChoices = shown ? eventColorChoices(shown.setting) : [];
  const mode = shown?.setting.mode ?? "delete";
  const cancelColorId = shown?.setting.mode === "keep" ? shown.setting.colorId : null;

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

        {!shown && !loadFailed && (
          <p className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            {copy.previewLoading}
          </p>
        )}
        {loadFailed && <p className="text-sm text-gray-600 dark:text-gray-300">{copy.loadError}</p>}

        {shown && (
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
                    checked={shown.eventColorId === id}
                    onChange={() => void choose(withEventColorChoice(shown, id))}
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
              <RadioOption name="cancel-mode" value="delete" checked={mode === "delete"} onChange={() => void choose(withModeChoice(shown, "delete"))} label={copy.deleteLabel} />
              <p className="ml-7 text-xs text-gray-500 dark:text-gray-400">{copy.deleteDesc}</p>
            </div>

            <div>
              <RadioOption name="cancel-mode" value="keep" checked={mode === "keep"} onChange={() => void choose(withModeChoice(shown, "keep"))} label={copy.keepLabel} />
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
                    checked={cancelColorId === id}
                    onChange={() => void choose(withCancelColorChoice(shown, id))}
                    label={
                      <span className="flex items-center gap-2">
                        <Swatch id={id} />
                        {colorName(id)}
                      </span>
                    }
                  />
                ))}
              </fieldset>
            )}

            {ask && (
              <div className="p-3 rounded-lg border border-gray-200 dark:border-gray-700 space-y-2" role="alert">
                <p className="text-sm text-gray-800 dark:text-gray-100">{askText}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => answer(true)}
                    className="px-3 py-1.5 text-sm font-semibold rounded-lg bg-primary text-[color:var(--on-primary)] hover:opacity-90"
                  >
                    {copy.yes}
                  </button>
                  <button
                    type="button"
                    onClick={() => answer(false)}
                    className="px-3 py-1.5 text-sm font-medium rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                  >
                    {copy.no}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 mt-6">
          <p className="text-xs text-gray-500 dark:text-gray-400" aria-live="polite">{statusText}</p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            {t.common.close}
          </button>
        </div>
      </div>
    </div>
  );
}
