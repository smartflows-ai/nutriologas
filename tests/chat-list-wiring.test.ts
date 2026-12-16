// tests/chat-list-wiring.test.ts
// The WhatsApp chat list screen must use the search and the page rule, not its own copy of them.
// Run with: npx tsx --test tests/chat-list-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const page = readFileSync(join(process.cwd(), "src/app/admin/whatsapp/page.tsx"), "utf8").replace(/\r\n/g, "\n");

test("the list imports the search and the page rule from chat-list-view", () => {
  assert.match(page, /from "@\/lib\/chat-list-view"/);
  assert.match(page, /matchesChatQuery\(chat, chatQuery\)/);
  assert.match(page, /listedChats\.slice\(0, visibleChatCount\)/);
});

test("the next page is added when the list reaches its end", () => {
  assert.match(page, /onScroll=/);
  assert.match(page, /setVisibleChatCount\(\(n\) => nextVisibleCount\(n, listedChats\.length\)\)/);
});

test("the search field is labelled and its texts come from i18n", () => {
  assert.match(page, /aria-label=\{t\.crm\.whatsapp\.searchChats\}/);
  assert.match(page, /t\.crm\.whatsapp\.noChatsMatch/);
});
