// Ticket #225 part 3: what a drag or a stretch on the agenda calendar sends, and what the question before saving
// may promise (arch's points 2 to 4). Pure; no database.
import test from "node:test";
import assert from "node:assert/strict";
import { alternativeBodyOf, dragChangeOf, dragLinesOf } from "../src/lib/agenda-drag";
import { dragNoticesOf } from "../src/lib/agenda-drag-notices";

const NOW = new Date("2026-12-20T18:00:00Z");
const AT = "2026-12-29T16:00:00.000Z";
const LATER = "2026-12-29T18:00:00.000Z";

const linked = { customerPhone: "+525550000001", customerEmail: "paciente@example.invalid", externalProvider: "GOOGLE", externalEventId: "evt", bookingChannel: "PANEL" };

test("a move sends only the new start; a stretch only the new length", () => {
  assert.deepEqual(dragChangeOf("move", { start: AT, minutes: 60 }, { start: LATER, minutes: 60 }, NOW), { ok: true, body: { appointmentDate: LATER } });
  assert.deepEqual(dragChangeOf("resize", { start: AT, minutes: 60 }, { start: AT, minutes: 90 }, NOW), { ok: true, body: { durationMinutes: 90 } });
});

test("nothing changed: nothing is asked", () => {
  assert.deepEqual(dragChangeOf("move", { start: AT, minutes: 60 }, { start: AT, minutes: 60 }, NOW), { ok: false, error: "no_change" });
  assert.deepEqual(dragChangeOf("resize", { start: AT, minutes: 60 }, { start: AT, minutes: 60 }, NOW), { ok: false, error: "no_change" });
});

test("a drop into the past and a stretch of a visit that already started follow Editar: refused", () => {
  assert.deepEqual(dragChangeOf("move", { start: AT, minutes: 60 }, { start: "2026-12-20T17:00:00.000Z", minutes: 60 }, NOW), { ok: false, error: "date_in_past" });
  assert.deepEqual(dragChangeOf("resize", { start: "2026-12-20T17:00:00.000Z", minutes: 60 }, { start: "2026-12-20T17:00:00.000Z", minutes: 90 }, NOW), { ok: false, error: "date_in_past" });
});

test("a stretch below the minimum is refused before asking", () => {
  assert.deepEqual(dragChangeOf("resize", { start: AT, minutes: 30 }, { start: AT, minutes: 10 }, NOW), { ok: false, error: "duration_invalid" });
});

test("WhatsApp is promised only when the server would try it: phone, switch on, not opted out", () => {
  assert.equal(dragNoticesOf(linked, "YES", true).whatsapp, true);
  assert.equal(dragNoticesOf(linked, "NONE", true).whatsapp, true);
  assert.equal(dragNoticesOf(linked, "OPTED_OUT", true).whatsapp, false);
  assert.equal(dragNoticesOf(linked, "YES", false).whatsapp, false);
  assert.equal(dragNoticesOf({ ...linked, customerPhone: null }, "YES", true).whatsapp, false);
});

test("the calendar's email: a visit of the app with an event and a real guest; never imported or placeholder", () => {
  assert.equal(dragNoticesOf(linked, "YES", true).calendarGuest, "paciente@example.invalid");
  assert.equal(dragNoticesOf({ ...linked, bookingChannel: "IMPORT" }, "YES", true).calendarGuest, null);
  assert.equal(dragNoticesOf({ ...linked, externalEventId: null }, "YES", true).calendarGuest, null);
  assert.equal(dragNoticesOf({ ...linked, customerEmail: null }, "YES", true).calendarGuest, null);
  assert.equal(dragNoticesOf({ ...linked, externalProvider: "MICROSOFT" }, "YES", true).calendarGuest, "paciente@example.invalid");
});

test("the question: WhatsApp on a new start only; the calendar's email on every change", () => {
  const notices = { whatsapp: true, calendarGuest: "paciente@example.invalid" };
  const plain = { choosingOtherTime: false, wasAsked: false };
  assert.deepEqual(dragLinesOf("move", notices, plain), { ...notices, backToScheduled: false });
  assert.deepEqual(dragLinesOf("resize", notices, plain), { whatsapp: false, calendarGuest: "paciente@example.invalid", backToScheduled: false });
  assert.deepEqual(dragLinesOf("move", undefined, plain), { whatsapp: false, calendarGuest: null, backToScheduled: false });
});

test("a stretch that offers other times says WhatsApp before (picking one moves the visit; arch)", () => {
  const notices = { whatsapp: true, calendarGuest: null };
  assert.equal(dragLinesOf("resize", notices, { choosingOtherTime: true, wasAsked: false }).whatsapp, true);
  assert.equal(dragLinesOf("resize", { whatsapp: false, calendarGuest: null }, { choosingOtherTime: true, wasAsked: false }).whatsapp, false);
});

test("a confirmed or waiting visit given a new start says it goes back to Agendada; a stretch alone does not", () => {
  const notices = { whatsapp: false, calendarGuest: null };
  assert.equal(dragLinesOf("move", notices, { choosingOtherTime: false, wasAsked: true }).backToScheduled, true);
  assert.equal(dragLinesOf("resize", notices, { choosingOtherTime: false, wasAsked: true }).backToScheduled, false);
  assert.equal(dragLinesOf("resize", notices, { choosingOtherTime: true, wasAsked: true }).backToScheduled, true);
  assert.equal(dragLinesOf("move", notices, { choosingOtherTime: false, wasAsked: false }).backToScheduled, false);
});

test("a free time picked after a refusal moves the visit and keeps a stretched length", () => {
  assert.deepEqual(alternativeBodyOf("move", LATER, { start: AT, minutes: 60 }), { appointmentDate: LATER });
  assert.deepEqual(alternativeBodyOf("resize", LATER, { start: AT, minutes: 90 }), { appointmentDate: LATER, durationMinutes: 90 });
});
