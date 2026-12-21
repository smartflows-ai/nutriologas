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

test("milliseconds never decide: Google keeps the second, so a visit saved with milliseconds still matches its event", () => {
  const withMs = { appointmentDate: new Date("2026-12-21T22:00:00.450Z"), durationMinutes: 60 };
  assert.equal(eventMatchesVisit(withMs, timed("2026-12-21T16:00:00-06:00", "2026-12-21T17:00:00-06:00")), true);
  const nextSecond = { appointmentDate: new Date("2026-12-21T22:00:01.000Z"), durationMinutes: 60 };
  assert.equal(eventMatchesVisit(nextSecond, timed("2026-12-21T16:00:00-06:00", "2026-12-21T17:00:00-06:00")), false);
});

// ── What the agenda warns about (#245, D2) ──────────────────────────────────────────────────────────────────────────
import { isWatchedVisit, nativeMismatchOf } from "../src/lib/native-calendar-mismatch";

test("nativeMismatchOf: the same time says nothing", () => {
  assert.equal(nativeMismatchOf(visit, timed("2026-12-21T16:00:00-06:00", "2026-12-21T17:00:00-06:00")), null);
});

test("nativeMismatchOf: another start or end is 'time', with the event's own instants", () => {
  const moved = nativeMismatchOf(visit, timed("2026-12-25T15:00:00-06:00", "2026-12-25T16:00:00-06:00"));
  assert.deepEqual(moved, { kind: "time", eventStart: "2026-12-25T21:00:00.000Z", eventEnd: "2026-12-25T22:00:00.000Z" });
  const shorter = nativeMismatchOf(visit, timed("2026-12-21T16:00:00-06:00", "2026-12-21T16:30:00-06:00"));
  assert.equal(shorter?.kind, "time");
});

test("nativeMismatchOf: an all-day event is 'all_day' and carries no hour", () => {
  const allDay = { id: "ev-1", status: "confirmed", start: { date: "2026-12-21" }, end: { date: "2026-12-22" } };
  assert.deepEqual(nativeMismatchOf(visit, allDay), { kind: "all_day" });
});

test("nativeMismatchOf: no event, or a cancelled one, is 'absent' (D2: deleted, cancelled or another calendar)", () => {
  assert.deepEqual(nativeMismatchOf(visit, null), { kind: "absent" });
  assert.deepEqual(nativeMismatchOf(visit, timed("2026-12-21T16:00:00-06:00", "2026-12-21T17:00:00-06:00", { status: "cancelled" })), { kind: "absent" });
});

test("nativeMismatchOf: an event whose times cannot be read says nothing rather than guess", () => {
  assert.equal(nativeMismatchOf(visit, timed("nope", "nope")), null);
  assert.equal(nativeMismatchOf(visit, { id: "ev-1", status: "confirmed" }), null);
});

const NOW = new Date("2026-12-20T18:00:00.000Z");
const watched = {
  appointmentDate: START,
  durationMinutes: 60,
  status: "CONFIRMED",
  deletedAt: null,
  bookingChannel: "WHATSAPP",
  externalProvider: "GOOGLE",
  externalEventId: "ev-1",
};

test("isWatchedVisit: an active visit to come, made in the app, linked to Google, is watched", () => {
  assert.equal(isWatchedVisit(watched, NOW), true);
  assert.equal(isWatchedVisit({ ...watched, status: "PENDING", bookingChannel: null }, NOW), true);
});

test("isWatchedVisit: cancelled, attended, no-show, deleted, started, imported, unlinked or Outlook are never watched", () => {
  for (const status of ["CANCELLED", "COMPLETED", "NO_SHOW"]) assert.equal(isWatchedVisit({ ...watched, status }, NOW), false);
  assert.equal(isWatchedVisit({ ...watched, deletedAt: new Date() }, NOW), false);
  assert.equal(isWatchedVisit({ ...watched, appointmentDate: new Date("2026-12-20T17:00:00.000Z") }, NOW), false);
  assert.equal(isWatchedVisit({ ...watched, bookingChannel: "IMPORT" }, NOW), false);
  assert.equal(isWatchedVisit({ ...watched, externalEventId: null }, NOW), false);
  assert.equal(isWatchedVisit({ ...watched, externalProvider: "MICROSOFT" }, NOW), false);
  assert.equal(isWatchedVisit({ ...watched, externalProvider: null }, NOW), false);
});

// ── What every screen shows: the card, the panel and the calendar's block read the same rule (#245) ───────────────────
import { nativeMismatchLabel, shownNativeMismatch } from "../src/lib/native-calendar-mismatch";

const WARNING = { kind: "time", eventStart: "2026-12-25T21:00:00.000Z", eventEnd: "2026-12-25T22:00:00.000Z" } as const;

test("shownNativeMismatch: a visit made in the app shows its warning; a calendar event, a deleted visit or no warning shows none", () => {
  assert.deepEqual(shownNativeMismatch({ source: "native", calendarMismatch: WARNING }), WARNING);
  assert.equal(shownNativeMismatch({ source: "google", calendarMismatch: WARNING }), null);
  assert.equal(shownNativeMismatch({ source: "native", deletedAt: "2026-12-20T10:00:00.000Z", calendarMismatch: WARNING }), null);
  assert.equal(shownNativeMismatch({ source: "native" }), null);
});

test("nativeMismatchLabel: 'absent' has its own label; a different time and an all-day event share the other", () => {
  const words = { label: "different", absentLabel: "gone" };
  assert.equal(nativeMismatchLabel({ kind: "absent" }, words), "gone");
  assert.equal(nativeMismatchLabel({ kind: "all_day" }, words), "different");
  assert.equal(nativeMismatchLabel(WARNING, words), "different");
});
