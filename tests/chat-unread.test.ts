// tests/chat-unread.test.ts
// New-message count per chat (plan importadas-mover-google, W2; owner, 2026-12-19): one count per chat for the team;
// only a customer's new written message adds; a person's reply (not the bot, not the app) clears it, like WhatsApp.
// Run with: npx tsx --test tests/chat-unread.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { mayMarkRead, unreadBadgeText, unreadChange, unreadDividerIndex } from "../src/lib/chat-unread";

test("a customer's new written message adds one", () => {
  assert.equal(unreadChange({ fromMe: false, isReaction: false, isNew: true, personWrote: false }), "increment");
});

test("a repeated message, a reaction, the bot or the app add nothing", () => {
  assert.equal(unreadChange({ fromMe: false, isReaction: false, isNew: false, personWrote: false }), "none");
  assert.equal(unreadChange({ fromMe: false, isReaction: true, isNew: true, personWrote: false }), "none");
  assert.equal(unreadChange({ fromMe: true, isReaction: false, isNew: true, personWrote: false }), "none");
});

test("a reply written by a person of the business clears the count (Q23)", () => {
  assert.equal(unreadChange({ fromMe: true, isReaction: false, isNew: true, personWrote: true }), "reset");
});

test("badge: nothing at 0, the number, 99+ above 99", () => {
  assert.equal(unreadBadgeText(0), "");
  assert.equal(unreadBadgeText(5), "5");
  assert.equal(unreadBadgeText(99), "99");
  assert.equal(unreadBadgeText(150), "99+");
});

test("divider: above the first of the last N customer messages; none at 0; top when fewer are loaded", () => {
  const msgs = [{ fromMe: false }, { fromMe: true }, { fromMe: false }, { fromMe: true }, { fromMe: false }];
  assert.equal(unreadDividerIndex(msgs, 0), -1);
  assert.equal(unreadDividerIndex(msgs, 1), 4);
  assert.equal(unreadDividerIndex(msgs, 2), 2);
  assert.equal(unreadDividerIndex(msgs, 9), 0);
  assert.equal(unreadDividerIndex([], 3), -1);
});

test("divider: a customer's reaction is not a message, so it never moves the line", () => {
  const msgs = [{ fromMe: false }, { fromMe: false }, { fromMe: false, type: "reaction" }];
  assert.equal(unreadDividerIndex(msgs, 1), 1);
  assert.equal(unreadDividerIndex(msgs, 2), 0);
});

test("a chat is marked read only while the page is visible and focused", () => {
  assert.equal(mayMarkRead({ visibility: "visible", focused: true }), true);
  assert.equal(mayMarkRead({ visibility: "hidden", focused: true }), false);
  assert.equal(mayMarkRead({ visibility: "visible", focused: false }), false);
});
