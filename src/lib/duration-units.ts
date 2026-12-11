// src/lib/duration-units.ts
// The duration of a service is typed in minutes, hours or days and always stored in minutes
// (Product.durationMinutes). Pure, no I/O.
//
// A service that people can book needs a duration, because the agenda blocks that much time. An information-only
// service (a tour or a stay quoted through another service) may carry one or not. A service with no duration that
// somehow gets booked falls back to DEFAULT_SERVICE_DURATION: the one place that number lives.

export const DURATION_UNITS = ["MINUTES", "HOURS", "DAYS"] as const;
export type DurationUnit = (typeof DURATION_UNITS)[number];

export const MINUTES_PER_UNIT: Record<DurationUnit, number> = { MINUTES: 1, HOURS: 60, DAYS: 1440 };

export const DEFAULT_SERVICE_DURATION = 30;
/** 30 days. Long enough for a stay or a tour, short enough that a typing slip is refused. */
export const MAX_DURATION_MINUTES = 30 * MINUTES_PER_UNIT.DAYS;

/** The typed amount and unit as whole minutes, or null when it is empty, not a positive number or above the maximum. */
export function minutesFrom(amountText: string, unit: DurationUnit): number | null {
  const text = amountText.trim().replace(",", ".");
  if (text === "") return null;
  const amount = Number(text);
  if (!Number.isFinite(amount)) return null;
  const minutes = Math.round(amount * MINUTES_PER_UNIT[unit]);
  return minutes >= 1 && minutes <= MAX_DURATION_MINUTES ? minutes : null;
}

/** How a stored duration opens in the form: the largest unit that shows it exactly. */
export function splitMinutes(minutes: number | null | undefined): { amount: string; unit: DurationUnit } {
  if (!minutes || minutes < 1) return { amount: "", unit: "MINUTES" };
  if (minutes % MINUTES_PER_UNIT.DAYS === 0) return { amount: String(minutes / MINUTES_PER_UNIT.DAYS), unit: "DAYS" };
  if (minutes % MINUTES_PER_UNIT.HOURS === 0) return { amount: String(minutes / MINUTES_PER_UNIT.HOURS), unit: "HOURS" };
  return { amount: String(minutes), unit: "MINUTES" };
}

export interface DurationUnitLabels {
  minute: string;
  hour: string;
  day: string;
}

/** A duration for a screen: "5 min", "1 h 30 min", "1 h", "3 d". Never a long count of minutes. */
export function formatDuration(minutes: number, labels: DurationUnitLabels): string {
  if (minutes % MINUTES_PER_UNIT.DAYS === 0) return `${minutes / MINUTES_PER_UNIT.DAYS} ${labels.day}`;
  if (minutes < MINUTES_PER_UNIT.HOURS) return `${minutes} ${labels.minute}`;
  const hours = Math.floor(minutes / MINUTES_PER_UNIT.HOURS);
  const rest = minutes % MINUTES_PER_UNIT.HOURS;
  return rest === 0 ? `${hours} ${labels.hour}` : `${hours} ${labels.hour} ${rest} ${labels.minute}`;
}

/** A session has to fit inside one day: the agenda never spans a night, so a duration of a day or more is information. */
export function fitsInOneDay(minutes: number | null | undefined): boolean {
  return typeof minutes === "number" && minutes > 0 && minutes < MINUTES_PER_UNIT.DAYS;
}

/**
 * The duration rule when a product is saved. `existing` is null on create. On an update it is checked only when the
 * request touches booking or duration, on the result after the change, so a partial update (a visibility switch)
 * never trips over an older service. `forcedRequiresBooking` is what the price rule decided (an item that points to
 * another service to learn its price is not booked itself).
 */
export function durationErrorOnSave(args: {
  existing: { requiresBooking: boolean; durationMinutes: number | null } | null;
  input: { requiresBooking?: boolean; durationMinutes?: number | null };
  forcedRequiresBooking?: boolean;
}): "durationRequired" | null {
  const { existing, input, forcedRequiresBooking } = args;
  if (existing && input.requiresBooking === undefined && input.durationMinutes === undefined) return null;
  const requiresBooking = forcedRequiresBooking ?? input.requiresBooking ?? existing?.requiresBooking ?? false;
  const durationMinutes = input.durationMinutes !== undefined ? input.durationMinutes : existing?.durationMinutes ?? null;
  return durationRuleError({ requiresBooking, durationMinutes });
}

/** A service people can book needs a duration. Information-only items need none. */
export function durationRuleError(item: {
  requiresBooking: boolean;
  durationMinutes: number | null | undefined;
}): "durationRequired" | null {
  return item.requiresBooking && !(item.durationMinutes && item.durationMinutes > 0) ? "durationRequired" : null;
}
