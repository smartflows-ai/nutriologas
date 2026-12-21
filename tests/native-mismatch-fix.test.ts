// tests/native-mismatch-fix.test.ts
// Ticket #245, D3: the two fixes ("Usar la hora de tu calendario", "Regresar tu calendario a la hora de la cita") on a
// visit made in the app whose Google event no longer is the visit. They reuse the rules of the imported fixes (#225):
// a visit made in the app is shown to them as "the event" (its real time) and "the visit" (its stored time).
// Pure and client-safe. Run with: npx tsx --test tests/native-mismatch-fix.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { nativeFixEventOf, nativeFixesOf } from "../src/lib/native-mismatch-fix";

const MIN = 60_000;
const ZONE = "America/Monterrey";
const NOW = new Date("2026-12-20T18:00:00.000Z");
const VISIT_AT = "2026-12-21T22:00:00.000Z";
const EVENT_AT = "2026-12-25T21:00:00.000Z";
const endAt = (startIso: string, minutes: number) => new Date(new Date(startIso).getTime() + minutes * MIN).toISOString();

const moved = { kind: "time", eventStart: EVENT_AT, eventEnd: endAt(EVENT_AT, 60) } as const;
const visit = { id: "v1", appointmentDate: VISIT_AT, durationMinutes: 60, status: "CONFIRMED", calendarMismatch: moved };
const BOTH = { useCalendarTime: true, restoreCalendar: true, useCalendarBlock: null };
const NONE = { useCalendarTime: false, restoreCalendar: false, useCalendarBlock: null };

test("a moved event of a visit to come offers both fixes to someone who can move visits", () => {
  assert.deepEqual(nativeFixesOf(visit, true, NOW, ZONE), BOTH);
});

test("someone who cannot move visits gets no fix", () => {
  assert.deepEqual(nativeFixesOf(visit, false, NOW, ZONE), NONE);
});

test("the event shown to the rules carries the event's real time and the visit's stored time apart", () => {
  const event = nativeFixEventOf(visit);
  assert.equal(event?.appointmentDate, EVENT_AT);
  assert.equal(event?.importEventEnd, moved.eventEnd);
  assert.equal(event?.importVisit?.appointmentDate, VISIT_AT);
});

test("an all-day event gets neither fix, and the reason is given", () => {
  const allDay = { ...visit, calendarMismatch: { kind: "all_day" } as const };
  assert.deepEqual(nativeFixesOf(allDay, true, NOW, ZONE), { ...NONE, useCalendarBlock: "all_day" });
});

test("an event that is gone has no fix of these two: its button is 'Crear el evento de nuevo'", () => {
  const absent = { ...visit, calendarMismatch: { kind: "absent" } as const };
  assert.equal(nativeFixEventOf(absent), null);
  assert.deepEqual(nativeFixesOf(absent, true, NOW, ZONE), NONE);
});

test("no warning on the visit: no fix", () => {
  const { calendarMismatch: _gone, ...plain } = visit;
  assert.equal(nativeFixEventOf(plain), null);
  assert.deepEqual(nativeFixesOf(plain, true, NOW, ZONE), NONE);
});

test("a visit that started, or is cancelled, attended or a no-show, gets no fix", () => {
  assert.deepEqual(nativeFixesOf({ ...visit, appointmentDate: "2026-12-20T17:00:00.000Z" }, true, NOW, ZONE), NONE);
  for (const status of ["CANCELLED", "COMPLETED", "NO_SHOW"]) assert.deepEqual(nativeFixesOf({ ...visit, status }, true, NOW, ZONE), NONE);
});

test("an event moved to a time already past: only the calendar can go back", () => {
  const past = { ...visit, calendarMismatch: { kind: "time", eventStart: "2026-12-20T17:30:00.000Z", eventEnd: "2026-12-20T18:30:00.000Z" } as const };
  assert.deepEqual(nativeFixesOf(past, true, NOW, ZONE), { useCalendarTime: false, restoreCalendar: true, useCalendarBlock: "event_past" });
});

test("a shorter event keeps both fixes; one that ends on another day only lets the calendar go back", () => {
  const shorter = { ...visit, calendarMismatch: { kind: "time", eventStart: VISIT_AT, eventEnd: endAt(VISIT_AT, 30) } as const };
  assert.deepEqual(nativeFixesOf(shorter, true, NOW, ZONE), BOTH);
  const overnight = { ...visit, calendarMismatch: { kind: "time", eventStart: VISIT_AT, eventEnd: endAt(VISIT_AT, 600) } as const };
  assert.deepEqual(nativeFixesOf(overnight, true, NOW, ZONE), { useCalendarTime: false, restoreCalendar: true, useCalendarBlock: "crosses_day" });
});
