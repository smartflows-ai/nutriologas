// What the chat shows: the server list plus this chat's unsent bubbles (sending or failed).
// Unsent bubbles are kept per chat, so they survive a switch to another chat and back.
import test from "node:test";
import assert from "node:assert/strict";
import { visibleMessages, uniqueById, type ChatBubble } from "../src/lib/chat-pending-messages";

test("a chat with nothing unsent shows the server list", () => {
  const server: ChatBubble[] = [{ id: "m1", content: "hola" }, { id: "m2", content: "buenas" }];
  assert.deepEqual(visibleMessages(server, [], "c1"), server);
});

test("a bubble still sending in this chat is shown after the server list", () => {
  const server: ChatBubble[] = [{ id: "m1", content: "hola" }];
  const unsent: ChatBubble[] = [{ id: "local-1", content: "nuevo", chatId: "c1", sendState: "sending" }];
  assert.deepEqual(visibleMessages(server, unsent, "c1").map(m => m.id), ["m1", "local-1"]);
});

test("a failed bubble stays visible so the owner can retry it", () => {
  const unsent: ChatBubble[] = [{ id: "local-2", content: "no llegó", chatId: "c1", sendState: "failed" }];
  assert.equal(visibleMessages([], unsent, "c1")[0].sendState, "failed");
});

test("a failed bubble of another chat is not shown here, but it is not lost", () => {
  const unsent: ChatBubble[] = [{ id: "local-3", content: "otro chat", chatId: "c2", sendState: "failed" }];
  assert.deepEqual(visibleMessages([], unsent, "c1"), []);
  assert.equal(visibleMessages([], unsent, "c2").length, 1);
});

test("a message the server already returned is shown once", () => {
  const list: ChatBubble[] = [
    { id: "m9", content: "enviado" },
    { id: "m9", content: "enviado" },
  ];
  assert.deepEqual(uniqueById(list).map(m => m.id), ["m9"]);
});

test("bubbles without an id are never merged away", () => {
  const list: ChatBubble[] = [{ id: undefined, content: "a" }, { id: undefined, content: "b" }];
  assert.equal(uniqueById(list).length, 2);
});
