// src/lib/age-account.ts
// Ticket #247: the one account of a person's age. Pure, no I/O: "today" comes in as a Date and the business's zone, so
// nothing reads the clock and the bot never does the arithmetic. Every door that decides on an age (the minors rule at
// booking, the panel notice, the card label, the reminder line) asks `safeAgeOf`, so they all read the same number.
//
// What is stored (columns of `appointments`): `customerAge` (an age somebody said), `customerAgeStatedOn` (the moment
// it was said; null for visits from before this change) and `customerBirthYear` (a year somebody said). A year and a
// dated age exclude each other: the last thing said wins.
import { clinicDateKeyOf } from "@/lib/clinic-time";

/** Oldest age and earliest birth year the app accepts. A four digit number can never be an age (the cap is 120). */
export const MAX_AGE = 120;
export const MIN_BIRTH_YEAR = 1900;

export interface StoredAge {
  readonly customerAge: number | null;
  readonly customerBirthYear: number | null;
  readonly customerAgeStatedOn: Date | null;
}

export const NO_AGE: StoredAge = { customerAge: null, customerBirthYear: null, customerAgeStatedOn: null };

export type AgeOrYear =
  | { kind: "age"; age: number }
  | { kind: "birthYear"; year: number }
  | { kind: "empty" }
  | { kind: "invalid" };

function currentYearOf(now: Date, zone: string): number {
  return Number(clinicDateKeyOf(now, zone).slice(0, 4));
}

/**
 * One text or number as "age or year of birth". Up to three digits is an age (0 to 120), four digits is a year (1900
 * to this year, on the business's clock). Empty is "not given"; anything else is unusable.
 */
export function readAgeOrYear(value: unknown, now: Date, zone: string): AgeOrYear {
  if (value === undefined || value === null) return { kind: "empty" };
  if (typeof value !== "string" && typeof value !== "number") return { kind: "invalid" };
  if (typeof value === "number" && !Number.isInteger(value)) return { kind: "invalid" };
  const text = String(value).trim();
  if (text === "") return { kind: "empty" };
  if (!/^\d+$/.test(text)) return { kind: "invalid" };
  const number = Number(text);
  if (text.length <= 3) return number <= MAX_AGE ? { kind: "age", age: number } : { kind: "invalid" };
  if (text.length === 4) {
    return number >= MIN_BIRTH_YEAR && number <= currentYearOf(now, zone) ? { kind: "birthYear", year: number } : { kind: "invalid" };
  }
  return { kind: "invalid" };
}

/** Complete years from one business date (YYYY-MM-DD) to another; never negative. */
function completeYears(from: string, to: string): number {
  if (to <= from) return 0;
  const years = Number(to.slice(0, 4)) - Number(from.slice(0, 4));
  return to.slice(5) < from.slice(5) ? years - 1 : years;
}

/**
 * The lowest age the person can have today (the business's today), or null with no data. A birth year gives the year
 * minus the birth year minus one (never below 0); a dated age advances by the complete years since it was said; an
 * age with no date stays as it was. A person is a minor when this is below 18.
 */
export function safeAgeOf(stored: StoredAge, now: Date, zone: string): number | null {
  const today = clinicDateKeyOf(now, zone);
  if (stored.customerBirthYear !== null) return Math.max(0, Number(today.slice(0, 4)) - stored.customerBirthYear - 1);
  if (stored.customerAge === null) return null;
  if (stored.customerAgeStatedOn === null) return stored.customerAge;
  return stored.customerAge + completeYears(clinicDateKeyOf(stored.customerAgeStatedOn, zone), today);
}

/** The stored age facts of a visit row, from a select that may lack the #247 columns. */
export function storedAgeOf(row: { customerAge: number | null; customerBirthYear?: number | null; customerAgeStatedOn?: Date | null }): StoredAge {
  return { customerAge: row.customerAge, customerBirthYear: row.customerBirthYear ?? null, customerAgeStatedOn: row.customerAgeStatedOn ?? null };
}

/** `safeAgeOf` for a stored visit row, which may come from a select that has no #247 columns (older shape). */
export function safeAgeOfRow(
  row: { customerAge: number | null; customerBirthYear?: number | null; customerAgeStatedOn?: Date | null },
  now: Date,
  zone: string,
): number | null {
  return safeAgeOf(
    { customerAge: row.customerAge, customerBirthYear: row.customerBirthYear ?? null, customerAgeStatedOn: row.customerAgeStatedOn ?? null },
    now,
    zone,
  );
}

export type StoredAgeResult = { kind: "set"; stored: StoredAge } | { kind: "none" } | { kind: "invalid" };

/**
 * What a door does with what the person said. The birth year field wins over the age field; a year that arrives in
 * the age field is still a year (a safety net for the bot); a stated age is stamped with this moment. Nothing given
 * is `none` (the visit is still booked); something given and unusable is `invalid` (the door answers a coded error).
 */
export function storedAgeFrom(input: { age?: unknown; birthYear?: unknown }, now: Date, zone: string): StoredAgeResult {
  const yearField = readAgeOrYear(input.birthYear, now, zone);
  if (yearField.kind === "birthYear") return { kind: "set", stored: { ...NO_AGE, customerBirthYear: yearField.year } };
  // An age in the year field (the agent put it in the wrong field) is read as an age, like a year in the age field.
  if (yearField.kind === "age") return { kind: "set", stored: { ...NO_AGE, customerAge: yearField.age, customerAgeStatedOn: now } };
  if (yearField.kind !== "empty") return { kind: "invalid" };
  const said = readAgeOrYear(input.age, now, zone);
  if (said.kind === "birthYear") return { kind: "set", stored: { ...NO_AGE, customerBirthYear: said.year } };
  if (said.kind === "age") return { kind: "set", stored: { ...NO_AGE, customerAge: said.age, customerAgeStatedOn: now } };
  return said.kind === "empty" ? { kind: "none" } : { kind: "invalid" };
}

/**
 * The age a new visit copies from the patient's latest one. A year and a dated age go as they are; an age with no
 * date (a visit from before this change) is dated with the day that visit was created, so it advances from there and
 * can only be late, never early.
 */
export function carriedAge(previous: StoredAge & { readonly createdAt: Date }): StoredAge {
  if (previous.customerBirthYear !== null) return { ...NO_AGE, customerBirthYear: previous.customerBirthYear };
  if (previous.customerAge === null) return NO_AGE;
  return {
    ...NO_AGE,
    customerAge: previous.customerAge,
    customerAgeStatedOn: previous.customerAgeStatedOn ?? previous.createdAt,
  };
}

/** The lowest age a value typed in a form field can mean today; null when it is empty or cannot be read. */
export function typedSafeAge(typed: unknown, now: Date, zone: string): number | null {
  const said = storedAgeFrom({ age: typed }, now, zone);
  return said.kind === "set" ? safeAgeOf(said.stored, now, zone) : null;
}

/**
 * The age a form reads while a person types (#247). A field the form filled from the record and nobody touched is the
 * record's age, counted today (`filledSafeAge`), never the field as if it were said today: a "17" said two years ago
 * must not make an adult a minor again. Anything typed over it counts as said today.
 */
export function readAge(
  field: { typed: string; filled: string; filledSafeAge: number | null },
  now: Date,
  zone: string,
): number | null {
  if (field.filled !== "" && field.typed === field.filled) return field.filledSafeAge;
  return typedSafeAge(field.typed, now, zone);
}

/** What the form sends as the age: an untouched filled field is not sent, so the server keeps the record as it is. */
export function ageToSend(field: { typed: string; filled: string }): string {
  return field.filled !== "" && field.typed === field.filled ? "" : field.typed;
}

/** What a form field shows for stored age facts: the year as it was said, or the age as it was said; "" with none. */
export function ageFieldOf(stored: StoredAge): string {
  if (stored.customerBirthYear !== null) return String(stored.customerBirthYear);
  return stored.customerAge !== null ? String(stored.customerAge) : "";
}

/** Whether a visit carries something the patient said about their age. */
export function hasAgeData(row: { customerAge: number | null; customerBirthYear?: number | null }): boolean {
  return row.customerAge !== null || (row.customerBirthYear ?? null) !== null;
}

/**
 * The newest visit that has age data, from visits listed newest first. A later visit with no data (the age is
 * optional everywhere) never erases what the patient already said.
 */
export function firstWithAge<T extends { customerAge: number | null; customerBirthYear?: number | null }>(rows: readonly T[]): T | null {
  return rows.find(hasAgeData) ?? null;
}

export type AgeDisplay =
  | { kind: "birthYear"; year: number; low: number; high: number }
  | { kind: "stated"; age: number; statedOn: string }
  | { kind: "plain"; age: number };

/** The data as it was given, for the card: a year with the two ages it can mean, or the age with the day it was said. */
export function ageDisplayOf(stored: StoredAge, now: Date, zone: string): AgeDisplay | null {
  if (stored.customerBirthYear !== null) {
    const low = safeAgeOf(stored, now, zone) ?? 0;
    const high = Math.max(0, Number(clinicDateKeyOf(now, zone).slice(0, 4)) - stored.customerBirthYear);
    return { kind: "birthYear", year: stored.customerBirthYear, low, high };
  }
  if (stored.customerAge === null) return null;
  if (stored.customerAgeStatedOn === null) return { kind: "plain", age: stored.customerAge };
  return { kind: "stated", age: stored.customerAge, statedOn: clinicDateKeyOf(stored.customerAgeStatedOn, zone) };
}
