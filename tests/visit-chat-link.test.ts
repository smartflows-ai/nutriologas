// A visit's phone opens the patient's chat in the app's WhatsApp panel when it can (#245 D10).
// Pure rule: no database, no WhatsApp. The agenda read loads the chats; this file only decides.
import test from "node:test";
import assert from "node:assert/strict";
import { candidateJidsOf, chatIdsByKey, chatIdForPhone, chatLinkAllowed } from "../src/lib/visit-chat-link";

const MX = "@s.whatsapp.net";

test("a Mexican phone is looked up under both of its WhatsApp forms (52 and 521)", () => {
  const expected = [`525555550101${MX}`, `5215555550101${MX}`];
  assert.deepEqual([...candidateJidsOf(["5555550101"])].sort(), [...expected].sort());
  assert.deepEqual([...candidateJidsOf(["+52 555 555 0101"])].sort(), [...expected].sort());
  assert.deepEqual([...candidateJidsOf(["5215555550101"])].sort(), [...expected].sort());
});

test("other countries are looked up as their digits, and repeated phones are looked up once", () => {
  assert.deepEqual(candidateJidsOf(["+1 555 555 0101", "15555550101", "1 (555) 555-0101"]), [`15555550101${MX}`]);
});

test("an empty or too short phone looks up nothing", () => {
  assert.deepEqual(candidateJidsOf([null, undefined, "", "123", "abc"]), []);
});

test("both forms of a jid land on the same patient key", () => {
  const byKey = chatIdsByKey([
    { id: "c1", remoteJid: `5215555550101${MX}`, updatedAt: "2026-12-01T00:00:00Z" },
    { id: "c2", remoteJid: `525555550102${MX}`, updatedAt: "2026-12-01T00:00:00Z" },
  ]);
  assert.equal(chatIdForPhone("5555550101", byKey), "c1");
  assert.equal(chatIdForPhone("+52 555 555 0101", byKey), "c1");
  assert.equal(chatIdForPhone("525555550102", byKey), "c2");
});

test("two chats for the same phone: the most recently updated one wins, whatever the input order", () => {
  const older = { id: "old", remoteJid: `525555550101${MX}`, updatedAt: "2026-11-01T00:00:00Z" };
  const newer = { id: "new", remoteJid: `5215555550101${MX}`, updatedAt: new Date("2026-12-01T00:00:00Z") };
  assert.equal(chatIdForPhone("5555550101", chatIdsByKey([older, newer])), "new");
  assert.equal(chatIdForPhone("5555550101", chatIdsByKey([newer, older])), "new");
});

test("a tie in time keeps the smaller id, so the answer never depends on the read order", () => {
  const a = { id: "a-chat", remoteJid: `525555550101${MX}`, updatedAt: "2026-12-01T00:00:00Z" };
  const b = { id: "b-chat", remoteJid: `5215555550101${MX}`, updatedAt: "2026-12-01T00:00:00Z" };
  assert.equal(chatIdForPhone("5555550101", chatIdsByKey([b, a])), "a-chat");
  assert.equal(chatIdForPhone("5555550101", chatIdsByKey([a, b])), "a-chat");
});

test("a group, a hidden-number (lid) chat and a jid with no phone never match", () => {
  const byKey = chatIdsByKey([
    { id: "g", remoteJid: "120363000000000000@g.us", updatedAt: "2026-12-01T00:00:00Z" },
    { id: "l", remoteJid: "55555501010000@lid", updatedAt: "2026-12-01T00:00:00Z" },
    { id: "x", remoteJid: "status@broadcast", updatedAt: "2026-12-01T00:00:00Z" },
  ]);
  assert.equal(byKey.size, 0);
});

test("a device suffix on the jid is not part of the number", () => {
  const byKey = chatIdsByKey([{ id: "d", remoteJid: `525555550101:12${MX}`, updatedAt: "2026-12-01T00:00:00Z" }]);
  assert.equal(chatIdForPhone("5555550101", byKey), "d");
});

test("no phone, or a phone with no chat, gives no chat", () => {
  const byKey = chatIdsByKey([{ id: "c1", remoteJid: `525555550101${MX}`, updatedAt: "2026-12-01T00:00:00Z" }]);
  assert.equal(chatIdForPhone(null, byKey), null);
  assert.equal(chatIdForPhone("", byKey), null);
  assert.equal(chatIdForPhone("5555550199", byKey), null);
});

test("the chat link needs both the permission to see chats and a connected WhatsApp", () => {
  assert.equal(chatLinkAllowed({ canSeeChats: true, connected: true }), true);
  assert.equal(chatLinkAllowed({ canSeeChats: false, connected: true }), false);
  assert.equal(chatLinkAllowed({ canSeeChats: true, connected: false }), false);
  assert.equal(chatLinkAllowed({ canSeeChats: false, connected: false }), false);
});
