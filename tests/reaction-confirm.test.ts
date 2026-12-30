// A thumbs-up reaction on OUR confirmation request confirms the waiting visit (plan fix/bot-un-solo-turno, reactions).
import test from "node:test";
import assert from "node:assert/strict";
import { reactionIsYes, visitsConfirmedByReaction, REQUEST_MATCH_MS } from "../src/lib/reaction-confirm";

const asked = new Date("2026-12-29T18:00:00Z");
const waiting = { id: "v1", appointmentDate: new Date("2026-12-30T16:00:00Z"), customerConfirmedAt: null, autoReleasedAt: null, confirmationRequestedAt: asked };
const ourRequest = { fromMe: true, timestamp: new Date(asked.getTime() + 5_000) };

test("thumbs-up, OK, check and heart reactions are yes; removal and other emoji are not", () => {
  for (const e of ["👍", "👍🏽", "👌", "✅", "❤️", "❤"]) assert.equal(reactionIsYes(e), true, e);
  for (const e of ["😂", "👎", "🙏", "😢", "", null, undefined]) assert.equal(reactionIsYes(e), false, String(e));
});

test("a heart on our request confirms the waiting visit", () => {
  const out = visitsConfirmedByReaction({ emoji: "❤️", target: ourRequest, visits: [waiting] });
  assert.deepEqual(out.map((v) => v.id), ["v1"]);
});

test("a thumbs-up on our request confirms the waiting visit", () => {
  const out = visitsConfirmedByReaction({ emoji: "👍", target: ourRequest, visits: [waiting] });
  assert.deepEqual(out.map((v) => v.id), ["v1"]);
});

test("a thumbs-up on a message the customer wrote confirms nothing", () => {
  const theirs = { fromMe: false, timestamp: ourRequest.timestamp };
  assert.deepEqual(visitsConfirmedByReaction({ emoji: "👍", target: theirs, visits: [waiting] }), []);
});

test("a thumbs-up on a message that is not the request (far from its time) confirms nothing", () => {
  const far = { fromMe: true, timestamp: new Date(asked.getTime() + REQUEST_MATCH_MS + 60_000) };
  assert.deepEqual(visitsConfirmedByReaction({ emoji: "👍", target: far, visits: [waiting] }), []);
});

test("an unknown target, or a visit already confirmed or released, confirms nothing", () => {
  assert.deepEqual(visitsConfirmedByReaction({ emoji: "👍", target: null, visits: [waiting] }), []);
  const done = { ...waiting, customerConfirmedAt: new Date() };
  const released = { ...waiting, id: "v2", autoReleasedAt: new Date() };
  assert.deepEqual(visitsConfirmedByReaction({ emoji: "👍", target: ourRequest, visits: [done, released] }), []);
});

test("a visit never asked confirms nothing", () => {
  const notAsked = { ...waiting, confirmationRequestedAt: null };
  assert.deepEqual(visitsConfirmedByReaction({ emoji: "👍", target: ourRequest, visits: [notAsked] }), []);
});
