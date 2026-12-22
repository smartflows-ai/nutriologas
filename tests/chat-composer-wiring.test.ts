// Guards the WhatsApp composer: the input never locks while a message is sent (the focus must stay in it),
// a message appears at once with its state, a failed send stays in its bubble (no dialog), and unsent
// bubbles are kept per chat and shown by the chat that owns them.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
// The screen is split in pieces (ticket #250): the page keeps the data and the sending, the pieces draw.
const page = read("src/app/admin/whatsapp/page.tsx");
const composer = read("src/components/admin/whatsapp/Composer.tsx");
const bubble = read("src/components/admin/whatsapp/ChatBubble.tsx");
const messageList = read("src/components/admin/whatsapp/MessageList.tsx");

test("the composer is never disabled while a message is sent", () => {
  assert.equal(/disabled=\{sending/.test(page + composer), false);
});

test("focus returns to the composer after a send", () => {
  assert.ok(page.includes("composerRef.current?.focus()"));
  assert.ok(composer.includes("ref={composerRef}"));
});

test("a message shows at once with a sending state and is removed when the server answers", () => {
  assert.ok(page.includes('sendState: "sending"'));
  assert.ok(page.includes("setUnsentMessages(prev => prev.filter(m => m.id !== tempId));"));
});

test("a failed send stays in its bubble and opens no dialog", () => {
  const deliver = page.slice(page.indexOf("const deliverMessage"), page.indexOf("const sendMessage"));
  assert.ok(deliver.includes('sendState: "failed"'));
  assert.equal(deliver.includes("showError("), false);
});

test("a failed send keeps its reason, shown as a tooltip on the retry", () => {
  const deliver = page.slice(page.indexOf("const deliverMessage"), page.indexOf("const sendMessage"));
  assert.ok(deliver.includes("translateApiError(t, error?.message)"));
  assert.ok(deliver.includes("failReason"));
  assert.ok(bubble.includes("title={msg.failReason}"));
});

test("a failed message can be retried from its bubble", () => {
  assert.ok(bubble.includes("t.crm.whatsapp.sendFailed"));
  assert.ok(page.includes("deliverMessage(selectedChat.id, msg.content, msg.id)"));
});

test("unsent bubbles are kept apart from the server list, so a chat switch does not drop them", () => {
  assert.ok(page.includes("const [unsentMessages, setUnsentMessages]"));
  assert.ok(page.includes("visibleMessages(messages, unsentMessages, selectedChatId ?? \"\")"));
  assert.ok(messageList.includes("shownMessages.map((msg, i) =>"));
});

test("a late reply for another chat does not overwrite the open chat", () => {
  assert.ok(page.includes("if (openChatIdRef.current === chatId) setMessages(data.messages || []);"));
});
