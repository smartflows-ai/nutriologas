// tests/messaging-reaction.test.ts
// Ticket #250, commit 5b: a reaction from the panel goes through the SAME policy as a reply and is never held. No
// database and no provider: the store and the gateway are fakes. Phone numbers are fictitious 555 numbers.
// Run with: npx tsx --test tests/messaging-reaction.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { sendReactionOutbound, type ReactionGateway, type ReactionRequest, type SendReactionOutcome } from "../src/lib/messaging/reaction";
import { drainHeld, type GatewayContext, type OutboxRow, type OutboxStore, type HeldRow, type OutboxPatch } from "../src/lib/messaging/service";
import type { PolicyResult } from "../src/lib/messaging/policy";
import type { AttemptError } from "../src/lib/messaging/delivery";

const NOW = new Date("2026-12-22T15:00:00.000Z");

type StoredRow = OutboxRow & {
  tenantId: string;
  idempotencyKey: string;
  purpose: string;
  recipient: string | null;
  body: string | null;
  scheduledAt: Date | null;
  policyDecision: string;
};

function fakeStore() {
  const rows = new Map<string, StoredRow>();
  let n = 0;
  const store: OutboxStore = {
    async find(tenantId, key) {
      return Array.from(rows.values()).find((r) => r.tenantId === tenantId && r.idempotencyKey === key) ?? null;
    },
    async create(input) {
      n += 1;
      const row: StoredRow = { id: `row-${n}`, attempts: 0, ...input };
      rows.set(row.id, row);
      return row;
    },
    async update(id, patch: OutboxPatch) {
      const row = rows.get(id);
      if (row) Object.assign(row, patch);
    },
    async listHeld(now: Date, limit: number): Promise<HeldRow[]> {
      return Array.from(rows.values())
        .filter((r) => r.status === "QUEUED" && r.scheduledAt && r.scheduledAt <= now && r.recipient !== null && r.body !== null)
        .slice(0, limit)
        .map((r) => ({ id: r.id, tenantId: r.tenantId, idempotencyKey: r.idempotencyKey, purpose: r.purpose as never, recipient: r.recipient ?? "", body: r.body ?? "" }));
    },
  };
  return { store, rows };
}

function fakeGateway(opts: { context?: Partial<GatewayContext>; outcomes?: SendReactionOutcome[] } = {}) {
  const reactions: Array<{ to: string; key: unknown; emoji: string }> = [];
  const texts: string[] = [];
  const attempts: unknown[] = [];
  const context: GatewayContext = {
    riskState: "NORMAL",
    killSwitch: { global: false, tenant: false, instance: false },
    optedOut: false,
    mode: "ENFORCE",
    quietHours: false,
    ...opts.context,
  };
  const queue = [...(opts.outcomes ?? [])];
  const gateway: ReactionGateway = {
    async context() {
      return context;
    },
    async sendText(_tenant, to, text) {
      texts.push(`${to}:${text}`);
      return { ok: true, messageId: "text-never" };
    },
    async sendReaction(_tenant, to, key, emoji) {
      reactions.push({ to, key, emoji });
      return queue.shift() ?? { ok: true, messageId: `react-${reactions.length}` };
    },
    async recordAttempt(_tenant, outcome) {
      attempts.push(outcome);
    },
  };
  return { gateway, reactions, texts, attempts };
}

const request: ReactionRequest = {
  tenantId: "t1",
  to: "5215550001111",
  key: { id: "3EB0ABC", remoteJid: "5215550001111@s.whatsapp.net", fromMe: false },
  emoji: "👍",
  idempotencyKey: "react:one",
};

test("a reaction is sent once, with the key of the message and the emoji, and never as a text", async () => {
  const { store } = fakeStore();
  const { gateway, reactions, texts, attempts } = fakeGateway();
  const out = await sendReactionOutbound(request, { store, gateway, now: () => NOW });
  assert.deepEqual(out, { status: "SENT", messageId: "react-1", duplicate: false });
  assert.equal(reactions.length, 1);
  assert.equal(reactions[0].emoji, "👍");
  assert.deepEqual(reactions[0].key, request.key);
  assert.deepEqual(texts, [], "nothing goes out as a text message");
  assert.deepEqual(attempts, [{ ok: true }]);
});

test("removing a reaction sends an empty emoji", async () => {
  const { store } = fakeStore();
  const { gateway, reactions } = fakeGateway();
  const out = await sendReactionOutbound({ ...request, emoji: "" }, { store, gateway, now: () => NOW });
  assert.equal(out.status, "SENT");
  assert.equal(reactions[0].emoji, "");
});

test("a patient who asked not to receive messages is blocked: nothing reaches the provider", async () => {
  const { store, rows } = fakeStore();
  const { gateway, reactions } = fakeGateway({ context: { optedOut: true } });
  const out = await sendReactionOutbound(request, { store, gateway, now: () => NOW });
  assert.deepEqual(out, { status: "BLOCKED", decision: "BLOCKED_OPT_OUT", duplicate: false });
  assert.equal(reactions.length, 0);
  assert.equal(Array.from(rows.values())[0].status, "BLOCKED");
});

test("the three switches, and a paused or suspended line, block a reaction like any message", async () => {
  const cases: Array<Partial<GatewayContext>> = [
    { killSwitch: { global: true, tenant: false, instance: false } },
    { killSwitch: { global: false, tenant: true, instance: false } },
    { killSwitch: { global: false, tenant: false, instance: true } },
    { riskState: "SENDING_PAUSED" },
    { riskState: "SUSPENDED" },
    { riskState: "REQUIRES_MANUAL_REVIEW" },
  ];
  for (const context of cases) {
    const { store } = fakeStore();
    const { gateway, reactions } = fakeGateway({ context });
    const out = await sendReactionOutbound({ ...request, idempotencyKey: `k-${JSON.stringify(context)}` }, { store, gateway, now: () => NOW });
    assert.equal(out.status, "BLOCKED", JSON.stringify(context));
    assert.equal(reactions.length, 0);
  }
});

test("a reaction goes out with the purpose of a customer reply", async () => {
  const seen: string[] = [];
  const { store, rows } = fakeStore();
  const { gateway } = fakeGateway();
  await sendReactionOutbound(request, {
    store,
    gateway,
    now: () => NOW,
    decideFn: (input) => {
      seen.push(`${input.purpose}/${input.consent}/${input.urgent}/${input.recipientIsTeam}`);
      return { decision: "ALLOWED", wouldBlock: false, stopped: false } as PolicyResult;
    },
  });
  assert.deepEqual(seen, ["CUSTOMER_REPLY/YES/false/false"]);
  assert.equal(Array.from(rows.values())[0].purpose, "CUSTOMER_REPLY");
});

test("a reaction is NEVER held: if the policy would hold it, it is blocked, nothing waits and nothing is sent as text", async () => {
  const { store, rows } = fakeStore();
  const { gateway, reactions, texts } = fakeGateway({ context: { quietHours: true } });
  const holds = (): PolicyResult => ({ decision: "DEFER_QUIET_HOURS", wouldBlock: false, stopped: false });
  const out = await sendReactionOutbound(request, { store, gateway, now: () => NOW, decideFn: holds });
  assert.equal(out.status, "BLOCKED");
  assert.equal((out as { decision: string }).decision, "DEFER_QUIET_HOURS");
  assert.equal(reactions.length, 0);
  const row = Array.from(rows.values())[0];
  assert.equal(row.status, "BLOCKED", "not QUEUED: a queued row is what the drain picks up");
  assert.equal(row.body, null);
  assert.equal(row.recipient, null);
  // The drain that sends held messages later finds nothing of this reaction, so it can never leave as a text.
  const held = await store.listHeld(new Date(NOW.getTime() + 86_400_000), 10);
  assert.deepEqual(held, []);
  const drained = await drainHeld({ store, gateway, now: () => new Date(NOW.getTime() + 86_400_000) });
  assert.equal(drained.checked, 0);
  assert.deepEqual(texts, []);
});

test("no row of the outbox ever carries the emoji, the recipient or a body, whatever happened", async () => {
  const { store, rows } = fakeStore();
  const outcomes: SendReactionOutcome[] = [
    { ok: true, messageId: "a" },
    { ok: false, error: { kind: "network" } },
    { ok: false, error: { kind: "timeout", requestLeft: true } },
    { ok: false, error: { kind: "client", status: 400 } },
  ];
  const { gateway } = fakeGateway({ outcomes });
  for (let i = 0; i < outcomes.length; i += 1) {
    await sendReactionOutbound({ ...request, idempotencyKey: `k${i}` }, { store, gateway, now: () => NOW });
  }
  await sendReactionOutbound({ ...request, idempotencyKey: "blocked" }, { store, gateway: fakeGateway({ context: { optedOut: true } }).gateway, now: () => NOW });
  for (const row of Array.from(rows.values())) {
    assert.equal(row.body, null, `${row.idempotencyKey} has no body`);
    assert.equal(row.recipient, null, `${row.idempotencyKey} has no recipient`);
  }
  assert.equal(rows.size, 5);
});

test("the same key after a successful send never reaches the provider again", async () => {
  const { store } = fakeStore();
  const { gateway, reactions } = fakeGateway();
  await sendReactionOutbound(request, { store, gateway, now: () => NOW });
  const again = await sendReactionOutbound(request, { store, gateway, now: () => NOW });
  assert.deepEqual(again, { status: "SENT", messageId: null, duplicate: true });
  assert.equal(reactions.length, 1);
});

test("a timeout after the request left is UNKNOWN and is not resent with the same key", async () => {
  const { store } = fakeStore();
  const { gateway, reactions } = fakeGateway({ outcomes: [{ ok: false, error: { kind: "timeout", requestLeft: true } }] });
  const first = await sendReactionOutbound(request, { store, gateway, now: () => NOW });
  assert.equal(first.status, "UNKNOWN");
  const second = await sendReactionOutbound(request, { store, gateway, now: () => NOW });
  assert.equal(second.status, "UNKNOWN");
  assert.equal(reactions.length, 1);
});

test("a failure is reported with its class only, and the attempt feeds the breaker", async () => {
  const { store } = fakeStore();
  const error: AttemptError = { kind: "server", status: 502 };
  const { gateway, attempts } = fakeGateway({ outcomes: [{ ok: false, error }] });
  const out = await sendReactionOutbound(request, { store, gateway, now: () => NOW });
  assert.deepEqual(out, { status: "FAILED", reason: "server", duplicate: false });
  assert.deepEqual(attempts, [{ ok: false, error }]);
});

test("a missing setup is a failure that gives the attempt back (the connection is not configured)", async () => {
  const { store, rows } = fakeStore();
  const { gateway } = fakeGateway({ outcomes: [{ ok: false, error: { kind: "unavailable" } }] });
  const out = await sendReactionOutbound(request, { store, gateway, now: () => NOW });
  assert.equal(out.status, "FAILED");
  assert.equal(Array.from(rows.values())[0].status, "FAILED");
});
