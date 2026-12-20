// src/lib/visit-length.ts
// Ticket #225: the lengths a visit may be given from the agenda (stretching it on the calendar). Pure and client-safe:
// the calendar checks before asking, the server checks again (appointment-admin-rules).
export const MIN_VISIT_MINUTES = 15;
export const MAX_VISIT_MINUTES = 720;
const DURATION_STEP = 5;

/** Whole minutes, in steps of 5, from 15 minutes to 12 hours. */
export function isValidVisitMinutes(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_VISIT_MINUTES &&
    value <= MAX_VISIT_MINUTES &&
    value % DURATION_STEP === 0
  );
}
