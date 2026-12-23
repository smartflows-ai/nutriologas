// src/lib/agenda-state-color.ts
// Plan colores-cita-espejo, part C (#255; owner D6, D10): "one state, one color, on both sides". With Google
// connected, the agenda fills each visit with the Google color of its state, the same one the calendar sync paints:
// scheduled and waiting with the visits' color, confirmed with the confirmed color, cancelled ("Mantener con color")
// with the cancel color. A visit's own color wins while it is active. Without Google, or where Google has no color
// for the state ("Sin color", "Eliminar del calendario", no brand), the brand's tones are used (statusStyle.ts).
// The rule follows the state, not the color an event has today: until the one-time brush runs, an older event in
// Google may still show its old color (owner, accepted on 23-dic). Pure and client-safe.
//
// Metaphor: the legend of the map and the map use the same crayons.
import type { AgendaLook } from "@/lib/agenda-event-look";
import { GOOGLE_EVENT_COLORS, textOnGoogleColor } from "@/lib/calendar-color";
import { calendarColorsOf, confirmedColorFor, type CalendarColors } from "@/lib/calendar-event-color";

/** What the agenda needs to know about the business's colors: no token, mail or id of the connection. */
export interface AgendaColors {
  /** A Google calendar is connected: the states take Google's colors. */
  readonly google: boolean;
  /** Scheduled and waiting; null: the calendar's own color ("Sin color"). */
  readonly scheduledColorId: string | null;
  /** Confirmed: the chosen one, else the tone nearest to the brand, as the confirm paints it. */
  readonly confirmedColorId: string | null;
  /** Cancelled with "Mantener con color"; null with "Eliminar del calendario" (the event is gone). */
  readonly cancelledColorId: string | null;
}

export const BRAND_ONLY: AgendaColors = { google: false, scheduledColorId: null, confirmedColorId: null, cancelledColorId: null };

export type StateFill =
  | { readonly kind: "google"; readonly colorId: string; readonly hex: string; readonly text: string }
  | { readonly kind: "brand" };

const BRAND_FILL: StateFill = { kind: "brand" };

/** The looks whose block takes a Google color; the others stay neutral, as before (arch, 23-dic). */
const ACTIVE_LOOKS: ReadonlySet<AgendaLook> = new Set<AgendaLook>(["scheduled", "waiting", "confirmed"]);

function isGoogleColorId(value: unknown): value is string {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(GOOGLE_EVENT_COLORS, value);
}

/** The agenda's colors from the business's stored settings, with the confirmed color resolved as the sync does. */
export function agendaColorsFrom(colors: CalendarColors, brandHex: string | null | undefined): AgendaColors {
  return {
    google: true,
    scheduledColorId: colors.eventColorId,
    confirmedColorId: confirmedColorFor(brandHex, colors),
    cancelledColorId: colors.cancel.mode === "keep" ? colors.cancel.colorId : null,
  };
}

/** The agenda's colors from the Google connection's metadata; no connection: the brand's tones. */
export function agendaColorsOf(connected: boolean, metadata: unknown, brandHex: string | null | undefined): AgendaColors {
  return connected ? agendaColorsFrom(calendarColorsOf(metadata), brandHex) : BRAND_ONLY;
}

/** The answer's field as the screen reads it: only Google's ids are trusted; anything else is the brand. */
export function parseAgendaColors(value: unknown): AgendaColors {
  if (!value || typeof value !== "object") return BRAND_ONLY;
  const raw = value as Record<string, unknown>;
  if (raw.google !== true) return BRAND_ONLY;
  const idOf = (key: string) => (isGoogleColorId(raw[key]) ? (raw[key] as string) : null);
  return {
    google: true,
    scheduledColorId: idOf("scheduledColorId"),
    confirmedColorId: idOf("confirmedColorId"),
    cancelledColorId: idOf("cancelledColorId"),
  };
}

function stateColorIdOf(look: AgendaLook, colors: AgendaColors): string | null {
  if (look === "scheduled" || look === "waiting") return colors.scheduledColorId;
  if (look === "confirmed") return colors.confirmedColorId;
  if (look === "cancelled") return colors.cancelledColorId;
  return null;
}

function googleFillOf(colorId: string | null): StateFill {
  if (!isGoogleColorId(colorId)) return BRAND_FILL;
  const text = textOnGoogleColor(colorId);
  return text ? { kind: "google", colorId, hex: GOOGLE_EVENT_COLORS[colorId], text } : BRAND_FILL;
}

/**
 * The fill of one visit: Google's color of its state (or its own color while active), or the brand's tone. The icon
 * and the word of the state are never replaced by it.
 */
export function stateFillOf(look: AgendaLook, colors: AgendaColors, ownColorId: string | null | undefined): StateFill {
  if (!colors.google) return BRAND_FILL;
  if (ACTIVE_LOOKS.has(look) && isGoogleColorId(ownColorId)) return googleFillOf(ownColorId);
  return googleFillOf(stateColorIdOf(look, colors));
}
