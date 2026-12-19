// tests/thanks-message.test.ts
// The thanks message sent when a visit is marked "Atendida": when it goes out and when it does not. Run:
//   npx tsx --test tests/thanks-message.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { thanksDecision, THANKS_WINDOW_MS, type ThanksInput } from "../src/lib/thanks-message";
import { es } from "../src/i18n/es";
import { en } from "../src/i18n/en";
import { renderTemplate, usableTemplate } from "../src/lib/reminder-messages";

const HOUR = 60 * 60 * 1000;
const NOW = new Date("2026-12-17T18:00:00.000Z");

function input(over: Partial<ThanksInput> = {}): ThanksInput {
  return {
    enabled: true, from: "CONFIRMED", to: "COMPLETED", phone: "525550001234",
    appointmentDate: new Date(NOW.getTime() - HOUR), durationMinutes: 30, now: NOW, hasFutureVisit: false, ...over,
  };
}

test("goes out when an active visit is marked attended soon after it ended", () => {
  assert.deepEqual(thanksDecision(input()), { send: true });
  assert.deepEqual(thanksDecision(input({ from: "PENDING" })), { send: true });
});

test("never goes out when the business did not turn it on", () => {
  assert.deepEqual(thanksDecision(input({ enabled: false })), { send: false, reason: "disabled" });
});

test("only the move to attended counts: no-show, cancelled and the other statuses send nothing", () => {
  for (const to of ["NO_SHOW", "CANCELLED", "CONFIRMED", "PENDING"]) {
    assert.deepEqual(thanksDecision(input({ to })), { send: false, reason: "not_attended" }, to);
  }
});

test("a visit that was already attended, cancelled or a no-show does not send it again when reopened and re-marked", () => {
  for (const from of ["COMPLETED", "CANCELLED", "NO_SHOW"]) {
    assert.deepEqual(thanksDecision(input({ from })), { send: false, reason: "not_from_active" }, from);
  }
});

test("a visit with no phone sends nothing", () => {
  assert.deepEqual(thanksDecision(input({ phone: null })), { send: false, reason: "no_phone" });
  assert.deepEqual(thanksDecision(input({ phone: "  " })), { send: false, reason: "no_phone" });
});

test("only within 24 hours of the end of the visit: an old visit marked in bulk gets no thanks", () => {
  const ended = new Date(NOW.getTime() - 30 * 60 * 1000);
  const start = new Date(ended.getTime() - 30 * 60 * 1000);
  assert.deepEqual(thanksDecision(input({ appointmentDate: start })), { send: true });
  const edge = new Date(NOW.getTime() - THANKS_WINDOW_MS - 30 * 60 * 1000);
  assert.deepEqual(thanksDecision(input({ appointmentDate: edge })), { send: true });
  const late = new Date(NOW.getTime() - THANKS_WINDOW_MS - 31 * 60 * 1000);
  assert.deepEqual(thanksDecision(input({ appointmentDate: late })), { send: false, reason: "too_late" });
  assert.deepEqual(thanksDecision(input({ appointmentDate: new Date(NOW.getTime() - 7 * 24 * HOUR) })), { send: false, reason: "too_late" });
});

test("marked attended before the visit ends (the hour has not passed) still sends: the person decided it is over", () => {
  assert.deepEqual(thanksDecision(input({ appointmentDate: new Date(NOW.getTime() - 10 * 60 * 1000) })), { send: true });
});

test("nothing goes out when the patient already has another visit to come", () => {
  assert.deepEqual(thanksDecision(input({ hasFutureVisit: true })), { send: false, reason: "has_future_visit" });
});

test("a visit with no duration counts as 30 minutes for the window", () => {
  assert.deepEqual(thanksDecision(input({ durationMinutes: null as unknown as number, appointmentDate: new Date(NOW.getTime() - THANKS_WINDOW_MS - 20 * 60 * 1000) })), { send: true });
});

test("the default text thanks and invites to book again, with the booking link, in both languages", () => {
  const values = { servicio: "x", fecha: "y", hora: "z", negocio: "Mi negocio", agendar: "https://mi.test/agendar" };
  const spanish = renderTemplate(es.customerMessages.completionTemplate, values);
  assert.match(spanish, /Gracias por venir a \*Mi negocio\*/);
  assert.match(spanish, /https:\/\/mi\.test\/agendar/);
  assert.doesNotMatch(spanish, /\[|\]/);
  const english = renderTemplate(en.customerMessages.completionTemplate, values);
  assert.match(english, /https:\/\/mi\.test\/agendar/);
  assert.doesNotMatch(english, /\[|\]/);
});

test("the default says nothing about 'next session': it works for every kind of business", () => {
  assert.doesNotMatch(es.customerMessages.completionTemplate, /sesi[oó]n|consulta|paciente/i);
  assert.doesNotMatch(en.customerMessages.completionTemplate, /session|consultation|patient/i);
});

test("an own thanks text is used when valid; one that cannot be sent falls back to the default", () => {
  const own = "Gracias, [Nombre]. Agenda otra en [Enlace para agendar].";
  assert.equal(usableTemplate(own, "completion", es.customerMessages.completionTemplate), own);
  assert.equal(usableTemplate("Hasta las [Hora límite]", "completion", es.customerMessages.completionTemplate), es.customerMessages.completionTemplate);
  assert.equal(usableTemplate("   ", "completion", es.customerMessages.completionTemplate), es.customerMessages.completionTemplate);
});

test("a visit that has not started yet gets no thanks", () => {
  const now = new Date("2026-12-17T15:00:00Z");
  const base = { enabled: true, from: "CONFIRMED", to: "COMPLETED", phone: "+525512345678", durationMinutes: 30, now, hasFutureVisit: false };
  assert.deepEqual(thanksDecision({ ...base, appointmentDate: new Date("2026-12-17T16:00:00Z") }), { send: false, reason: "not_started" });
  assert.deepEqual(thanksDecision({ ...base, appointmentDate: new Date("2026-12-17T15:00:00Z") }), { send: true });
  assert.deepEqual(thanksDecision({ ...base, appointmentDate: new Date("2026-12-17T14:30:00Z") }), { send: true });
});
