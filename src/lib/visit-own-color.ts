// src/lib/visit-own-color.ts
// A visit's own color (plan color-de-cita v3; owner, 2026-12-20). The color lives on the visit's Google event
// (`colorId`), never in the database, so Google and the app never disagree. Hidden marks on the event say who put each
// color (calendar-event-marks.ts): an own color is one the business chose, in the panel or by hand in Google, never one
// the app painted for a status. The app shows an own color always; a hand color is respected by confirm and reopen only
// with the switch "Respetar los colores que pongo a mano en Google" (owner, P5), a panel color always. The cancel color
// is never own: it frees the hour. Pure and browser-safe.
//
// Metaphor: every sticker on the card carries a hidden signature, "put by you" or "put by the app"; the app only
// replaces its own stickers, and covers yours only with the "cancelled" one.
import { GOOGLE_COLOR_IDS, confirmedColorFor, type CalendarColors } from "@/lib/calendar-event-color";
import { googleColorChange } from "@/lib/calendar-color";
import {
  CANCEL_MARK,
  COLOR_BEFORE_MARK,
  CONFIRMED_MARK,
  NO_COLOR_MARK,
  ORIGINAL_MARK,
  OWN_MARK,
  REST_MARK,
} from "@/lib/calendar-event-marks";
import type { ReopenBefore } from "@/lib/calendar-cancel-paint";

export { CONFIRMED_MARK, NO_COLOR_MARK, ORIGINAL_MARK, OWN_MARK, REST_MARK };

/** An event's color and our marks. `before` keeps "" and `original` keeps "none" (it had no color); null: no mark. */
export interface ColorMarks {
  readonly colorId: string | null;
  readonly own: string | null;
  readonly rest: string | null;
  readonly confirmed: string | null;
  readonly cancelled: string | null;
  readonly before: string | null;
  readonly original: string | null;
}

/** What the business's settings say about colors right now. */
export interface ColorContext {
  /** The cancel color in use ("Mantener con color"), else null. */
  readonly cancelColorId: string | null;
  /** The visits' color from the settings (null: the calendar's own). */
  readonly eventColorId: string | null;
  /** The switch "Respetar los colores que pongo a mano en Google" (off by default). */
  readonly handColors: boolean;
}

export interface OwnColor {
  readonly colorId: string;
  /** "panel": chosen in the app; "hand": painted in Google. */
  readonly by: "panel" | "hand";
}

/** The shape of a color write: the color (when it changes) and the marks set (string) or removed (null). */
export interface ColorPatch {
  readonly colorId?: string | null;
  readonly extendedProperties: { readonly private: Readonly<Record<string, string | null>> };
}

const markOf = (marks: Readonly<Record<string, unknown>>, key: string): string | null => {
  const value = marks[key];
  return typeof value === "string" && value !== "" ? value : null;
};
const keptMarkOf = (marks: Readonly<Record<string, unknown>>, key: string): string | null => {
  const value = marks[key];
  return typeof value === "string" ? value : null;
};

/** The color and our marks of a raw Google event. */
export function colorMarksOf(event: {
  colorId?: string | null;
  extendedProperties?: { private?: Readonly<Record<string, unknown>> | null } | null;
}): ColorMarks {
  const marks = event.extendedProperties?.private ?? {};
  return {
    colorId: typeof event.colorId === "string" && event.colorId !== "" ? event.colorId : null,
    own: markOf(marks, OWN_MARK),
    rest: markOf(marks, REST_MARK),
    confirmed: markOf(marks, CONFIRMED_MARK),
    cancelled: markOf(marks, CANCEL_MARK),
    before: keptMarkOf(marks, COLOR_BEFORE_MARK),
    original: keptMarkOf(marks, ORIGINAL_MARK),
  };
}

/** The settings as the color rules read them. */
export function colorContextOf(colors: CalendarColors, handColors: boolean): ColorContext {
  return {
    cancelColorId: colors.cancel.mode === "keep" ? colors.cancel.colorId : null,
    eventColorId: colors.eventColorId,
    handColors,
  };
}

/**
 * The event's own color, or null. Panel: our panel mark and that color still on. Hand: a color that matches none of our
 * marks and is not today's visits' color. Never the cancel color (arch 5), so reopening never brings "cancelled" back.
 */
export function ownColorOf(marks: ColorMarks, ctx: ColorContext): OwnColor | null {
  const colorId = marks.colorId;
  if (!colorId) return null;
  if (colorId === ctx.cancelColorId || colorId === marks.cancelled) return null;
  if (marks.own === colorId) return { colorId, by: "panel" };
  if (colorId === marks.confirmed || colorId === marks.rest || colorId === ctx.eventColorId) return null;
  return { colorId, by: "hand" };
}

/** The own color the app must not paint over: a panel color always, a hand color only with the switch on. */
export function respectedOwnColor(marks: ColorMarks, ctx: ColorContext): OwnColor | null {
  const own = ownColorOf(marks, ctx);
  return own && (own.by === "panel" || ctx.handColors) ? own : null;
}

/** What the app shows for a visit: its own color (null: none) and the colors the panel offers. */
export interface CalendarColorView {
  readonly colorId: string | null;
  readonly by: "panel" | "hand" | null;
  readonly choices: readonly string[];
}

export function calendarColorViewOf(marks: ColorMarks, ctx: ColorContext, choices: readonly string[]): CalendarColorView {
  const own = ownColorOf(marks, ctx);
  return { colorId: own?.colorId ?? null, by: own?.by ?? null, choices };
}

/** The colors the panel offers: Google's, minus the cancel color in use and the confirmed color (owner, P4). */
export function ownColorChoices(colors: CalendarColors, brandHex: string | null | undefined): string[] {
  const cancel = colors.cancel.mode === "keep" ? colors.cancel.colorId : null;
  const confirmed = confirmedColorFor(brandHex, colors);
  return GOOGLE_COLOR_IDS.filter((id) => id !== cancel && id !== confirmed);
}

export interface PanelPaintOptions {
  readonly imported: boolean;
  readonly confirmed: boolean;
  readonly ctx: ColorContext;
  /** The confirmed color now (`confirmedColorFor`): "Sin color propio" on a confirmed native visit goes back to it. */
  readonly confirmedColorId: string | null;
}

/** Which field of ColorMarks holds each mark we write. */
const MARK_FIELD: Readonly<Record<string, keyof ColorMarks>> = {
  [OWN_MARK]: "own",
  [REST_MARK]: "rest",
  [CONFIRMED_MARK]: "confirmed",
  [ORIGINAL_MARK]: "original",
  [CANCEL_MARK]: "cancelled",
  [COLOR_BEFORE_MARK]: "before",
};

/**
 * The marks to write, without a removal (null) of a mark the event does not have: Google refuses it with 400
 * "required" (owner's real test, 2026-12-20). A null for a mark it has removes it, as before.
 */
function knownMarks(set: Readonly<Record<string, string | null>>, marks: ColorMarks): Record<string, string | null> {
  return Object.fromEntries(
    Object.entries(set).filter(([key, value]) => value !== null || !(key in MARK_FIELD) || marks[MARK_FIELD[key]] !== null),
  );
}

/** "Sin color propio" on an imported event: the color it had back, never the app's colors (arch v3 1). */
function importedClearPatch(marks: ColorMarks, ctx: ColorContext): ColorPatch | null {
  if (marks.own === null && marks.original === null) return null;
  const clear = knownMarks({ [OWN_MARK]: null, [ORIGINAL_MARK]: null }, marks);
  // Changed in Google after the panel paint: that color stays, only our marks go.
  if (marks.own === null || marks.colorId !== marks.own) return { extendedProperties: { private: clear } };
  // "none" (and an empty mark written before) means it had no color.
  const original = marks.original && marks.original !== NO_COLOR_MARK ? marks.original : null;
  return { colorId: original === ctx.cancelColorId ? null : original, extendedProperties: { private: clear } };
}

/** "Sin color propio" on a native visit: the color confirm or the settings would give it (arch 2). */
function nativeClearPatch(marks: ColorMarks, opts: PanelPaintOptions): ColorPatch | null {
  const target = opts.confirmed ? opts.confirmedColorId : opts.ctx.eventColorId;
  if (marks.own === null && marks.colorId === target) return null;
  return {
    colorId: target,
    extendedProperties: {
      private: knownMarks(
        {
          [OWN_MARK]: null,
          [CONFIRMED_MARK]: opts.confirmed ? target : null,
          [REST_MARK]: opts.confirmed ? null : target,
        },
        marks,
      ),
    },
  };
}

/**
 * The write for a color chosen in the panel (null: "Sin color propio"), or null when nothing changes. A chosen color
 * clears our old confirmed mark, so unconfirming never removes it (arch v3 2). An imported event's first paint keeps the
 * color it had in another mark, never overwritten by a second paint.
 */
export function panelColorPatch(marks: ColorMarks, chosen: string | null, opts: PanelPaintOptions): ColorPatch | null {
  if (chosen === null) return opts.imported ? importedClearPatch(marks, opts.ctx) : nativeClearPatch(marks, opts);
  if (marks.own === chosen && marks.colorId === chosen && marks.confirmed === null) return null;
  const original: Record<string, string> = opts.imported && marks.original === null ? { [ORIGINAL_MARK]: marks.colorId ?? NO_COLOR_MARK } : {};
  return { colorId: chosen, extendedProperties: { private: knownMarks({ [OWN_MARK]: chosen, [CONFIRMED_MARK]: null, ...original }, marks) } };
}

/**
 * Confirm or unconfirm: the confirmed paint of today (`googleColorChange`), except over a respected own color.
 * Unconfirming writes the visits' color with its mark.
 */
export function confirmColorPatch(marks: ColorMarks, ours: string | null, confirmed: boolean, ctx: ColorContext): ColorPatch | null {
  if (confirmed && respectedOwnColor(marks, ctx)) return null;
  const next = googleColorChange({ colorId: marks.colorId, mark: marks.confirmed }, ours, confirmed, ctx.eventColorId);
  if (!next) return null;
  const rest: Record<string, string | null> = confirmed ? {} : { [REST_MARK]: ctx.eventColorId };
  return { colorId: next.colorId, extendedProperties: { private: knownMarks({ [CONFIRMED_MARK]: next.mark, ...rest }, marks) } };
}

/** A new event's color: an own color carried from the event it replaces (arch 3), else the visits' color. */
export function createColorOf(
  ownColorId: string | null,
  eventColorId: string | null,
): { readonly colorId: string | null; readonly private: Readonly<Record<string, string>> } {
  if (ownColorId) return { colorId: ownColorId, private: { [OWN_MARK]: ownColorId } };
  if (eventColorId) return { colorId: eventColorId, private: { [REST_MARK]: eventColorId } };
  return { colorId: null, private: {} };
}

/**
 * What reopening does with the color the event had before the cancel paint: a respected own color comes back (arch 4);
 * a panel color that is now the cancel color never does (arch fix 2: reopening must not look cancelled); anything else
 * follows main's path (a hand color with the switch off included).
 */
export function reopenBeforeOf(marks: ColorMarks, ctx: ColorContext): ReopenBefore {
  if (!marks.before) return "default";
  if (respectedOwnColor({ ...marks, colorId: marks.before, cancelled: null }, ctx)) return "keep";
  return marks.own === marks.before ? "drop" : "default";
}

/** The JSON body of a color write: without marks to write, only the color (Google is never sent an empty object). */
export function colorPatchBody(patch: ColorPatch): Record<string, unknown> {
  const marks = patch.extendedProperties.private;
  const color = "colorId" in patch ? { colorId: patch.colorId ?? null } : {};
  return Object.keys(marks).length > 0 ? { ...color, extendedProperties: { private: marks } } : color;
}

/** The marks after a write: what the panel shows right after painting. */
export function applyColorPatch(marks: ColorMarks, patch: ColorPatch): ColorMarks {
  const set = patch.extendedProperties.private;
  const pick = (key: string, current: string | null) => (key in set ? set[key] || null : current);
  const keep = (key: string, current: string | null) => (key in set ? set[key] : current);
  return {
    colorId: "colorId" in patch ? patch.colorId ?? null : marks.colorId,
    own: pick(OWN_MARK, marks.own),
    rest: pick(REST_MARK, marks.rest),
    confirmed: pick(CONFIRMED_MARK, marks.confirmed),
    cancelled: pick(CANCEL_MARK, marks.cancelled),
    before: keep(COLOR_BEFORE_MARK, marks.before),
    original: keep(ORIGINAL_MARK, marks.original),
  };
}
