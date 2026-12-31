// Two callers asking for the same message at the same moment ("Pedir confirmación" and the job): it leaves once.
// Run: npx tsx --test tests/messaging-in-flight.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sendOutbound,
  type Gateway,
  type OutboundRequest,
  type OutboxRow,
  type OutboxStore,
  type SendDeps,
  type SendTextOutcome,
} from "../src/lib/messaging/service";

const NOW = new Date("2026-11-20T15:00:00Z");
const req: OutboundRequest = { tenantId: "t1", to: "5215550000001", purpose: "TRANSACTIONAL", text: "Confirma tu cita", idempotencyKey: "ask:v1", consent: "YES" };

/** A store with the unique key of the real table. */
function fakeStore(seed?: Partial<OutboxRow>) {
  let row: OutboxRow | null = seed ? { id: "r1", status: "QUEUED", attempts: 1, maxAttempts: 3, lastError: null, updatedAt: NOW, ...seed } : null;
  const store: OutboxStore = {
    async find() {
      return row ? { ...row } : null;
    },
    async create(input) {
      if (row) throw Object.assign(new Error("duplicate key"), { code: "P2002" });
      row = { id: "r1", status: input.status, attempts: input.attempts ?? 0, maxAttempts: input.maxAttempts, lastError: null, updatedAt: NOW };
      return { ...row };
    },
    async update(_id, patch) {
      row = { ...(row as OutboxRow), ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)), updatedAt: NOW };
    },
    async listHeld() {
      return [];
    },
  };
  return { store, read: () => row };
}

/** A provider whose send stays open until `release` is called. */
function slowGateway(outcomes: SendTextOutcome[] = []) {
  let calls = 0;
  const waiting: Array<() => void> = [];
  const gateway: Gateway = {
    async context() {
      return { riskState: "NORMAL", killSwitch: { global: false, tenant: false, instance: false }, optedOut: false, mode: "ENFORCE", quietHours: false };
    },
    async sendText() {
      const outcome = outcomes[calls] ?? { ok: true, messageId: `m${calls}` };
      calls++;
      await new Promise<void>((resolve) => waiting.push(resolve));
      return outcome;
    },
    async recordAttempt() {},
  };
  return { gateway, calls: () => calls, release: () => waiting.splice(0).forEach((r) => r()) };
}

/** `sleep` lets the provider answer, so a waiting caller sees the outcome. */
const depsWith = (store: OutboxStore, g: ReturnType<typeof slowGateway>): SendDeps => ({
  store,
  gateway: g.gateway,
  now: () => NOW,
  sleep: async () => {
    g.release();
    await new Promise((r) => setImmediate(r));
  },
});

const tick = () => new Promise((r) => setImmediate(r));

test("two sends of one key at the same instant reach the provider once", async () => {
  const { store } = fakeStore();
  const g = slowGateway();
  const [a, b] = await Promise.all([sendOutbound(req, depsWith(store, g)), sendOutbound(req, depsWith(store, g))]);
  assert.equal(g.calls(), 1);
  assert.equal(a.status, "SENT");
  assert.equal(b.status, "SENT");
});

test("a second send while the first is on its way waits for it", async () => {
  const { store } = fakeStore();
  const g = slowGateway();
  const first = sendOutbound(req, depsWith(store, g));
  await tick();
  const second = await sendOutbound(req, depsWith(store, g));
  await first;
  assert.equal(g.calls(), 1);
  assert.deepEqual([second.status, "duplicate" in second && second.duplicate], ["SENT", true]);
});

test("when the first send fails, the one that waited makes its own attempt", async () => {
  const { store } = fakeStore();
  const g = slowGateway([{ ok: false, error: { kind: "server", status: 503 } }]);
  const first = sendOutbound(req, depsWith(store, g));
  await tick();
  const second = sendOutbound(req, depsWith(store, g));
  assert.notEqual((await first).status, "SENT");
  await tick();
  g.release();
  assert.equal((await second).status, "SENT");
  assert.equal(g.calls(), 2);
});

test("a send that never finishes is not repeated while it is recent", async () => {
  const { store } = fakeStore({});
  const g = slowGateway();
  const out = await sendOutbound(req, { store, gateway: g.gateway, now: () => NOW, sleep: async () => {} });
  assert.deepEqual([out.status, out.status === "FAILED" && out.reason], ["FAILED", "in_progress"]);
  assert.equal(g.calls(), 0);
});

test("a send left behind by a crash is tried again", async () => {
  const { store } = fakeStore({ updatedAt: new Date(NOW.getTime() - 5 * 60_000) });
  const g = slowGateway();
  const pending = sendOutbound(req, depsWith(store, g));
  await tick();
  g.release();
  assert.equal((await pending).status, "SENT");
  assert.equal(g.calls(), 1);
});
