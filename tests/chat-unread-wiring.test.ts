// tests/chat-unread-wiring.test.ts
// The new-message count reaches every place it must (plan importadas-mover-google, W3). These paths run against the
// database, so this test reads the source, like the other wiring tests. Rules: chat-unread.test.ts.
// Run with: npx tsx --test tests/chat-unread-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (file: string) => readFileSync(path.join(__dirname, "..", file), "utf8");
const SYNC = read("src/app/api/internal/whatsapp/sync/route.ts");
const READ = read("src/app/api/apps/whatsapp/chats/[id]/read/route.ts");
const LIST = read("src/app/api/apps/whatsapp/chats/route.ts");
const PAGE = read("src/app/admin/whatsapp/page.tsx");
const BUBBLE = read("src/components/admin/whatsapp/ChatBubble.tsx");
const HOOK = read("src/components/admin/whatsapp/useChatRead.ts");

test("sync: the message is created and counted in one transaction; a repeat (P2002) counts nothing", () => {
  assert.match(SYNC, /const unread = unreadChange\(\{ fromMe, isReaction, isNew: true, personWrote: ownerWroteToContact \}\);/);
  const tx = SYNC.slice(SYNC.indexOf(".$transaction(async (tx) =>"), SYNC.indexOf(".catch(async (error: unknown)"));
  assert.match(tx, /tx\.whatsAppMessage\.create\(/);
  assert.match(tx, /tx\.whatsAppChat\.update\(\{\s*where: \{ id: chat\.id \},\s*data: \{ unreadCount: unread === "increment" \? \{ increment: 1 \} : 0 \}/);
  assert.doesNotMatch(SYNC, /whatsAppMessage\s*\.upsert\(/);
  // Stored as a reaction at the source, so the panel never reads it from the text.
  assert.match(tx, /type: isReaction \? REACTION_MESSAGE_TYPE : data\.message\?\.imageMessage \? "image" : "text",/);
  const onRepeat = SYNC.slice(SYNC.indexOf(".catch(async (error: unknown)"), SYNC.indexOf("noteMediaFromSync"));
  assert.doesNotMatch(onRepeat, /unreadCount/);
});

test("mark read: this business's chat only, same permission as reading the chats", () => {
  assert.match(READ, /requirePermission\("whatsapp\.chats"\)/);
  assert.match(READ, /findFirst\(\{\s*where: \{ id: params\.id, tenantId \}/);
  assert.match(READ, /updateMany\(\{ where: \{ id: chat\.id, tenantId \}, data: \{ unreadCount: 0 \} \}\)/);
  assert.match(READ, /apiError\("whatsapp_chat_not_found", 404\)/);
});

test("chat list: the count and the last message time in one grouped query, plus the business's zone", () => {
  assert.match(LIST, /unreadCount: true,/);
  assert.match(LIST, /whatsAppMessage\.groupBy\(\{\s*by: \["chatId"\],\s*where: \{ tenantId, chatId: \{ in: chatIds \} \},\s*_max: \{ timestamp: true \},/);
  assert.match(LIST, /timeZone = await getTenantTimeZone\(tenantId\)/);
});

test("panel: read only on a visible, focused page; days and times on the business's clock", () => {
  assert.match(HOOK, /mayMarkRead\(\{ visibility: document\.visibilityState, focused: document\.hasFocus\(\) \}\)/);
  assert.match(HOOK, /addEventListener\("visibilitychange", onReturn\)/);
  assert.match(PAGE, /useChatRead\(selectedChatId, selectedChat\?\.unreadCount \?\? 0, clearUnread\)/);
  assert.match(PAGE, /dayStartIndexes\(shownMessages, zone\)/);
  assert.match(BUBBLE, /timeZone: zone \}\)/);
});
