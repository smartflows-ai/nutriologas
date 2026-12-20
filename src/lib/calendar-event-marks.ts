// src/lib/calendar-event-marks.ts
// The names of the hidden marks the app writes on a Google event (extendedProperties.private, merged key by key by
// Google). Each says who put a color, so the app never takes a business's color for its own. One list, so the
// cancel paint, the confirmed paint and the visit's own color (plan color-de-cita) never import each other. Pure.

/** The confirmed color the app painted. */
export const CONFIRMED_MARK = "naConfirmedColor";
/** The cancel color the app painted ("Mantener con color"). */
export const CANCEL_MARK = "naCancelledColor";
/** The color the event had before the cancel paint ("" for none). */
export const COLOR_BEFORE_MARK = "naColorBefore";
/** The color chosen for this visit in the panel (plan color-de-cita). */
export const OWN_MARK = "naOwnColor";
/** The visits' color from the settings, each time the app writes it (create, unconfirm, reopen). */
export const REST_MARK = "naRestColor";
/** An imported event's color before its first panel paint (NO_COLOR_MARK for none), given back by "Sin color propio". */
export const ORIGINAL_MARK = "naColorOriginal";
/**
 * "It had no color", in a mark. Google refuses an empty value ("required"; owner's real test, 2026-12-20), so an
 * empty mark is never written. Read back as no color; never sent as a colorId.
 */
export const NO_COLOR_MARK = "none";
