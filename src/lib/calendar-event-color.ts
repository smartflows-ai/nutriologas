// src/lib/calendar-event-color.ts
// The color of the visits the app puts in Google (plan importadas-mover-google §C; owner, 2026-12-19): the admin picks
// one of Google's colors, or none (the calendar's own color, the default), for new and reopened events. It is never the
// cancel color, and the confirmed color moves aside from both (owner, fb-215). Stored next to the cancel setting in the
// Google connection's metadata, no SQL. Pure and browser-safe.
//
// Metaphor: the business picks the crayon for its cards; the "cancelled" crayon and the "confirmed" crayon stay apart.
import { GOOGLE_EVENT_COLORS } from "@/lib/calendar-color";
import {
  DELETE_SETTING,
  cancelSettingInput,
  cancelSettingOf,
  objectOf,
  type CancelSetting,
} from "@/lib/calendar-cancel-mode";

export const EVENT_COLOR_KEY = "eventColorId";

/** Google's palette ids, in Google's order ("1" to "11"). */
export const GOOGLE_COLOR_IDS: readonly string[] = Object.keys(GOOGLE_EVENT_COLORS).sort((a, b) => Number(a) - Number(b));

export interface CalendarColors {
  readonly cancel: CancelSetting;
  /** Null: no color of ours, the calendar's own. */
  readonly eventColorId: string | null;
}

export const NO_COLORS: CalendarColors = { cancel: DELETE_SETTING, eventColorId: null };

function isGoogleColorId(value: unknown): value is string {
  return typeof value === "string" && GOOGLE_COLOR_IDS.includes(value);
}

/** The stored visits' color; anything else is "no color". */
export function eventColorOf(metadata: unknown): string | null {
  const value = objectOf(metadata)[EVENT_COLOR_KEY];
  return isGoogleColorId(value) ? value : null;
}

export function calendarColorsOf(metadata: unknown): CalendarColors {
  return { cancel: cancelSettingOf(metadata), eventColorId: eventColorOf(metadata) };
}

/** The visits' colors offered: all of Google's, minus the cancel color in use. */
export function eventColorChoices(cancel: CancelSetting): string[] {
  return GOOGLE_COLOR_IDS.filter((id) => cancel.mode !== "keep" || id !== cancel.colorId);
}

/** The colors the confirmed color must not take: the cancel color in use and the visits' color. */
export function confirmedColorExclusions(colors: CalendarColors): string[] {
  return [colors.cancel.mode === "keep" ? colors.cancel.colorId : null, colors.eventColorId].filter(
    (id): id is string => id !== null,
  );
}

export type CalendarSettingsInput =
  | { readonly ok: true; readonly setting: CancelSetting; readonly eventColorId: string | null }
  | { readonly ok: false; readonly error: "invalid_mode" | "invalid_color" | "invalid_event_color" | "same_color" };

/**
 * Validates what the settings window sends: the cancel setting and the visits' color, checked together. A window that
 * does not send `eventColorId` keeps the stored one.
 */
export function calendarSettingsInput(body: unknown, storedEventColorId: string | null): CalendarSettingsInput {
  const cancel = cancelSettingInput(body);
  if (!cancel.ok) return cancel;
  const input = objectOf(body);
  let eventColorId = storedEventColorId;
  if ("eventColorId" in input) {
    if (input.eventColorId !== null && !isGoogleColorId(input.eventColorId)) return { ok: false, error: "invalid_event_color" };
    eventColorId = input.eventColorId;
  }
  if (cancel.setting.mode === "keep" && cancel.setting.colorId === eventColorId) return { ok: false, error: "same_color" };
  return { ok: true, setting: cancel.setting, eventColorId };
}

/** A new metadata object with the visits' color set or removed; every other key is kept. The input is not changed. */
export function withEventColor(metadata: unknown, eventColorId: string | null): Record<string, unknown> {
  const { [EVENT_COLOR_KEY]: _old, ...rest } = objectOf(metadata);
  return eventColorId ? { ...rest, [EVENT_COLOR_KEY]: eventColorId } : { ...rest };
}
