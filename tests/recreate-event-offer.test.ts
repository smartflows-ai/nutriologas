// tests/recreate-event-offer.test.ts
// Ticket #245, D6 and D8: when the agenda offers "Crear el evento de nuevo". Pure and client-safe; the server decides
// again (tests/calendar-native-recreate.test.ts). Run with: npx tsx --test tests/recreate-event-offer.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { recreateEventOffered } from "../src/lib/recreate-event-offer";

const NOW = new Date("2026-12-20T18:00:00.000Z");
const FUTURE = "2026-12-21T22:00:00.000Z";
const imported = { source: "native", bookingChannel: "IMPORT", status: "CONFIRMED", appointmentDate: FUTURE, externalEventId: null };
const nativeAbsent = { source: "native", bookingChannel: "WHATSAPP", status: "PENDING", appointmentDate: FUTURE, externalEventId: "ev1", calendarMismatch: { kind: "absent" } as const };

test("a visit made in the app whose event is gone is offered the button", () => {
  assert.equal(recreateEventOffered(nativeAbsent, true, true, NOW), true);
});

test("D8: an imported visit alive and without a link is offered it, booked or confirmed", () => {
  assert.equal(recreateEventOffered(imported, true, true, NOW), true);
  assert.equal(recreateEventOffered({ ...imported, status: "PENDING" }, true, true, NOW), true);
});

test("D8: an imported visit WITH a link is not offered (its case is 'No coincide')", () => {
  assert.equal(recreateEventOffered({ ...imported, externalEventId: "ev1" }, true, true, NOW), false);
});

test("not offered to someone who cannot move visits", () => {
  assert.equal(recreateEventOffered(imported, false, true, NOW), false);
  assert.equal(recreateEventOffered(nativeAbsent, false, true, NOW), false);
});

test("not offered for a cancelled, attended, no-show, past or deleted visit", () => {
  for (const status of ["CANCELLED", "COMPLETED", "NO_SHOW"]) assert.equal(recreateEventOffered({ ...imported, status }, true, true, NOW), false);
  assert.equal(recreateEventOffered({ ...imported, appointmentDate: "2026-12-20T17:00:00.000Z" }, true, true, NOW), false);
  assert.equal(recreateEventOffered({ ...imported, deletedAt: "2026-12-20T10:00:00.000Z" }, true, true, NOW), false);
});

test("not offered for a calendar event row, or a visit made in the app that is only moved or has no link", () => {
  assert.equal(recreateEventOffered({ ...imported, source: "google" }, true, true, NOW), false);
  assert.equal(recreateEventOffered({ ...nativeAbsent, calendarMismatch: { kind: "time", eventStart: FUTURE, eventEnd: FUTURE } }, true, true, NOW), false);
  assert.equal(recreateEventOffered({ ...nativeAbsent, calendarMismatch: undefined, externalEventId: null }, true, true, NOW), false);
});

test("not offered unless the connected calendar is Google (Outlook, none, or not yet known)", () => {
  assert.equal(recreateEventOffered(imported, true, false, NOW), false);
  assert.equal(recreateEventOffered(nativeAbsent, true, false, NOW), false);
});
