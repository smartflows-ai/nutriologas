"use client";
// src/components/admin/apps/CalendarCancelSettings.tsx
// The window "Ajustes del calendario" (plan importadas-mover-google): the color of the visits the app puts in Google
// (§C, none by default), and what cancelling does (P12): delete the event, or keep it painted in one of three colors.
// The two colors are never the same. Every choice saves at once, with no Save button (§C v11, owner 2026-12-19); only a
// new cancel color that events of the next four weeks already use, or that could not be counted, asks first.
// Saves go one after another and the last choice wins. Admin only (the routes check it). Text from i18n.
// Look (owner, 2026-12-19, /impeccable): colors are a row of swatches with a check on the chosen one and its name
// below; the two cancel choices are cards; header, scrolling body and a footer with the save status, like FormPanel.
import { useEffect, useRef, useState } from "react";
import { CalendarCog, Check, CircleAlert, Loader2, X } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import { fill } from "@/lib/utils";
import { GOOGLE_EVENT_COLORS } from "@/lib/calendar-color";
import { hexToRgbChannels, readableTextOn } from "@/lib/theme-vars";
import { cancelColorChoices, type CancelColorId, type CancelSetting } from "@/lib/calendar-cancel-mode";
import { confirmedColorChoices, confirmedColorFor, eventColorChoices } from "@/lib/calendar-event-color";
import {
  isLatestReply,
  needsCount,
  saveDecision,
  withCancelColorChoice,
  withConfirmedColorChoice,
  withEventColorChoice,
  withHandColorsChoice,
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

// The same radio dot as RadioOption, for the cards below.
const RADIO_DOT =
  "mt-0.5 h-4 w-4 shrink-0 appearance-none rounded-full border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 checked:border-[5px] checked:border-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 cursor-pointer";

/**
 * A row of color swatches that behaves as one radio group. Google's own palette tones (data, not theme): the color the
 * event will have in the calendar. None is an empty dashed ring. The chosen one carries a check and a ring in the
 * tenant's primary color; its name is written below. Each swatch is a 44 px tap target.
 */
function SwatchPicker({
  name,
  legend,
  description,
  choices,
  value,
  labelOf,
  onChoose,
  noneShows = null,
}: {
  name: string;
  legend: string;
  description?: string;
  choices: readonly (string | null)[];
  value: string | null;
  labelOf: (id: string | null) => string;
  onChoose: (id: string | null) => void;
  /** The color the "none" swatch stands for (the brand default), drawn with a dashed outline; null: an empty ring. */
  noneShows?: string | null;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-gray-900 dark:text-white">{legend}</legend>
      {description && <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">{description}</p>}
      <div className="mt-3 flex flex-wrap gap-0.5 -ml-1.5">
        {choices.map((id) => {
          const shownId = id ?? noneShows;
          const hex = shownId ? GOOGLE_EVENT_COLORS[shownId] : null;
          const checked = value === id;
          const label = labelOf(id);
          return (
            <label key={id ?? "none"} className="relative h-11 w-11 flex items-center justify-center cursor-pointer" title={label}>
              <input
                type="radio"
                name={name}
                value={id ?? "none"}
                checked={checked}
                onChange={() => onChoose(id)}
                aria-label={label}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className={`h-8 w-8 rounded-full flex items-center justify-center transition-shadow duration-150 ring-offset-2 ring-offset-white dark:ring-offset-gray-950 peer-focus-visible:ring-2 peer-focus-visible:ring-primary ${
                  checked ? "ring-2 ring-primary" : "hover:ring-2 hover:ring-gray-300 dark:hover:ring-gray-600"
                } ${id ? "" : "border-2 border-dashed border-gray-300 dark:border-gray-600"}`}
                style={hex ? { backgroundColor: hex, color: readableTextOn(hexToRgbChannels(hex)) } : undefined}
              >
                {checked && <Check size={16} strokeWidth={3} className={hex ? "" : "text-gray-600 dark:text-gray-300"} />}
              </span>
            </label>
          );
        })}
      </div>
      <p className="mt-1 text-xs text-gray-600 dark:text-gray-300" aria-hidden="true">{labelOf(value)}</p>
    </fieldset>
  );
}

/** One of the two cancel choices: a card with its title and what it does; the chosen card has a primary border. */
function ModeCard({
  value,
  checked,
  title,
  description,
  onChoose,
}: {
  value: CancelSetting["mode"];
  checked: boolean;
  title: string;
  description: string;
  onChoose: () => void;
}) {
  return (
    <label
      className={`flex gap-3 rounded-lg border p-3 cursor-pointer transition-colors duration-150 ${
        checked ? "border-primary" : "border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700"
      }`}
    >
      <input type="radio" name="cancel-mode" value={value} checked={checked} onChange={onChoose} className={RADIO_DOT} />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-gray-900 dark:text-white">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-gray-500 dark:text-gray-400">{description}</span>
      </span>
    </label>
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

/**
 * "Respetar los colores que pongo a mano en Google" (plan color-de-cita, owner P5): off by default. On, a color painted
 * by hand in Google is kept when a visit is confirmed or reopened; the app shows it either way.
 */
function HandColorsSwitch({
  checked,
  title,
  description,
  onChange,
}: {
  checked: boolean;
  title: string;
  description: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 min-h-11">
      <span className="min-w-0">
        <span id="hand-colors-title" className="block text-sm font-semibold text-gray-900 dark:text-white">{title}</span>
        <span className="mt-1 block text-xs leading-relaxed text-gray-500 dark:text-gray-400">{description}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        aria-labelledby="hand-colors-title"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 dark:peer-focus-visible:ring-offset-gray-950 ${
          checked ? "bg-primary" : "bg-gray-300 dark:bg-gray-700"
        }`}
      >
        <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-5" : "translate-x-0.5"}`} />
      </span>
    </label>
  );
}

export default function CalendarCancelSettings({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const copy = t.crm.apps.cancelSettings;
  const [shown, setShown] = useState<SavedSettings | null>(null);
  const [brandColor, setBrandColor] = useState<string | null>(null);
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

  // The page behind stays still while the window is open (on a phone it would scroll under the sheet).
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    fetch(SETTINGS_URL)
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        return (await res.json()) as SavedSettings & { brandColor?: string | null };
      })
      .then((reply) => {
        if (!alive) return;
        const saved = {
          setting: reply.setting,
          eventColorId: reply.eventColorId,
          confirmedColorId: reply.confirmedColorId ?? null,
          handColors: reply.handColors === true,
        };
        setBrandColor(reply.brandColor ?? null);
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
    const colors = { eventColorId: next.eventColorId, confirmedColorId: next.confirmedColorId, handColorsRespected: next.handColors === true };
    const body = next.setting.mode === "keep" ? { mode: "keep", colorId: next.setting.colorId, ...colors } : { mode: "delete", ...colors };
    try {
      const res = await fetch(SETTINGS_URL, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const reply = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, message: translateApiError(t, reply?.error) ?? copy.loadError };
      return {
        ok: true,
        saved: {
          setting: reply.setting,
          eventColorId: reply.eventColorId ?? null,
          confirmedColorId: reply.confirmedColorId ?? null,
          handColors: reply.handColors === true,
        },
      };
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
  const confirmedChoices = shown ? confirmedColorChoices(shown.setting, shown.eventColorId) : [];
  // The brand default, computed as the calendar sync paints it, and again on every change of the other two colors.
  const brandConfirmedId = shown
    ? confirmedColorFor(brandColor, { cancel: shown.setting, eventColorId: shown.eventColorId, confirmedColorId: null })
    : null;
  const brandLabel = brandConfirmedId ? fill(copy.confirmedColorBrand, { color: colorName(brandConfirmedId) }) : copy.confirmedColorBrandNone;

  const statusIcon = (() => {
    if (status.kind === "checking" || status.kind === "saving") return <Loader2 size={14} className="animate-spin" aria-hidden="true" />;
    if (status.kind === "saved") return <Check size={14} className="text-primary" aria-hidden="true" />;
    if (status.kind === "error") return <CircleAlert size={14} className="text-red-600 dark:text-red-400" aria-hidden="true" />;
    return null;
  })();

  return (
    // Phones: a sheet from the bottom, full width, the title and Cerrar always in view. Wide screens: a centred card in
    // two columns, the colors on the left and "Al cancelar una cita" on the right, all in view (owner, 2026-12-19).
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-cancel-title"
        className="bg-white dark:bg-gray-950 rounded-t-2xl sm:rounded-xl shadow-lg border border-b-0 sm:border-b border-gray-200 dark:border-gray-800 w-full sm:max-w-md md:max-w-3xl max-h-[92vh] supports-[height:100dvh]:max-h-[92dvh] sm:max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 sm:py-4 border-b border-gray-200 dark:border-gray-800">
          <h2 id="calendar-cancel-title" className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white">
            <CalendarCog size={18} className="text-primary shrink-0" aria-hidden="true" />
            {copy.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="h-11 w-11 -mr-2.5 shrink-0 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-200 transition-colors"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 overflow-y-auto overscroll-contain scrollbar-slim">
          <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-300">{copy.intro}</p>

          {!shown && !loadFailed && (
            <div className="mt-5 space-y-3 animate-pulse" aria-busy="true">
              <span className="sr-only">{copy.previewLoading}</span>
              <div className="h-4 w-1/3 rounded bg-gray-100 dark:bg-gray-800" />
              <div className="h-11 w-full rounded bg-gray-100 dark:bg-gray-800" />
              <div className="h-16 w-full rounded-lg bg-gray-100 dark:bg-gray-800" />
              <div className="h-16 w-full rounded-lg bg-gray-100 dark:bg-gray-800" />
            </div>
          )}
          {loadFailed && (
            <p className="mt-5 flex items-start gap-2 text-sm text-gray-700 dark:text-gray-200">
              <CircleAlert size={16} className="mt-0.5 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
              {copy.loadError}
            </p>
          )}

          {shown && (
            <div className="mt-5 space-y-6 md:space-y-0 md:grid md:grid-cols-2">
              <div className="space-y-6 min-w-0 md:pr-8">
              <SwatchPicker
                name="event-color"
                legend={copy.eventColorTitle}
                description={copy.eventColorDesc}
                choices={[null, ...eventChoices]}
                value={shown.eventColorId}
                labelOf={(id) => (id ? colorName(id) : copy.eventColorNone)}
                onChoose={(id) => void choose(withEventColorChoice(shown, id))}
              />

              <SwatchPicker
                name="confirmed-color"
                legend={copy.confirmedColorTitle}
                description={copy.confirmedColorDesc}
                choices={[null, ...confirmedChoices]}
                value={shown.confirmedColorId}
                labelOf={(id) => (id ? colorName(id) : brandLabel)}
                onChoose={(id) => void choose(withConfirmedColorChoice(shown, id))}
                noneShows={brandConfirmedId}
              />

              <HandColorsSwitch
                checked={shown.handColors === true}
                title={copy.handColorsTitle}
                description={copy.handColorsDesc}
                onChange={(on) => void choose(withHandColorsChoice(shown, on))}
              />
              </div>

              <section className="min-w-0 pt-6 border-t border-gray-100 dark:border-gray-800 md:pt-0 md:border-t-0 md:border-l md:pl-8" aria-labelledby="calendar-cancel-mode-title">
                <h3 id="calendar-cancel-mode-title" className="text-sm font-semibold text-gray-900 dark:text-white">{copy.cancelTitle}</h3>
                <div className="mt-3 space-y-2" role="radiogroup" aria-labelledby="calendar-cancel-mode-title">
                  <ModeCard
                    value="delete"
                    checked={mode === "delete"}
                    title={copy.deleteLabel}
                    description={copy.deleteDesc}
                    onChoose={() => void choose(withModeChoice(shown, "delete"))}
                  />
                  <ModeCard
                    value="keep"
                    checked={mode === "keep"}
                    title={copy.keepLabel}
                    description={copy.keepDesc}
                    onChoose={() => void choose(withModeChoice(shown, "keep"))}
                  />
                </div>

                {mode === "keep" && (
                  <div className="mt-4 sm:pl-7">
                    <SwatchPicker
                      name="cancel-color"
                      legend={copy.colorLabel}
                      choices={cancelChoices}
                      value={cancelColorId}
                      labelOf={(id) => (id ? colorName(id) : "")}
                      onChoose={(id) => id && void choose(withCancelColorChoice(shown, id as CancelColorId))}
                    />
                  </div>
                )}

                {ask && (
                  <div className="mt-4 rounded-lg border border-gray-200 dark:border-gray-700 p-3" role="alert">
                    <p className="flex items-start gap-2 text-sm text-gray-800 dark:text-gray-100">
                      <CircleAlert size={16} className="mt-0.5 shrink-0 text-gray-500 dark:text-gray-400" aria-hidden="true" />
                      {askText}
                    </p>
                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => answer(false)}
                        className="px-3 py-1.5 min-h-11 sm:min-h-0 text-sm font-medium rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                      >
                        {copy.no}
                      </button>
                      <button
                        type="button"
                        onClick={() => answer(true)}
                        className="px-3 py-1.5 min-h-11 sm:min-h-0 text-sm font-semibold rounded-lg bg-primary text-[color:var(--on-primary)] hover:opacity-90 transition-opacity"
                      >
                        {copy.yes}
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-gray-200 dark:border-gray-800">
          <p
            className={`flex items-center gap-1.5 min-w-0 text-xs ${status.kind === "error" ? "text-red-600 dark:text-red-400" : "text-gray-500 dark:text-gray-400"}`}
            aria-live="polite"
          >
            {statusIcon}
            <span>{statusText}</span>
          </p>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 px-4 py-2 min-h-11 sm:min-h-0 text-sm font-medium rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
          >
            {t.common.close}
          </button>
        </div>
      </div>
    </div>
  );
}
