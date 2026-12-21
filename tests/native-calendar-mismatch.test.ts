// tests/native-calendar-mismatch.test.ts
// Ticket #245: one rule says whether the Google event of a visit made in the app still is that visit (same start and
// same end). The busy-time lookup and the agenda warning both read it, so they can never contradict each other.
// Pure: no database, no calendar call. Run with: npx tsx --test tests/native-calendar-mismatch.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { eventMatchesVisit } from "../src/lib/native-calendar-mismatch";

const START = new Date("2026-12-21T22:00:00.000Z");
const visit = { appointmentDate: START, durationMinutes: 60 };
const timed = (start: string, end: string, extra: Record<string, unknown> = {}) => ({
  id: "ev-1",
  status: "confirmed",
  start: { dateTime: start, timeZone: "America/Monterrey" },
  end: { dateTime: end, timeZone: "America/Monterrey" },
  ...extra,
});

test("an event with the visit's exact start and end matches, whatever offset Google writes it with", () => {
  assert.equal(eventMatchesVisit(visit, timed("2026-12-21T16:00:00-06:00", "2026-12-21T17:00:00-06:00")), true);
  assert.equal(eventMatchesVisit(visit, timed("2026-12-21T22:00:00Z", "2026-12-21T23:00:00Z")), true);
});

test("a moved event does not match: another day, or another hour of the same day", () => {
  assert.equal(eventMatchesVisit(visit, timed("2026-12-25T15:00:00-06:00", "2026-12-25T16:00:00-06:00")), false);
  assert.equal(eventMatchesVisit(visit, timed("2026-12-21T15:00:00-06:00", "2026-12-21T16:00:00-06:00")), false);
});

test("the same start with another end (the length changed) does not match", () => {
  assert.equal(eventMatchesVisit(visit, timed("2026-12-21T16:00:00-06:00", "2026-12-21T16:30:00-06:00")), false);
  assert.equal(eventMatchesVisit(visit, timed("2026-12-21T16:00:00-06:00", "2026-12-21T18:00:00-06:00")), false);
});

test("an all-day event never matches: a date is not a time of the visit", () => {
  const allDay = { id: "ev-1", status: "confirmed", start: { date: "2026-12-21" }, end: { date: "2026-12-22" } };
  assert.equal(eventMatchesVisit(visit, allDay), false);
});

test("a cancelled event never matches", () => {
  assert.equal(eventMatchesVisit(visit, timed("2026-12-21T16:00:00-06:00", "2026-12-21T17:00:00-06:00", { status: "cancelled" })), false);
});

test("a missing or unreadable event never matches, and never throws", () => {
  assert.equal(eventMatchesVisit(visit, null), false);
  assert.equal(eventMatchesVisit(visit, undefined), false);
  assert.equal(eventMatchesVisit(visit, {}), false);
  assert.equal(eventMatchesVisit(visit, timed("not a date", "also not")), false);
});

test("any length of visit matches its own event: a 5-minute and a multi-day visit", () => {
  const short = { appointmentDate: START, durationMinutes: 5 };
  assert.equal(eventMatchesVisit(short, timed("2026-12-21T16:00:00-06:00", "2026-12-21T16:05:00-06:00")), true);
  const long = { appointmentDate: START, durationMinutes: 3 * 24 * 60 };
  assert.equal(eventMatchesVisit(long, timed("2026-12-21T16:00:00-06:00", "2026-12-24T16:00:00-06:00")), true);
});
