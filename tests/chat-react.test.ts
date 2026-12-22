// tests/chat-react.test.ts
// Ticket #250, commit 5b (rule 7): the decision of POST /api/apps/whatsapp/chats/[id]/react, with the database and the
// send injected. The route itself only checks the permission and reads the body; every rule is here.
// Phone numbers are fictitious 555 numbers.
// Run with: npx tsx --test tests/chat-react.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { reactToMessage, type ReactDeps, type ReactableMessage } from "../src/lib/chat-react";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

type Chat = { id: string; tenantId: string; remoteJid: string };
type Msg = ReactableMessage & { tenantId: string; chatId: string };

const CHAT: Chat = { id: "chat-1", tenantId: "t1", remoteJid: "5215550001111@s.whatsapp.net" };
const OTHER_CHAT: Chat = { id: "chat-2", tenantId: "t1", remoteJid: "5215550002222@s.whatsapp.net" };
const MSG: Msg = { id: "m1", tenantId: "t1", chatId: "chat-1", keyId: "3EB0ABC", waKeyId: null, type: "text", fromMe: false };

function fakeWorld(opts: { chats?: Chat[]; messages?: Msg[]; send?: Partial<{ success: boolean; reason: string; messageId: string | null }>; saveFails?: boolean } = {}) {
  const chats = opts.chats ?? [CHAT, OTHER_CHAT];
  const messages = opts.messages ?? [MSG];
  const sent: unknown[] = [];
  const saved: unknown[] = [];
  const reads: string[] = [];
  const deps: ReactDeps = {
    async findChat(tenantId, chatId) {
      reads.push(`chat:${tenantId}:${chatId}`);
      const chat = chats.find((c) => c.id === chatId && c.tenantId === tenantId);
      return chat ? { id: chat.id, remoteJid: chat.remoteJid } : null;
    },
    async findMessage(tenantId, chatId, messageId) {
      reads.push(`message:${tenantId}:${chatId}:${messageId}`);
      return messages.find((m) => m.id === messageId && m.chatId === chatId && m.tenantId === tenantId) ?? null;
    },
    async send(args) {
      sent.push(args);
      return { success: true, messageId: "REACT-KEY-1", ...opts.send };
    },
    async save(args) {
      if (opts.saveFails) throw new Error("db down");
      saved.push(args);
    },
    newKey: () => "react-fallback-1",
  };
  return { deps, sent, saved, reads };
}

const input = { tenantId: "t1", chatId: "chat-1", messageId: "m1", emoji: "👍" as unknown };

test("a reaction to a message of this chat and business is sent with the real key and saved with the key it got back", async () => {
  const w = fakeWorld();
  const out = await reactToMessage(w.deps, input);
  assert.deepEqual(out, { ok: true, emoji: "👍" });
  // The recipient is the chat's own JID, so the send never rewrites the number and the opt-out check looks at this very chat.
  assert.deepEqual(w.sent, [{ tenantId: "t1", to: CHAT.remoteJid, key: { id: "3EB0ABC", remoteJid: CHAT.remoteJid, fromMe: false }, emoji: "👍" }]);
  assert.deepEqual(w.saved, [{ tenantId: "t1", chatId: "chat-1", remoteJid: CHAT.remoteJid, keyId: "REACT-KEY-1", targetKeyId: "3EB0ABC", emoji: "👍" }]);
});

test("another business gets 404 and nothing is sent: the chat is looked up WITH the business of the session", async () => {
  const w = fakeWorld();
  const out = await reactToMessage(w.deps, { ...input, tenantId: "t2" });
  assert.deepEqual(out, { ok: false, status: 404, code: "whatsapp_chat_not_found" });
  assert.deepEqual(w.sent, []);
  assert.ok(w.reads.every((r) => r.includes(":t2:")), "every read carried the tenant of the session");
});

test("a message of ANOTHER chat of the same business gets 404", async () => {
  const w = fakeWorld({ messages: [{ ...MSG, chatId: "chat-2" }] });
  const out = await reactToMessage(w.deps, input);
  assert.deepEqual(out, { ok: false, status: 404, code: "whatsapp_chat_not_found" });
  assert.deepEqual(w.sent, []);
});

test("a message of another business with the same id gets 404", async () => {
  const w = fakeWorld({ messages: [{ ...MSG, tenantId: "t2" }] });
  assert.equal((await reactToMessage(w.deps, input)).ok, false);
  assert.deepEqual(w.sent, []);
});

test("a missing business in the session never reads or sends anything", async () => {
  const w = fakeWorld();
  const out = await reactToMessage(w.deps, { ...input, tenantId: "" });
  assert.equal(out.ok, false);
  assert.deepEqual(w.reads, []);
  assert.deepEqual(w.sent, []);
});

test("an emoji outside the six, or no emoji field, is refused before anything is read", async () => {
  for (const emoji of ["🔥", "hola", "👍👍", undefined, null, 5]) {
    const w = fakeWorld();
    const out = await reactToMessage(w.deps, { ...input, emoji });
    assert.deepEqual(out, { ok: false, status: 400, code: "whatsapp_invalid_body" }, String(emoji));
    assert.deepEqual(w.reads, []);
    assert.deepEqual(w.sent, []);
  }
});

test("removing a reaction sends an empty emoji and saves the removal", async () => {
  const w = fakeWorld();
  const out = await reactToMessage(w.deps, { ...input, emoji: "" });
  assert.deepEqual(out, { ok: true, emoji: "" });
  assert.equal((w.sent[0] as { emoji: string }).emoji, "");
  assert.equal((w.saved[0] as { emoji: string }).emoji, "");
});

test("a patient who asked not to receive messages: 409, with its own code, and nothing is saved", async () => {
  const w = fakeWorld({ send: { success: false, reason: "opted_out", messageId: null } });
  const out = await reactToMessage(w.deps, input);
  assert.deepEqual(out, { ok: false, status: 409, code: "whatsapp_chat_opted_out" });
  assert.deepEqual(w.saved, [], "the pill does not stay");
});

test("any other failure of the send: 502, a generic code, nothing saved", async () => {
  for (const reason of ["unavailable", "held", "invalid_number", "anything"]) {
    const w = fakeWorld({ send: { success: false, reason, messageId: null } });
    const out = await reactToMessage(w.deps, input);
    assert.deepEqual(out, { ok: false, status: 502, code: "whatsapp_react_failed" }, reason);
    assert.deepEqual(w.saved, []);
  }
});

test("a message with no real WhatsApp id (bot- without its real key, out-, owner-) is refused and nothing is sent", async () => {
  for (const keyId of ["bot-1766400000", "out-77", "owner-1766400000"]) {
    const w = fakeWorld({ messages: [{ ...MSG, keyId, fromMe: true }] });
    const out = await reactToMessage(w.deps, input);
    assert.deepEqual(out, { ok: false, status: 422, code: "whatsapp_react_unavailable" }, keyId);
    assert.deepEqual(w.sent, []);
  }
});

test("a bot reply whose real key was noted is reactable, with that key and fromMe true", async () => {
  const w = fakeWorld({ messages: [{ ...MSG, keyId: "bot-1766400000", waKeyId: "REAL9", fromMe: true }] });
  const out = await reactToMessage(w.deps, input);
  assert.equal(out.ok, true);
  assert.deepEqual((w.sent[0] as { key: unknown }).key, { id: "REAL9", remoteJid: CHAT.remoteJid, fromMe: true });
  assert.equal((w.saved[0] as { targetKeyId: string }).targetKeyId, "REAL9");
});

test("a reaction row is never reacted to", async () => {
  const w = fakeWorld({ messages: [{ ...MSG, type: "reaction" }] });
  assert.deepEqual(await reactToMessage(w.deps, input), { ok: false, status: 422, code: "whatsapp_react_unavailable" });
});

test("a chat stored under a hidden-number id (@lid) is not reacted to: no send, an explicit refusal", async () => {
  const lid: Chat = { id: "chat-lid", tenantId: "t1", remoteJid: "9876543210@lid" };
  const w = fakeWorld({ chats: [lid], messages: [{ ...MSG, chatId: "chat-lid" }] });
  const out = await reactToMessage(w.deps, { ...input, chatId: "chat-lid" });
  assert.deepEqual(out, { ok: false, status: 422, code: "whatsapp_react_unavailable" });
  assert.deepEqual(w.sent, []);
});

test("a send that returns no id still saves the reaction, under a made-up key (the echo then shows the same person's newest)", async () => {
  const w = fakeWorld({ send: { success: true, messageId: null } });
  assert.equal((await reactToMessage(w.deps, input)).ok, true);
  assert.equal((w.saved[0] as { keyId: string }).keyId, "react-fallback-1");
});

test("if saving fails after the reaction left, the answer is still success: the echo will bring the row", async () => {
  const w = fakeWorld({ saveFails: true });
  const out = await reactToMessage(w.deps, input);
  assert.deepEqual(out, { ok: true, emoji: "👍" });
});

test("the route checks the permission, takes the business from the session, and never answers with provider data", () => {
  const route = read("src/app/api/apps/whatsapp/chats/[id]/react/route.ts");
  assert.match(route, /requirePermission\("whatsapp\.chats"\)/);
  assert.match(route, /const \{ tenantId \} = access;/);
  assert.match(route, /params\.id/);
  assert.match(route, /reactToMessage\(realReactDeps/);
  assert.match(route, /apiError\(result\.code, result\.status\)/);
  assert.doesNotMatch(route, /tenantId:\s*body|body\??\.tenantId|searchParams/, "the business never comes from the request");
  assert.doesNotMatch(route, /error\.message|\.stack/, "no internal detail in the answer");
});

test("the real wiring filters every read by business and chat, and sends through the messaging service only", () => {
  const data = read("src/lib/chat-react-data.ts");
  assert.match(data, /whatsAppChat\.findFirst\(\{\s*where: \{ id: chatId, tenantId \}/);
  assert.match(data, /whatsAppMessage\.findFirst\(\{\s*where: \{ id: messageId, chatId, tenantId \}/);
  assert.match(data, /sendWhatsAppReaction/);
  assert.doesNotMatch(data, /evolution-adapter|sendText|fetch\(/, "never straight to the connection");
  // The saved row is the business's own reaction: no chat summary, no bot pause.
  assert.doesNotMatch(data, /lastMessage|botEnabled|botPausedReason/);
  assert.match(data, /type: REACTION_MESSAGE_TYPE/);
  assert.match(data, /fromMe: true/);
});

test("the panel's reaction never pauses the bot: sync reads a reaction as not written by a person", () => {
  const sync = read("src/app/api/internal/whatsapp/sync/route.ts");
  assert.match(sync, /const ownerWroteToContact = fromMe && !isBotRecord && !isEcho && !isReaction;/);
});
