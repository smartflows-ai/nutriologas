// A chat's help state: it opens, goes up in priority, never goes down, and is cleared when someone handles it.
import test from "node:test";
import assert from "node:assert/strict";
import { NO_HELP, raiseHelp, resolveHelp, unansweredReason, shouldReopenHelp, type HelpState } from "../src/lib/help-state";
import { HELP_PRIORITY } from "../src/lib/help-reasons";

const NOW = new Date("2026-11-18T16:00:00.000Z");
const EARLIER = new Date("2026-11-18T15:30:00.000Z");

test("a chat with no help opens with the reason, its priority and the time, and the responder is told", () => {
  const result = raiseHelp(NO_HELP, "purchase_intent", NOW);
  assert.deepEqual(result.state, { reason: "purchase_intent", priority: HELP_PRIORITY.MEDIUM, requestedAt: NOW });
  assert.equal(result.notify, true);
});

test("a higher priority reason replaces the lower one, keeps the first request time and notifies again", () => {
  const open: HelpState = { reason: "purchase_intent", priority: HELP_PRIORITY.MEDIUM, requestedAt: EARLIER };
  const result = raiseHelp(open, "person_requested", NOW);
  assert.deepEqual(result.state, { reason: "person_requested", priority: HELP_PRIORITY.HIGH, requestedAt: EARLIER });
  assert.equal(result.notify, true);
});

test("the same reason again updates requestedAt to reflect the re-request and does not notify again", () => {
  const open: HelpState = { reason: "person_requested", priority: HELP_PRIORITY.HIGH, requestedAt: EARLIER };
  const result = raiseHelp(open, "person_requested", NOW);
  // Same priority, so notify is false, but requestedAt is updated to show the re-request
  assert.deepEqual(result.state, { reason: "person_requested", priority: HELP_PRIORITY.HIGH, requestedAt: NOW });
  assert.equal(result.notify, false);
});

test("a lower priority reason never lowers an open request", () => {
  const open: HelpState = { reason: "person_requested", priority: HELP_PRIORITY.HIGH, requestedAt: EARLIER };
  const result = raiseHelp(open, "purchase_intent", NOW);
  assert.deepEqual(result.state, open);
  assert.equal(result.notify, false);
});

test("a reason that is turned off in version 1 does not open a request", () => {
  const result = raiseHelp(NO_HELP, "urgency", NOW);
  assert.deepEqual(result.state, NO_HELP);
  assert.equal(result.notify, false);
});

test("resolving clears the state", () => {
  const open: HelpState = { reason: "send_failed", priority: HELP_PRIORITY.HIGH, requestedAt: EARLIER };
  assert.deepEqual(resolveHelp(open), NO_HELP);
});

test("raiseHelp does not change the state it receives", () => {
  const open: HelpState = { reason: "purchase_intent", priority: HELP_PRIORITY.MEDIUM, requestedAt: EARLIER };
  const copy = { ...open };
  raiseHelp(open, "person_requested", NOW);
  assert.deepEqual(open, copy);
});

// "Unanswered": the customer's last message has no reply. Medium after N minutes, high after twice as long.
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60 * 1000);

test("an unanswered message below the limit is not help yet", () => {
  assert.equal(unansweredReason(NOW, minutesAgo(9), 10), null);
});

test("an unanswered message at the limit is medium", () => {
  assert.equal(unansweredReason(NOW, minutesAgo(10), 10), "unanswered");
});

test("an unanswered message at twice the limit is high", () => {
  assert.equal(unansweredReason(NOW, minutesAgo(20), 10), "unanswered_long");
  assert.equal(unansweredReason(NOW, minutesAgo(19), 10), "unanswered");
});

// Same priority re-requests: timestamp updates but no re-notification
test("a medium-priority reason requested again updates timestamp without notifying", () => {
  const open: HelpState = { reason: "purchase_intent", priority: HELP_PRIORITY.MEDIUM, requestedAt: EARLIER };
  const result = raiseHelp(open, "purchase_intent", NOW);
  assert.deepEqual(result.state, { reason: "purchase_intent", priority: HELP_PRIORITY.MEDIUM, requestedAt: NOW });
  assert.equal(result.notify, false);
});

// shouldReopenHelp: detect customer re-engagement after resolution
test("shouldReopenHelp returns false when chat was never resolved", () => {
  assert.equal(shouldReopenHelp(null, NOW), false);
});

test("shouldReopenHelp returns false when customer never wrote after resolution", () => {
  assert.equal(shouldReopenHelp(EARLIER, null), false);
});

test("shouldReopenHelp returns false when customer wrote before chat was resolved", () => {
  const before = new Date("2026-11-18T14:00:00.000Z");
  assert.equal(shouldReopenHelp(EARLIER, before), false);
});

test("shouldReopenHelp returns true when customer wrote after chat was resolved", () => {
  const after = new Date("2026-11-18T16:30:00.000Z");
  assert.equal(shouldReopenHelp(EARLIER, after), true);
});
