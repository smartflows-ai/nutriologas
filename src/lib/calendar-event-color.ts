// src/lib/calendar-event-color.ts
// The color of the visits the app puts in Google (plan importadas-mover-google §C; owner, 2026-12-19): the admin picks
// one of Google's colors, or none (the calendar's own color, the default), for new and reopened events. It is never the
// cancel color, and the confirmed color moves aside from both (owner, fb-215). Stored next to the cancel setting in the
// Google connection's metadata, no SQL. Pure and browser-safe.
// v12 (owner, 2026-12-19): the confirmed color can be chosen too. By default (null) it is the Google tone nearest to the
// brand, as before. The three colors always differ: the last choice wins and the other one moves.
//
// Metaphor: the business picks the crayon for its cards; the "cancelled" crayon and the "confirmed" crayon stay apart.
import { GOOGLE_EVENT_COLORS, googleColorIdFor } from "@/lib/calendar-color";
import {
  DELETE_SETTING,
  cancelSettingInput,
  cancelSettingOf,
  objectOf,
  type CancelSetting,
} from "@/lib/calendar-cancel-mode";

export const EVENT_COLOR_KEY = "eventColorId";
export const CONFIRMED_COLOR_KEY = "confirmedColorId";
/** The switch "Respetar los colores que pongo a mano en Google" (plan color-de-cita, owner P5): off when missing. */
export const HAND_COLORS_KEY = "handColorsRespected";
/** The switch "Pintar también mis citas importadas" (plan colores-cita-espejo, owner D8): off when missing. */
export const PAINT_IMPORTED_KEY = "paintImported";

/** Google's palette ids, in Google's order ("1" to "11"). */
export const GOOGLE_COLOR_IDS: readonly string[] = Object.keys(GOOGLE_EVENT_COLORS).sort((a, b) => Number(a) - Number(b));

export interface CalendarColors {
  readonly cancel: CancelSetting;
  /** Null: no color of ours, the calendar's own. */
  readonly eventColorId: string | null;
  /** Null: the Google tone nearest to the brand, as before v12. */
  readonly confirmedColorId: string | null;
}

export const NO_COLORS: CalendarColors = { cancel: DELETE_SETTING, eventColorId: null, confirmedColorId: null };

function isGoogleColorId(value: unknown): value is string {
  return typeof value === "string" && GOOGLE_COLOR_IDS.includes(value);
}

/** The stored visits' color; anything else is "no color". */
export function eventColorOf(metadata: unknown): string | null {
  const value = objectOf(metadata)[EVENT_COLOR_KEY];
  return isGoogleColorId(value) ? value : null;
}

/** The stored confirmed color; anything else is the brand default. */
export function confirmedColorOf(metadata: unknown): string | null {
  const value = objectOf(metadata)[CONFIRMED_COLOR_KEY];
  return isGoogleColorId(value) ? value : null;
}

/** The switch for colors painted by hand in Google: only a stored true turns it on. */
export function handColorsOf(metadata: unknown): boolean {
  return objectOf(metadata)[HAND_COLORS_KEY] === true;
}

/** The switch for painting imported visits' events: only a stored true turns it on. */
export function paintImportedOf(metadata: unknown): boolean {
  return objectOf(metadata)[PAINT_IMPORTED_KEY] === true;
}

export function calendarColorsOf(metadata: unknown): CalendarColors {
  return { cancel: cancelSettingOf(metadata), eventColorId: eventColorOf(metadata), confirmedColorId: confirmedColorOf(metadata) };
}

/** The visits' colors offered: all of Google's, minus the cancel color in use. */
export function eventColorChoices(cancel: CancelSetting): string[] {
  return GOOGLE_COLOR_IDS.filter((id) => cancel.mode !== "keep" || id !== cancel.colorId);
}

/** The colors the confirmed color must not take: the cancel color in use and the visits' color. */
export function confirmedColorExclusions(colors: Pick<CalendarColors, "cancel" | "eventColorId">): string[] {
  return [colors.cancel.mode === "keep" ? colors.cancel.colorId : null, colors.eventColorId].filter(
    (id): id is string => id !== null,
  );
}

/** The confirmed colors offered: all of Google's, minus the visits' color and the cancel color in use. */
export function confirmedColorChoices(cancel: CancelSetting, eventColorId: string | null): string[] {
  const taken = confirmedColorExclusions({ cancel, eventColorId });
  return GOOGLE_COLOR_IDS.filter((id) => !taken.includes(id));
}

/**
 * The color a confirmed visit gets in Google: the chosen one, else the tone nearest to the brand skipping the other two
 * (null brand: none, as before). A stored choice that clashes (written by hand) falls back to the brand.
 */
export function confirmedColorFor(brandHex: string | null | undefined, colors: CalendarColors): string | null {
  const exclusions = confirmedColorExclusions(colors);
  if (colors.confirmedColorId && !exclusions.includes(colors.confirmedColorId)) return colors.confirmedColorId;
  return googleColorIdFor(brandHex, exclusions);
}

export type CalendarSettingsInput =
  | {
      readonly ok: true;
      readonly setting: CancelSetting;
      readonly eventColorId: string | null;
      readonly confirmedColorId: string | null;
      readonly handColors: boolean;
      readonly paintImported: boolean;
    }
  | {
      readonly ok: false;
      readonly error:
        | "invalid_mode"
        | "invalid_color"
        | "invalid_event_color"
        | "invalid_confirmed_color"
        | "invalid_hand_colors"
        | "invalid_paint_imported"
        | "same_color";
    };

type ColorRead = { readonly ok: true; readonly value: string | null } | { readonly ok: false };

/** A color key of the body: absent keeps the stored value; null or one of Google's ids is accepted. */
function colorInput(input: Record<string, unknown>, key: string, stored: string | null): ColorRead {
  if (!(key in input)) return { ok: true, value: stored };
  const value = input[key];
  if (value !== null && !isGoogleColorId(value)) return { ok: false };
  return { ok: true, value };
}

/**
 * Validates what the settings window sends: the cancel setting, the visits' color and the confirmed color, checked
 * together (the three always differ). A color key the window does not send keeps the stored one.
 */
export function calendarSettingsInput(
  body: unknown,
  stored: {
    readonly eventColorId: string | null;
    readonly confirmedColorId: string | null;
    readonly handColors?: boolean;
    readonly paintImported?: boolean;
  },
): CalendarSettingsInput {
  const cancel = cancelSettingInput(body);
  if (!cancel.ok) return cancel;
  const input = objectOf(body);
  const event = colorInput(input, EVENT_COLOR_KEY, stored.eventColorId);
  if (!event.ok) return { ok: false, error: "invalid_event_color" };
  const confirmed = colorInput(input, CONFIRMED_COLOR_KEY, stored.confirmedColorId);
  if (!confirmed.ok) return { ok: false, error: "invalid_confirmed_color" };
  const cancelColor = cancel.setting.mode === "keep" ? cancel.setting.colorId : null;
  const chosen = [cancelColor, event.value, confirmed.value].filter((id): id is string => id !== null);
  if (new Set(chosen).size !== chosen.length) return { ok: false, error: "same_color" };
  // The switch: absent keeps the stored value; only true or false is accepted.
  const hand = HAND_COLORS_KEY in input ? input[HAND_COLORS_KEY] : stored.handColors === true;
  if (typeof hand !== "boolean") return { ok: false, error: "invalid_hand_colors" };
  // The switch for imported visits works the same way.
  const paint = PAINT_IMPORTED_KEY in input ? input[PAINT_IMPORTED_KEY] : stored.paintImported === true;
  if (typeof paint !== "boolean") return { ok: false, error: "invalid_paint_imported" };
  return { ok: true, setting: cancel.setting, eventColorId: event.value, confirmedColorId: confirmed.value, handColors: hand, paintImported: paint };
}

/** A new metadata object with the visits' color set or removed; every other key is kept. The input is not changed. */
export function withEventColor(metadata: unknown, eventColorId: string | null): Record<string, unknown> {
  const { [EVENT_COLOR_KEY]: _old, ...rest } = objectOf(metadata);
  return eventColorId ? { ...rest, [EVENT_COLOR_KEY]: eventColorId } : { ...rest };
}

/** A new metadata object with the switch on, or without it (off); every other key is kept. The input is not changed. */
export function withHandColors(metadata: unknown, on: boolean): Record<string, unknown> {
  const { [HAND_COLORS_KEY]: _old, ...rest } = objectOf(metadata);
  return on ? { ...rest, [HAND_COLORS_KEY]: true } : { ...rest };
}

/** A new metadata object with the imported-visits switch on, or without it (off); every other key is kept. */
export function withPaintImported(metadata: unknown, on: boolean): Record<string, unknown> {
  const { [PAINT_IMPORTED_KEY]: _old, ...rest } = objectOf(metadata);
  return on ? { ...rest, [PAINT_IMPORTED_KEY]: true } : { ...rest };
}

/** A new metadata object with the confirmed color set or removed (brand default); every other key is kept. */
export function withConfirmedColor(metadata: unknown, confirmedColorId: string | null): Record<string, unknown> {
  const { [CONFIRMED_COLOR_KEY]: _old, ...rest } = objectOf(metadata);
  return confirmedColorId ? { ...rest, [CONFIRMED_COLOR_KEY]: confirmedColorId } : { ...rest };
}
