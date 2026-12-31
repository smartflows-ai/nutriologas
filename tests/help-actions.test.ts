// What the team can do with a chat that needs help: take it, mark it handled, assign it.
// Each action returns the fields to write; the route only hands them to Prisma.
import test from "node:test";
import assert from "node:assert/strict";
import { answeredPatch, assignPatch, canAssignHelp, handledPatch, ownerTookOverPatch, resolvePatch, resumeBotPatch, takePatch } from "../src/lib/help-actions";

const NOW = new Date("2026-11-18T16:00:00.000Z");

test("taking a chat puts the person in charge, stops the escalation clock and pauses the bot that was answering", () => {
  assert.deepEqual(takePatch("u1", NOW, true), { assignedToId: "u1", helpTakenAt: NOW, botEnabled: false, botPausedReason: "taken" });
});

test("taking a chat the bot already stopped answering keeps the reason it was paused", () => {
  assert.deepEqual(takePatch("u1", NOW, false), { assignedToId: "u1", helpTakenAt: NOW });
});

test("marking handled clears the whole help state but keeps who is in charge", () => {
  const at = new Date("2026-12-18T22:00:00Z");
  assert.deepEqual(resolvePatch(at), {
    helpResolvedAt: at,
    helpReason: null,
    helpPriority: 0,
    helpRequestedAt: null,
    helpAssigneeNotifiedAt: null,
    helpOwnerNotifiedAt: null,
    helpTakenAt: null,
    helpCustomerWroteAt: null,
    helpProductId: null,
  });
  assert.equal("assignedToId" in resolvePatch(), false);
});

test("marking handled stamps the time, so a message the customer sent before it never reopens the request", () => {
  const at = new Date("2026-12-18T22:00:00Z");
  assert.equal(resolvePatch(at).helpResolvedAt, at);
  assert.ok(resolvePatch().helpResolvedAt instanceof Date, "the time defaults to now");
});

test("answering stops the escalation only: the request, its reason and the person in charge stay until marked handled", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  assert.deepEqual(answeredPatch(now), { helpTakenAt: now });
  assert.equal("helpReason" in answeredPatch(now), false);
  assert.equal("assignedToId" in answeredPatch(now), false);
});

test("assigning sets the assistant and the time it was given, and null leaves the chat unassigned", () => {
  assert.deepEqual(assignPatch("u3", NOW), { assignedToId: "u3", helpAssignedAt: NOW });
  assert.deepEqual(assignPatch(null, NOW), { assignedToId: null, helpAssignedAt: null });
});

test("only the owner assigns chats", () => {
  assert.equal(canAssignHelp("ADMIN"), true);
  assert.equal(canAssignHelp("STAFF"), false);
  assert.equal(canAssignHelp("CUSTOMER"), false);
});

test("marking handled turns the bot back on when the hand-off is what paused it", () => {
  for (const reason of ["purchase_intent", "person_requested", "urgency"]) {
    assert.deepEqual(resumeBotPatch(reason), { botEnabled: true, botPausedReason: null }, reason);
  }
});

test("marking handled leaves the bot as it was when the owner paused it or a person is writing", () => {
  assert.deepEqual(resumeBotPatch("manual"), {});
  assert.deepEqual(resumeBotPatch("owner_reply"), {});
  assert.deepEqual(resumeBotPatch(null), {});
});

test("a reason that does not pause the bot never turns it on", () => {
  assert.deepEqual(resumeBotPatch("send_failed"), {});
  assert.deepEqual(resumeBotPatch("unanswered"), {});
});

test("when a person writes into a chat paused by a hand-off, the pause becomes 'a person is writing'", () => {
  assert.deepEqual(ownerTookOverPatch("purchase_intent"), { botPausedReason: "owner_reply" });
  assert.deepEqual(ownerTookOverPatch("person_requested"), { botPausedReason: "owner_reply" });
});

test("a pause that is not a hand-off keeps its reason when a person writes", () => {
  assert.deepEqual(ownerTookOverPatch("manual"), {});
  assert.deepEqual(ownerTookOverPatch("owner_reply"), {});
  assert.deepEqual(ownerTookOverPatch(null), {});
});

test("while the request is open, a person writing keeps the hand-off pause, so marking it handled turns the bot back on", () => {
  assert.deepEqual(ownerTookOverPatch("taken", true), {});
  assert.deepEqual(ownerTookOverPatch("item_inquiry", true), {});
  assert.deepEqual(resumeBotPatch("taken"), { botEnabled: true, botPausedReason: null });
  assert.deepEqual(resumeBotPatch("item_inquiry"), { botEnabled: true, botPausedReason: null });
});

test("once the request is closed, a person writing turns the hand-off pause into 'a person is writing'", () => {
  assert.deepEqual(ownerTookOverPatch("taken", false), { botPausedReason: "owner_reply" });
});

test("a pause that came from taking the chat is lifted when it is marked handled, and becomes 'a person is writing' when a person writes", () => {
  assert.deepEqual(resumeBotPatch("taken"), { botEnabled: true, botPausedReason: null });
  assert.deepEqual(ownerTookOverPatch("taken"), { botPausedReason: "owner_reply" });
});

test("the Mark handled button closes the request and releases the chat", () => {
  assert.deepEqual(handledPatch("person_requested", NOW), {
    ...resolvePatch(NOW),
    assignedToId: null,
    helpAssignedAt: null,
    botEnabled: true,
    botPausedReason: null,
  });
});

test("releasing a handled chat keeps the owner's own pause and an opt-out", () => {
  for (const reason of ["manual", "owner_reply", "opted_out", null]) {
    const patch = handledPatch(reason, NOW);
    assert.equal(patch.assignedToId, null, String(reason));
    assert.equal("botEnabled" in patch, false, String(reason));
  }
});
