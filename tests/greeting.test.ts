// tests/greeting.test.ts
// The fixed reply to a plain greeting is the business's greeting text, already rendered (greetingText in
// src/lib/greeting.ts). Anything that is not a plain greeting gets no fixed reply.
// Run: npx tsx --test tests/greeting.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGreetingReply, isPureGreeting } from "../src/lib/greeting";

const GREETING = "Hola, soy el asistente de WhatsApp de *Dra. Luz Pérez*. ¿En qué te puedo ayudar?";

test("a plain greeting gets the business's greeting, as given", () => {
  for (const text of ["hola", "Buenas tardes!", "hi"]) {
    assert.equal(buildGreetingReply({ text, greeting: GREETING }), GREETING);
  }
});

test("not a plain greeting: no fixed reply", () => {
  assert.equal(buildGreetingReply({ text: "quiero una cita", greeting: GREETING }), null);
  assert.equal(buildGreetingReply({ text: "hola, ¿tienen lugar mañana?", greeting: GREETING }), null);
  assert.equal(isPureGreeting("hola buenas"), true);
});
