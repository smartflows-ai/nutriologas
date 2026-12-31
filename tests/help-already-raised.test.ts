// tests/help-already-raised.test.ts
// Ticket #141 (execution 22960): after the server handed a chat over (booking_limit), the model called request_human_help
// and changed the reason and told the owner a second time. A reason the SERVER raised and that is still open is final.
// Run with: npx tsx --test tests/help-already-raised.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { alreadyOpenBody, alreadyRaisedBody, raisedBody, requestAlreadyOpen, serverReasonOpen } from "../src/lib/help-already-raised";
import { HELP_REASONS, pausesBot, type HelpReason } from "../src/lib/help-reasons";
import type { HelpState } from "../src/lib/help-state";

const SERVER = new Set(["opted_out", "booking_limit", "unsupported_media"]);
const chat = (helpReason: string | null, helpPriority: number) => ({ helpReason, helpPriority });

test("a server reason that is still open blocks the model's request", () => {
  for (const reason of ["booking_limit", "opted_out", "unsupported_media"]) {
    assert.equal(serverReasonOpen([chat(reason, 2)], SERVER), true, reason);
  }
});

test("with no open reason the request goes on as today", () => {
  assert.equal(serverReasonOpen([], SERVER), false);
  assert.equal(serverReasonOpen([chat(null, 0)], SERVER), false);
});

test("a reason raised by the model (purchase_intent) does not block: it can still go up in priority", () => {
  assert.equal(serverReasonOpen([chat("purchase_intent", 3)], SERVER), false);
  assert.equal(serverReasonOpen([chat("person_requested", 3)], SERVER), false);
});

test("a server reason that was already handled (priority 0) does not block", () => {
  assert.equal(serverReasonOpen([chat("booking_limit", 0)], SERVER), false);
});

test("any chat row of the contact counts", () => {
  assert.equal(serverReasonOpen([chat(null, 0), chat("booking_limit", 2)], SERVER), true);
});

test("the answer for the agent says a person is already told and promises nothing else", () => {
  const body = alreadyRaisedBody();
  assert.equal(body.raised, false);
  assert.equal(body.reason, "already_raised");
  assert.match(body.message, /ya hay una persona avisada/i);
  assert.match(body.message, /no prometas/i);
  assert.doesNotMatch(body.message, /claude|anthropic|openai|gpt|openrouter|evolution|n8n|baileys|consultorio|paciente|cl[ií]nica|doctor/i);
});

test("handleHelpRequest answers already_raised before pausing or notifying, and the server path is not guarded", () => {
  const handler = readFileSync("src/lib/help-handler.ts", "utf8");
  assert.match(handler, /serverReasonOpen\(/);
  assert.match(handler, /already_raised/);
  assert.match(handler, /guardServerReasons: true/, "only handleHelpRequest turns the guard on");
  const guardAt = handler.indexOf("serverReasonOpen(");
  assert.ok(guardAt < handler.indexOf("updateMany("), "before the bot is paused");
  assert.ok(guardAt < handler.indexOf("raiseHelpOnChat(realHelpDeps"), "before anyone is told");
});

test("the booking limit message tells the agent the team was already told and not to call request_human_help", async () => {
  const { visitLimitBody } = await import("../src/lib/booking-limit");
  assert.match(visitLimitBody(true).message, /equipo ya fue avisado/i);
  assert.match(visitLimitBody(true).message, /no llames a request_human_help/i);
});

// ---- Ticket #143 (execution 23110): the guard raised person_requested, then the model asked again ----

const NOW = new Date("2026-11-23T20:27:30Z");
const open = (reason: HelpState["reason"], priority: number): HelpState => ({ reason, priority, requestedAt: new Date("2026-11-23T20:27:25Z") });
const NONE: HelpState = { reason: null, priority: 0, requestedAt: null };

test("the guard raised person_requested first, then the model asks for the same reason: already open", () => {
  assert.equal(requestAlreadyOpen(open("person_requested", 2), "person_requested", NOW), true);
});

test("the model asks first: nothing is open, the request goes on as today", () => {
  assert.equal(requestAlreadyOpen(NONE, "person_requested", NOW), false);
});

test("a reason of higher priority over an open one still goes up, so it is not 'already open'", () => {
  assert.equal(requestAlreadyOpen(open("purchase_intent", 1), "person_requested", NOW), false);
});

test("a reason of lower or equal priority over an open one changes nothing: already open", () => {
  assert.equal(requestAlreadyOpen(open("person_requested", 2), "purchase_intent", NOW), true);
});

test("a handled request (priority 0) is not open", () => {
  assert.equal(requestAlreadyOpen(open("person_requested", 0), "person_requested", NOW), false);
});

test("a reason that is turned off never counts as already open", () => {
  assert.equal(requestAlreadyOpen(open("person_requested", 2), "tool_loop", NOW), false);
});

test("the already-open answer is raised: true, so the prompt rule for raised: false does not apply", () => {
  const body = alreadyOpenBody(false, "person_requested");
  assert.equal(body.raised, true);
  assert.equal(body.alreadyOpen, true);
  assert.equal(body.reason, "already_open");
  assert.equal(body.paused, false);
  assert.equal(body.notified, null);
  assert.match(body.message, /ya fue avisada/i);
  assert.match(body.message, /seguimiento/i);
  assert.doesNotMatch(body.message, /claude|anthropic|openai|gpt|openrouter|evolution|n8n|baileys/i);
  assert.doesNotMatch(body.message, /minuto|hora|segundo|pronto/i, "no promised times");
});

test("not_requested and no_chat keep answering raised: false, and the route uses the already-open body only on the model path", () => {
  const handler = readFileSync("src/lib/help-handler.ts", "utf8");
  assert.match(handler, /reason: "no_chat"/);
  assert.match(handler, /reason: "not_requested"/);
  assert.match(handler, /alreadyOpenBody\(/);
  assert.match(handler, /requestAlreadyOpen\(/);
  // the pause and the notice happen before the check reads the answer; nothing changes when the request was already open
  assert.ok(handler.indexOf("requestAlreadyOpen(") < handler.indexOf("raiseHelpOnChat(realHelpDeps"), "decided from the state before raising");
});

test("a hand-off that pauses the bot tells the agent to end the message there, in every answer that says raised: true", () => {
  const done = { raised: true, paused: true, notified: "owner" as const };
  for (const reason of Object.keys(HELP_REASONS) as HelpReason[]) {
    const bodies = [raisedBody(reason, done), alreadyOpenBody(false, reason)];
    for (const body of bodies) {
      const text = body.message ?? "";
      assert.equal(/termina tu mensaje/i.test(text), pausesBot(reason), reason);
      assert.doesNotMatch(text, /claude|anthropic|openai|gpt|openrouter|evolution|n8n|baileys/i);
    }
  }
});

test("raisedBody keeps the fields n8n reads and adds no closing order when nothing was raised", () => {
  const nothing = raisedBody("person_requested", { raised: false, paused: false, notified: null });
  assert.deepEqual(nothing, { raised: false, paused: false, notified: null });
  const sent = raisedBody("person_requested", { raised: true, paused: true, notified: "owner" });
  assert.equal(sent.raised, true);
  assert.equal(sent.paused, true);
  assert.equal(sent.notified, "owner");
});
