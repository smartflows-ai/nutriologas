// tests/messaging-chat-log.test.ts
// What the app sends to a customer on its own (reminders, "Pedir confirmación", Confirmar, moved and cancelled
// notices) is written into the chat history, so the conversation screen shows it. Fake store, gateway and chat log:
// no database, no network.
// Run: npx tsx --test tests/messaging-chat-log.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  drainHeld,
  sendOutbound,
  type Gateway,
  type GatewayContext,
  type OutboundRequest,
  type OutboxStore,
  type SendTextOutcome,
} from "../src/lib/messaging/service";
import {
  chatJidCandidates,
  recordSentMessage,
  shouldLogInChat,
  type ChatLog,
  type ChatLogDb,
  type ChatLogInput,
} from "../src/lib/messaging/chat-log";
import type { MessagePurpose } from "../src/lib/messaging/policy";

const NOW = new Date("2026-12-17T04:56:27Z");

function fakeStore() {
  type Stored = {
    id: string;
    status: string;
    attempts: number;
    maxAttempts: number;
    key: string;
    tenantId: string;
    body: string | null;
    recipient: string | null;
    scheduledAt: Date | null;
    purpose: MessagePurpose;
  };
  const rows = new Map<string, Stored>();
  let seq = 0;
  const store: OutboxStore = {
    async find(tenantId, key) {
      const row = Array.from(rows.values()).find((r) => r.tenantId === tenantId && r.key === key);
      return row ? { id: row.id, status: row.status as never, attempts: row.attempts, maxAttempts: row.maxAttempts } : null;
    },
    async create(input) {
      const id = `row-${++seq}`;
      rows.set(id, {
        id,
        status: input.status,
        attempts: 0,
        maxAttempts: input.maxAttempts,
        key: input.idempotencyKey,
        tenantId: input.tenantId,
        body: input.body,
        recipient: input.recipient,
        scheduledAt: input.scheduledAt,
        purpose: input.purpose,
      });
      return { id, status: input.status, attempts: 0, maxAttempts: input.maxAttempts };
    },
    async update(id, patch) {
      const row = rows.get(id);
      if (!row) throw new Error("no row " + id);
      Object.assign(row, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
    },
    async listHeld(now, limit) {
      return Array.from(rows.values())
        .filter((r) => r.status === "QUEUED" && r.scheduledAt !== null && r.scheduledAt.getTime() <= now.getTime() && r.recipient && r.body)
        .slice(0, limit)
        .map((r) => ({ id: r.id, tenantId: r.tenantId, idempotencyKey: r.key, purpose: r.purpose, recipient: r.recipient as string, body: r.body as string }));
    },
  };
  return { store, rows };
}

function fakeGateway(options: { context?: Partial<GatewayContext>; outcomes?: SendTextOutcome[] } = {}) {
  const sent: string[] = [];
  const queue = [...(options.outcomes ?? [])];
  const context: GatewayContext = {
    riskState: "NORMAL",
    killSwitch: { global: false, tenant: false, instance: false },
    optedOut: false,
    mode: "ENFORCE",
    quietHours: false,
    ...options.context,
  };
  const gateway: Gateway = {
    async context() {
      return context;
    },
    async sendText(_tenant, to) {
      sent.push(to);
      return queue.shift() ?? { ok: true, messageId: `3EB0-${sent.length}` };
    },
    async recordAttempt() {},
  };
  return { gateway, sent, context };
}

function fakeChatLog(options: { fails?: boolean } = {}) {
  const records: ChatLogInput[] = [];
  const chatLog: ChatLog = {
    async record(input) {
      if (options.fails) throw new Error("database down");
      records.push(input);
    },
  };
  return { chatLog, records };
}

const base: OutboundRequest = {
  tenantId: "t1",
  to: "5218446683688",
  purpose: "TRANSACTIONAL",
  text: "Recordatorio de tu cita. ¿Confirmas tu cita? Responde sí para confirmarla.",
  idempotencyKey: "ask:visit-1:1000:0",
  consent: "YES",
};

test("a visit message that was sent is written into the chat with the provider id", async () => {
  const { store } = fakeStore();
  const { gateway } = fakeGateway();
  const { chatLog, records } = fakeChatLog();
  const out = await sendOutbound(base, { store, gateway, now: () => NOW, chatLog });
  assert.equal(out.status, "SENT");
  assert.deepEqual(records, [{ tenantId: "t1", to: "5218446683688", text: base.text, keyId: "3EB0-1", sentAt: NOW }]);
});

test("a send with no provider id is written under the outbox row, never without a key", async () => {
  const { store } = fakeStore();
  const { gateway } = fakeGateway({ outcomes: [{ ok: true, messageId: null }] });
  const { chatLog, records } = fakeChatLog();
  await sendOutbound(base, { store, gateway, now: () => NOW, chatLog });
  assert.equal(records.length, 1);
  assert.match(records[0].keyId, /^out-row-\d+$/);
});

test("replies of the bot or of the panel are not written again: their routes already store them", async () => {
  const { store } = fakeStore();
  const { gateway } = fakeGateway();
  const { chatLog, records } = fakeChatLog();
  await sendOutbound({ ...base, purpose: "CUSTOMER_REPLY", idempotencyKey: "bot-1" }, { store, gateway, now: () => NOW, chatLog });
  assert.equal(records.length, 0);
});

test("a notice to the team is never written as a customer conversation", async () => {
  const { store } = fakeStore();
  const { gateway } = fakeGateway();
  const { chatLog, records } = fakeChatLog();
  await sendOutbound({ ...base, purpose: "INTERNAL", recipientIsTeam: true, idempotencyKey: "team-1" }, { store, gateway, now: () => NOW, chatLog });
  assert.equal(records.length, 0);
});

test("a failed, blocked or held send leaves nothing in the chat", async () => {
  for (const scenario of [
    { outcomes: [{ ok: false, error: { kind: "network" } } as SendTextOutcome] },
    { context: { killSwitch: { global: true, tenant: false, instance: false } } },
    { context: { quietHours: true } },
  ]) {
    const { store } = fakeStore();
    const { gateway } = fakeGateway(scenario);
    const { chatLog, records } = fakeChatLog();
    const out = await sendOutbound(base, { store, gateway, now: () => NOW, chatLog });
    assert.notEqual(out.status, "SENT");
    assert.equal(records.length, 0);
  }
});

test("a message held for quiet hours is written when the drain finally sends it", async () => {
  const { store } = fakeStore();
  const held = fakeGateway({ context: { quietHours: true } });
  const { chatLog, records } = fakeChatLog();
  await sendOutbound(base, { store, gateway: held.gateway, now: () => NOW, chatLog });
  assert.equal(records.length, 0);

  const open = fakeGateway();
  const drained = await drainHeld({ store, gateway: open.gateway, now: () => new Date(NOW.getTime() + 3_600_000), chatLog }, 10);
  assert.equal(drained.sent, 1);
  assert.equal(records.length, 1);
  assert.equal(records[0].text, base.text);
});

test("the same key sent again does not write a second copy", async () => {
  const { store } = fakeStore();
  const { gateway } = fakeGateway();
  const { chatLog, records } = fakeChatLog();
  await sendOutbound(base, { store, gateway, now: () => NOW, chatLog });
  const again = await sendOutbound(base, { store, gateway, now: () => NOW, chatLog });
  assert.equal(again.duplicate, true);
  assert.equal(records.length, 1);
});

test("a chat history that fails never turns a delivered message into a failure", async () => {
  const { store } = fakeStore();
  const { gateway, sent } = fakeGateway();
  const { chatLog } = fakeChatLog({ fails: true });
  const out = await sendOutbound(base, { store, gateway, now: () => NOW, chatLog });
  assert.equal(out.status, "SENT");
  assert.equal(sent.length, 1);
});

test("without a chat log the send behaves as before", async () => {
  const { store } = fakeStore();
  const { gateway } = fakeGateway();
  const out = await sendOutbound(base, { store, gateway, now: () => NOW });
  assert.equal(out.status, "SENT");
});

test("shouldLogInChat: only messages the app sends to a customer on its own", () => {
  assert.equal(shouldLogInChat({ purpose: "TRANSACTIONAL" }), true);
  assert.equal(shouldLogInChat({ purpose: "MARKETING" }), true);
  assert.equal(shouldLogInChat({ purpose: "CUSTOMER_REPLY" }), false);
  assert.equal(shouldLogInChat({ purpose: "INTERNAL" }), false);
  assert.equal(shouldLogInChat({ purpose: "TRANSACTIONAL", recipientIsTeam: true }), false);
});

test("chatJidCandidates: the chat is found under the 52 or the 521 form of a Mexican number", () => {
  assert.deepEqual(chatJidCandidates("5218446683688"), ["5218446683688@s.whatsapp.net", "528446683688@s.whatsapp.net"]);
  assert.deepEqual(chatJidCandidates("528446683688"), ["528446683688@s.whatsapp.net", "5218446683688@s.whatsapp.net"]);
  assert.deepEqual(chatJidCandidates("14155550123"), ["14155550123@s.whatsapp.net"]);
});

function fakeDb(existing: { id: string; remoteJid: string } | null) {
  const log = { created: [] as unknown[], touched: [] as unknown[], saved: [] as unknown[], lookedFor: [] as string[][] };
  const db: ChatLogDb = {
    async findChat(_tenantId, jids) {
      log.lookedFor.push(jids);
      return existing;
    },
    async createChat(row) {
      log.created.push(row);
      return { id: "chat-new", remoteJid: row.remoteJid };
    },
    async touchChat(id, lastMessage) {
      log.touched.push({ id, lastMessage });
    },
    async saveMessage(row) {
      log.saved.push(row);
    },
  };
  return { db, log };
}

const input: ChatLogInput = { tenantId: "t1", to: "5218446683688", text: "Hola", keyId: "3EB0-1", sentAt: NOW };

test("recordSentMessage: an existing chat gets the message and its last line, and no second chat appears", async () => {
  const { db, log } = fakeDb({ id: "chat-1", remoteJid: "528446683688@s.whatsapp.net" });
  await recordSentMessage(db, input);
  assert.equal(log.created.length, 0);
  assert.deepEqual(log.touched, [{ id: "chat-1", lastMessage: "Hola" }]);
  assert.deepEqual(log.saved, [
    { chatId: "chat-1", tenantId: "t1", remoteJid: "528446683688@s.whatsapp.net", keyId: "3EB0-1", content: "Hola", sentAt: NOW },
  ]);
});

test("recordSentMessage: a patient who never wrote gets a new chat under the number the message went to", async () => {
  const { db, log } = fakeDb(null);
  await recordSentMessage(db, input);
  assert.deepEqual(log.created, [{ tenantId: "t1", remoteJid: "5218446683688@s.whatsapp.net", lastMessage: "Hola", at: NOW }]);
  assert.equal((log.saved[0] as { chatId: string }).chatId, "chat-new");
});

test("the chat log has no way to pause the bot or change a help request: the owner-wrote rule must not fire", () => {
  const source = readFileSync("src/lib/messaging/chat-log.ts", "utf8") + readFileSync("src/lib/messaging/chat-log-data.ts", "utf8");
  for (const forbidden of ["botEnabled", "botPausedReason", "helpPriority", "helpReason", "optedOutAt"]) {
    assert.equal(source.includes(forbidden), false, `chat-log must not touch ${forbidden}`);
  }
});

test("the production send paths of the app write into the chat", () => {
  assert.match(readFileSync("src/lib/whatsapp.ts", "utf8"), /chatLog:\s*prismaChatLog/);
  assert.match(readFileSync("src/lib/messaging/drain.ts", "utf8"), /chatLog:\s*prismaChatLog/);
});
