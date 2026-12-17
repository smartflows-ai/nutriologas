// src/lib/calendar-color.ts
// Google Calendar does not take a hex color for an event: only a colorId from its own palette. These are the tones
// its screens show for ids 1 to 11 (the API reference does not list them; `colors.get` returns the ids). Pure.

export const GOOGLE_EVENT_COLORS: Readonly<Record<string, string>> = {
  "1": "#7986cb", // lavender
  "2": "#33b679", // sage
  "3": "#8e24aa", // grape
  "4": "#e67c73", // flamingo
  "5": "#f6bf26", // banana
  "6": "#f4511e", // tangerine
  "7": "#039be5", // peacock
  "8": "#616161", // graphite
  "9": "#3f51b5", // blueberry
  "10": "#0b8043", // basil
  "11": "#d50000", // tomato
};

function rgbOf(hex: string): [number, number, number] | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const full = match[1].length === 3 ? match[1].replace(/./g, "$&$&") : match[1];
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

const GRAY_SPREAD = 24;

/** Weighted RGB distance: close enough to the eye for eleven tones. */
function distance(a: [number, number, number], b: [number, number, number]): number {
  return 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2;
}

/** The palette id closest to a business color, or null when the color cannot be read. */
export function googleColorIdFor(hex: string | null | undefined): string | null {
  const target = hex ? rgbOf(hex) : null;
  if (!target) return null;
  // A color with no hue (black, white, gray) is graphite, not the nearest saturated tone.
  if (Math.max(...target) - Math.min(...target) < GRAY_SPREAD) return "8";
  const ranked = Object.entries(GOOGLE_EVENT_COLORS)
    .map(([id, tone]) => ({ id, d: distance(target, rgbOf(tone)!) }))
    .sort((a, b) => a.d - b.d);
  return ranked[0].id;
}

/** What an event holds now: its color and the color we last wrote on it (null: we wrote none). */
export interface GoogleEventColor {
  readonly colorId: string | null;
  readonly mark: string | null;
}

/** The write that sets or removes our color, or null when nothing changes. A color set by hand is never removed. */
export function googleColorChange(current: GoogleEventColor, ours: string | null, confirmed: boolean): GoogleEventColor | null {
  if (confirmed) {
    if (!ours || (current.colorId === ours && current.mark === ours)) return null;
    return { colorId: ours, mark: ours };
  }
  return current.mark && current.colorId === current.mark ? { colorId: null, mark: null } : null;
}

/** Adds or removes our category and keeps the business's own. Null when nothing changes. */
export function categoriesChange(
  current: readonly string[],
  label: string,
  ourLabels: readonly string[],
  confirmed: boolean,
): string[] | null {
  const own = current.filter((name) => !ourLabels.includes(name));
  const next = confirmed ? (current.includes(label) ? [...current] : [...own, label]) : own;
  return next.length === current.length && next.every((name, i) => name === current[i]) ? null : next;
}
