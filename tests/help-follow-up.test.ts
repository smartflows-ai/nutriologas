// A patient who asks again whether they were attended (after the chat was marked handled). Only that message may
// reopen a help request on a handled chat; a message about something else must not.
import test from "node:test";
import assert from "node:assert/strict";
import { isAttentionFollowUp } from "../src/lib/help-follow-up";

test("a patient who asks whether they were answered reopens the request", () => {
  for (const text of [
    "¿Ya me contestaron?",
    "Oiga, el doctor no me respondió",
    "Sigo esperando",
    "nadie me atiende",
    "¿Hay alguien?",
    "¿Alguien me puede atender?",
    "¿Ya me atendieron?",
    "Todavía nadie me contesta",
    "sigo sin respuesta desde ayer",
    "no me respondieron el mensaje",
  ]) {
    assert.equal(isAttentionFollowUp(text), true, text);
  }
});

test("a message about something else does not reopen the request", () => {
  for (const text of [
    "¿A qué hora abren el sábado?",
    "Quiero reagendar mi cita",
    "Gracias, hasta luego",
    "Hola",
    "¿Me cobran la consulta?",
    "no me llega el recordatorio",
    "¿Me atienden el sábado?",
  ]) {
    assert.equal(isAttentionFollowUp(text), false, text);
  }
});

// A thank-you or a report that they were already attended is not a question about it: it must not reopen the request.
test("a thank-you or a report of being attended does not reopen the request", () => {
  for (const text of [
    "Gracias, ya me ayudaron",
    "gracias, ya me atendieron, hasta luego",
    "Ya me llamaron, muchas gracias",
    "Ya me contestaron, gracias",
    "ya me atendieron el lunes en la clinica",
  ]) {
    assert.equal(isAttentionFollowUp(text), false, text);
  }
});

// "llama la atención" is an idiom, not a complaint that nobody called.
test("an idiom with the same verb as a complaint does not reopen the request", () => {
  assert.equal(isAttentionFollowUp("no me llama la atención el precio"), false);
});

test("a very long message is checked quickly and its start still counts", () => {
  const long = "¿Ya me contestaron? " + "x".repeat(20000);
  const started = Date.now();
  assert.equal(isAttentionFollowUp(long), true);
  assert.ok(Date.now() - started < 200);
});

test("an empty or missing text reopens nothing", () => {
  assert.equal(isAttentionFollowUp(""), false);
  assert.equal(isAttentionFollowUp(null), false);
  assert.equal(isAttentionFollowUp(undefined), false);
});
