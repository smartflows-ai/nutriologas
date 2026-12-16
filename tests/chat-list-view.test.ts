// tests/chat-list-view.test.ts
// The WhatsApp chat list: a search over the chats already loaded (name or phone), and how many rows the screen shows
// at once (the rest appear as the list is scrolled). Pure: no React, no I/O.
// Run with: npx tsx --test tests/chat-list-view.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { CHAT_PAGE_SIZE, matchesChatQuery, nextVisibleCount } from "../src/lib/chat-list-view";

const chat = (pushName: string | null, remoteJid: string) => ({ pushName, remoteJid });

test("an empty or blank query matches every chat", () => {
  assert.equal(matchesChatQuery(chat("Gabby", "5218180931785@s.whatsapp.net"), ""), true);
  assert.equal(matchesChatQuery(chat("Gabby", "5218180931785@s.whatsapp.net"), "   "), true);
});

test("the name is found whatever the case and the accents", () => {
  const c = chat("Adm. Alejandra Torres", "5215500000001@s.whatsapp.net");
  assert.equal(matchesChatQuery(c, "alejandra"), true);
  assert.equal(matchesChatQuery(c, "TORRES"), true);
  assert.equal(matchesChatQuery(chat("José Pérez", "5215500000002@s.whatsapp.net"), "jose perez"), true);
  assert.equal(matchesChatQuery(c, "gabby"), false);
});

test("a number is found by its digits, as WhatsApp writes it or as people type it", () => {
  const c = chat(null, "5218180931785@s.whatsapp.net");
  assert.equal(matchesChatQuery(c, "8180931"), true);
  assert.equal(matchesChatQuery(c, "818 093 1785"), true);
  assert.equal(matchesChatQuery(c, "+52 1 818 093 1785"), true);
  assert.equal(matchesChatQuery(c, "9999"), false);
});

test("a chat without a name is still found by its number", () => {
  assert.equal(matchesChatQuery(chat("", "5215512345678@s.whatsapp.net"), "1234"), true);
});

test("the query is a plain text match, so regex characters are not special", () => {
  assert.equal(matchesChatQuery(chat("Dr. (Prueba)", "5215500000003@s.whatsapp.net"), "(prueba)"), true);
  assert.equal(matchesChatQuery(chat("Ana", "5215500000004@s.whatsapp.net"), ".*"), false);
});

test("the screen shows one page at a time, and a page is added as the list reaches its end", () => {
  assert.equal(CHAT_PAGE_SIZE, 30);
  assert.equal(nextVisibleCount(30, 100), 60);
  assert.equal(nextVisibleCount(90, 100), 100, "never more than the chats there are");
  assert.equal(nextVisibleCount(10, 4), 4, "fewer chats than one page shows them all");
  assert.equal(nextVisibleCount(0, 0), 0);
});
