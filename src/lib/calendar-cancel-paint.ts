// src/lib/calendar-cancel-paint.ts
// "Mantener con color" (plan importadas-mover-google, P3, P4 and P12): the PATCH that paints a cancelled visit's Google
// event, and the one that undoes it on reopen. Two hidden marks live on the event (extendedProperties.private, merged key
// by key by Google): `naCancelledColor`, the color the app put, and `naColorBefore`, the color it had ("" for none).
// A color changed by hand after cancelling is never undone. Pure: no network.
//
// Metaphor: a sticky note on the back of the page: "the orange is mine; before it was green".

import { CANCEL_MARK, COLOR_BEFORE_MARK, REST_MARK } from "@/lib/calendar-event-marks";

export { CANCEL_MARK, COLOR_BEFORE_MARK };

/** A guest exactly as Google gives it: a PATCH replaces the whole list, so every other guest goes back unchanged. */
export type Attendee = Readonly<Record<string, unknown>> & { readonly email?: string };

export interface PaintState {
  readonly colorId: string | null;
  readonly cancelMark: string | null;
  readonly colorBefore: string | null;
  readonly attendees: readonly Attendee[];
}

export interface EventPatch {
  readonly colorId?: string | null;
  readonly extendedProperties: { readonly private: Readonly<Record<string, string | null>> };
  readonly attendees?: readonly Attendee[];
}

const sameEmail = (a: string | undefined, b: string) => typeof a === "string" && a.trim().toLowerCase() === b.trim().toLowerCase();

/** The PATCH that paints the event; null when it is already painted that way. */
export function cancelPaintPatch(state: PaintState, colorId: string, removeEmail: string | null): EventPatch | null {
  const guestsLeft = removeEmail ? state.attendees.filter((a) => !sameEmail(a.email, removeEmail)) : state.attendees;
  const guestsChange = guestsLeft.length !== state.attendees.length;
  if (state.cancelMark === colorId && state.colorId === colorId && !guestsChange) return null;
  // Painted before (another cancel color): the color it had before the first paint is the one to give back.
  const before = state.cancelMark ? state.colorBefore ?? "" : state.colorId ?? "";
  return {
    colorId,
    extendedProperties: { private: { [CANCEL_MARK]: colorId, [COLOR_BEFORE_MARK]: before } },
    ...(guestsChange ? { attendees: guestsLeft } : {}),
  };
}

/**
 * What reopening does with the color the event had before the cancel paint (plan color-de-cita; decided with the marks
 * by `reopenBeforeOf`): "keep" (a respected own color comes back), "drop" (a panel color that is now the cancel color
 * never comes back: the visits' color, or none) or "default" (as before: the visits' color, else the color it had).
 */
export type ReopenBefore = "keep" | "drop" | "default" | "original" | "rest";

/**
 * An imported event the app painted (plan colores-cita-espejo v1.2). Mode "original": reopening gives back the color it
 * had and clears our paint marks. Mode "rest" (the switch is on): the visits' color, the confirmed mark goes and the color
 * it had stays saved. The confirmed paint is set again from the facts afterwards.
 */
export interface ReopenOriginal {
  /** The color it had (null: none, also when it is today's cancel color). Not used in mode "rest". */
  readonly colorId: string | null;
  /** The names of our paint marks the event carries, to remove. */
  readonly clear: readonly string[];
}

/** The PATCH that undoes our paint on reopen (and invites the patient again); null when the event carries no mark of ours. */
export function reopenPaintPatch(
  state: PaintState,
  addEmail: string | null,
  eventColorId: string | null = null,
  beforeMode: ReopenBefore = "default",
  original: ReopenOriginal | null = null,
): EventPatch | null {
  if (!state.cancelMark) return null;
  const ourColorStill = state.colorId === state.cancelMark;
  const missing = !!addEmail && !state.attendees.some((a) => sameEmail(a.email, addEmail));
  const before = state.colorBefore ? state.colorBefore : null;
  // The visits' color chosen by the admin (plan §C) wins over the color it had; none chosen: the color it had, as before.
  const back =
    beforeMode === "original" && original
      ? original.colorId
      : beforeMode === "rest"
        ? eventColorId
        : beforeMode === "keep"
        ? before
        : beforeMode === "drop"
          ? eventColorId
          : eventColorId ?? before;
  // The visits' color written by the app carries its mark, so it is never taken for an own color later.
  const rest: Record<string, string> =
    ourColorStill && beforeMode !== "keep" && beforeMode !== "original" && eventColorId !== null && back === eventColorId
      ? { [REST_MARK]: eventColorId }
      : {};
  const cleared: Record<string, null> = (beforeMode === "original" || beforeMode === "rest") && original ? Object.fromEntries(original.clear.map((name) => [name, null])) : {};
  return {
    ...(ourColorStill ? { colorId: back } : {}),
    extendedProperties: { private: { [CANCEL_MARK]: null, [COLOR_BEFORE_MARK]: null, ...cleared, ...rest } },
    ...(missing && addEmail ? { attendees: [...state.attendees, { email: addEmail }] } : {}),
  };
}

/** Only a change of guests tells anyone (the patient: removed or invited again). A color alone is silent. */
export function sendUpdatesFor(patch: EventPatch): "all" | "none" {
  return patch.attendees ? "all" : "none";
}

/** What our marks and guests look like on a raw Google event. */
export function paintStateOf(event: {
  colorId?: string | null;
  attendees?: readonly Attendee[] | null;
  extendedProperties?: { private?: Readonly<Record<string, string | undefined>> | null } | null;
}): PaintState {
  const marks = event.extendedProperties?.private ?? {};
  return {
    colorId: event.colorId ?? null,
    cancelMark: marks[CANCEL_MARK] || null,
    colorBefore: marks[COLOR_BEFORE_MARK] ?? null,
    attendees: Array.isArray(event.attendees) ? event.attendees : [],
  };
}
