// tests/chat-list-wiring.test.ts
// The WhatsApp chat list screen must use the search and the page rule, not its own copy of them.
// Run with: npx tsx --test tests/chat-list-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
// The list is its own piece since ticket #250; the page still decides which chats are listed.
const page = read("src/app/admin/whatsapp/page.tsx");
const list = read("src/components/admin/whatsapp/ChatList.tsx");

test("the list imports the search and the page rule from chat-list-view", () => {
  assert.match(page, /from "@\/lib\/chat-list-view"/);
  assert.match(list, /from "@\/lib\/chat-list-view"/);
  assert.match(page, /matchesChatQuery\(chat, chatQuery\)/);
  assert.match(list, /listedChats\.slice\(0, visibleChatCount\)/);
});

test("the next page is added when the list reaches its end", () => {
  assert.match(list, /onScroll=/);
  assert.match(list, /setVisibleChatCount\(\(n\) => nextVisibleCount\(n, listedChats\.length\)\)/);
});

test("the search field is labelled and its texts come from i18n", () => {
  assert.match(list, /aria-label=\{t\.crm\.whatsapp\.searchChats\}/);
  assert.match(list, /t\.crm\.whatsapp\.noChatsMatch/);
});
