// tests/age-account.test.ts
// Ticket #247: the one account of a person's age. Pure: the "today" comes in as a parameter, in the business's zone.
import test from "node:test";
import assert from "node:assert/strict";
import {
  NO_AGE,
  ageDisplayOf,
  carriedAge,
  readAgeOrYear,
  safeAgeOf,
  storedAgeFrom,
  type StoredAge,
} from "../src/lib/age-account";

const ZONE = "America/Bogota"; // UTC-5, no daylight saving: easy to reason about
const at = (iso: string) => new Date(iso);
const withYear = (customerBirthYear: number): StoredAge => ({ ...NO_AGE, customerBirthYear });
const withAge = (customerAge: number, stated: string | null): StoredAge => ({
  ...NO_AGE,
  customerAge,
  customerAgeStatedOn: stated ? at(stated) : null,
});

test("a birth year gives the lowest age the person can have today", () => {
  assert.equal(safeAgeOf(withYear(2008), at("2026-12-21T15:00:00Z"), ZONE), 17);
  assert.equal(safeAgeOf(withYear(2008), at("2027-01-01T15:00:00Z"), ZONE), 18);
});

test("a birth year in the current year gives 0, never a negative age", () => {
  assert.equal(safeAgeOf(withYear(2026), at("2026-03-01T15:00:00Z"), ZONE), 0);
});

test("the year changes on the business's clock, not on UTC", () => {
  // 2027-01-01 03:00 UTC is still 2026-12-31 22:00 in Bogota: someone born in 2008 is still counted as 17.
  assert.equal(safeAgeOf(withYear(2008), at("2027-01-01T03:00:00Z"), ZONE), 17);
  assert.equal(safeAgeOf(withYear(2008), at("2027-01-01T06:00:00Z"), ZONE), 18);
});

test("a stated age advances by the complete years since it was said", () => {
  const luis = withAge(17, "2026-06-01T15:00:00Z");
  assert.equal(safeAgeOf(luis, at("2026-06-01T20:00:00Z"), ZONE), 17);
  assert.equal(safeAgeOf(luis, at("2027-05-31T15:00:00Z"), ZONE), 17);
  assert.equal(safeAgeOf(luis, at("2027-06-01T15:00:00Z"), ZONE), 18);
  assert.equal(safeAgeOf(luis, at("2028-06-01T15:00:00Z"), ZONE), 19);
});

test("a stated age said in the future of today (clock skew) never lowers the age", () => {
  assert.equal(safeAgeOf(withAge(30, "2026-12-25T15:00:00Z"), at("2026-12-21T15:00:00Z"), ZONE), 30);
});

test("an age with no date stays as it is (visits from before the change)", () => {
  assert.equal(safeAgeOf(withAge(17, null), at("2030-01-01T15:00:00Z"), ZONE), 17);
});

test("no data at all is an unknown age", () => {
  assert.equal(safeAgeOf(NO_AGE, at("2026-12-21T15:00:00Z"), ZONE), null);
});

test("a birth year wins over an age if both are stored", () => {
  const both: StoredAge = { customerAge: 40, customerBirthYear: 2008, customerAgeStatedOn: at("2020-01-01T15:00:00Z") };
  assert.equal(safeAgeOf(both, at("2026-12-21T15:00:00Z"), ZONE), 17);
});

test("readAgeOrYear tells an age from a year by its digits", () => {
  const now = at("2026-12-21T15:00:00Z");
  assert.deepEqual(readAgeOrYear("34", now, ZONE), { kind: "age", age: 34 });
  assert.deepEqual(readAgeOrYear(34, now, ZONE), { kind: "age", age: 34 });
  assert.deepEqual(readAgeOrYear(" 0 ", now, ZONE), { kind: "age", age: 0 });
  assert.deepEqual(readAgeOrYear(" 1990 ", now, ZONE), { kind: "birthYear", year: 1990 });
  assert.deepEqual(readAgeOrYear(1990, now, ZONE), { kind: "birthYear", year: 1990 });
  assert.deepEqual(readAgeOrYear("2026", now, ZONE), { kind: "birthYear", year: 2026 });
  assert.deepEqual(readAgeOrYear("1900", now, ZONE), { kind: "birthYear", year: 1900 });
});

test("readAgeOrYear treats empty as not given and refuses anything out of range", () => {
  const now = at("2026-12-21T15:00:00Z");
  for (const empty of [undefined, null, "", "   "]) assert.deepEqual(readAgeOrYear(empty, now, ZONE), { kind: "empty" });
  for (const bad of ["2027", "2090", "1850", "1899", "121", "-3", "12.5", "abc", "34 años", 34.5, 1e9, true, {}]) {
    assert.deepEqual(readAgeOrYear(bad, now, ZONE), { kind: "invalid" }, String(bad));
  }
});

test("the current year is read on the business's clock", () => {
  // 2027-01-01 03:00 UTC is still 2026 in Bogota: 2027 is a future year there.
  assert.deepEqual(readAgeOrYear("2027", at("2027-01-01T03:00:00Z"), ZONE), { kind: "invalid" });
  assert.deepEqual(readAgeOrYear("2027", at("2027-01-01T06:00:00Z"), ZONE), { kind: "birthYear", year: 2027 });
});

test("storedAgeFrom keeps a year as a year, with no age and no date", () => {
  const now = at("2026-12-21T15:00:00Z");
  assert.deepEqual(storedAgeFrom({ age: "1990" }, now, ZONE), { kind: "set", stored: withYear(1990) });
});

test("storedAgeFrom stamps a stated age with the moment it was said", () => {
  const now = at("2026-12-21T15:00:00Z");
  assert.deepEqual(storedAgeFrom({ age: "34" }, now, ZONE), {
    kind: "set",
    stored: { customerAge: 34, customerBirthYear: null, customerAgeStatedOn: now },
  });
});

// arch note 4: the model may put an age in the year field; by symmetry with a year in the age field it is read as an age.
test("1 to 3 digits in the birth year field are an age, and the year field still wins over the age field", () => {
  const now = new Date("2026-12-21T15:00:00Z");
  assert.deepEqual(storedAgeFrom({ birthYear: "34" }, now, ZONE), { kind: "set", stored: { ...NO_AGE, customerAge: 34, customerAgeStatedOn: now } });
  assert.deepEqual(storedAgeFrom({ birthYear: 34, age: "1990" }, now, ZONE).kind, "set");
  assert.deepEqual(storedAgeFrom({ birthYear: "200" }, now, ZONE), { kind: "invalid" });
});

test("the birth year field wins over the age field", () => {
  const now = at("2026-12-21T15:00:00Z");
  assert.deepEqual(storedAgeFrom({ age: "34", birthYear: 1990 }, now, ZONE), { kind: "set", stored: withYear(1990) });
  assert.deepEqual(storedAgeFrom({ age: "1985", birthYear: "1990" }, now, ZONE), { kind: "set", stored: withYear(1990) });
});

test("a year that arrives in the age field is a year (safety net for the bot)", () => {
  const now = at("2026-12-21T15:00:00Z");
  assert.deepEqual(storedAgeFrom({ age: 2008 }, now, ZONE), { kind: "set", stored: withYear(2008) });
});

test("storedAgeFrom answers none when nothing was given and invalid when something unusable was", () => {
  const now = at("2026-12-21T15:00:00Z");
  assert.deepEqual(storedAgeFrom({}, now, ZONE), { kind: "none" });
  assert.deepEqual(storedAgeFrom({ age: "", birthYear: null }, now, ZONE), { kind: "none" });
  assert.deepEqual(storedAgeFrom({ age: "2090" }, now, ZONE), { kind: "invalid" });
  assert.deepEqual(storedAgeFrom({ birthYear: "1850" }, now, ZONE), { kind: "invalid" });
  // a bad year field is refused even when the age field is fine: the person said something we cannot read
  assert.deepEqual(storedAgeFrom({ age: "34", birthYear: "1850" }, now, ZONE), { kind: "invalid" });
});

test("carriedAge keeps a year and a dated age as they are", () => {
  const created = at("2026-12-10T15:00:00Z");
  assert.deepEqual(carriedAge({ ...withYear(2008), createdAt: created }), withYear(2008));
  const dated = withAge(17, "2026-06-01T15:00:00Z");
  assert.deepEqual(carriedAge({ ...dated, createdAt: created }), dated);
});

test("carriedAge dates an old age with the day its visit was created (Sofia, #247 rule 1)", () => {
  const created = at("2026-12-10T15:00:00Z");
  const carried = carriedAge({ ...withAge(17, null), createdAt: created });
  assert.deepEqual(carried, withAge(17, "2026-12-10T15:00:00Z"));
  assert.equal(safeAgeOf(carried, at("2027-12-09T15:00:00Z"), ZONE), 17);
  assert.equal(safeAgeOf(carried, at("2027-12-10T15:00:00Z"), ZONE), 18);
});

test("carriedAge of a visit with no data is no data", () => {
  assert.deepEqual(carriedAge({ ...NO_AGE, createdAt: at("2026-12-10T15:00:00Z") }), NO_AGE);
});

test("ageDisplayOf shows the data as it was given", () => {
  const now = at("2026-12-21T15:00:00Z");
  assert.deepEqual(ageDisplayOf(withYear(2008), now, ZONE), { kind: "birthYear", year: 2008, low: 17, high: 18 });
  assert.deepEqual(ageDisplayOf(withYear(2026), now, ZONE), { kind: "birthYear", year: 2026, low: 0, high: 0 });
  assert.deepEqual(ageDisplayOf(withAge(17, "2026-06-01T15:00:00Z"), now, ZONE), {
    kind: "stated",
    age: 17,
    statedOn: "2026-06-01",
  });
  assert.deepEqual(ageDisplayOf(withAge(17, null), now, ZONE), { kind: "plain", age: 17 });
  assert.equal(ageDisplayOf(NO_AGE, now, ZONE), null);
});

// ── A visit with no data never erases what the patient already said (arch, #247) ─────────────────────────────

import { firstWithAge, hasAgeData } from "../src/lib/age-account";

test("hasAgeData: an age or a birth year counts, nothing does not", () => {
  assert.equal(hasAgeData({ customerAge: 30, customerBirthYear: null }), true);
  assert.equal(hasAgeData({ customerAge: null, customerBirthYear: 1990 }), true);
  assert.equal(hasAgeData({ customerAge: null, customerBirthYear: null }), false);
});

test("firstWithAge takes the newest visit that has data, so a later visit with none keeps the record", () => {
  const rows = [
    { id: "new", customerAge: null, customerBirthYear: null },
    { id: "mid", customerAge: null, customerBirthYear: 1990 },
    { id: "old", customerAge: 30, customerBirthYear: null },
  ];
  assert.equal(firstWithAge(rows)?.id, "mid");
  assert.equal(firstWithAge([rows[0]]), null);
  assert.equal(firstWithAge([]), null);
});

// ── What a form field holds while it is typed (#247) ─────────────────────────────────────────────────────────

import { ageFieldOf, typedSafeAge } from "../src/lib/age-account";

test("typedSafeAge: the lowest age a typed value can mean today, null when empty or unreadable", () => {
  const now = new Date("2026-12-21T15:00:00Z");
  assert.equal(typedSafeAge("34", now, ZONE), 34);
  assert.equal(typedSafeAge("2008", now, ZONE), 17);
  assert.equal(typedSafeAge("2026", now, ZONE), 0);
  assert.equal(typedSafeAge("", now, ZONE), null);
  assert.equal(typedSafeAge("abc", now, ZONE), null);
  assert.equal(typedSafeAge("121", now, ZONE), null);
});

test("ageFieldOf: what the form field shows for a stored age: the year as said, or the age as said", () => {
  assert.equal(ageFieldOf({ ...NO_AGE, customerBirthYear: 2008 }), "2008");
  assert.equal(ageFieldOf({ ...NO_AGE, customerAge: 17, customerAgeStatedOn: new Date("2025-01-01T12:00:00Z") }), "17");
  assert.equal(ageFieldOf(NO_AGE), "");
});

// #247, rule 5: a field the form filled from the record and reception did not touch is not "said today".
import { readAge, ageToSend } from "../src/lib/age-account";

test("an untouched filled age reads the record's safe age, not the field as if said today", () => {
  const now = new Date("2026-12-21T15:00:00Z");
  // The record says 17 two years ago: today's safe age is 19, but the field shows "17".
  assert.equal(readAge({ typed: "17", filled: "17", filledSafeAge: 19 }, now, "America/Bogota"), 19);
  // Reception types over it: what is typed counts as said today.
  assert.equal(readAge({ typed: "16", filled: "17", filledSafeAge: 19 }, now, "America/Bogota"), 16);
  // Nothing filled (no record): the typed value as always.
  assert.equal(readAge({ typed: "17", filled: "", filledSafeAge: null }, now, "America/Bogota"), 17);
});

test("an untouched filled age is not sent, so the server keeps the record's date", () => {
  assert.equal(ageToSend({ typed: "17", filled: "17" }), "");
  assert.equal(ageToSend({ typed: "18", filled: "17" }), "18");
  assert.equal(ageToSend({ typed: "", filled: "" }), "");
  // Reception empties a filled field on purpose: still nothing typed.
  assert.equal(ageToSend({ typed: "", filled: "17" }), "");
});
