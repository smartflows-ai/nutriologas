// tests/chat-react-rules.test.ts
// Ticket #250, commit 5b (rule 7): what the panel may react to, and with what. Pure rules.
// Run with: npx tsx --test tests/chat-react-rules.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { REACTION_EMOJIS, isReactableChatJid, parseReactionEmoji, reactableKeyOf, reactionLineOf } from "../src/lib/chat-react-rules";

test("the panel offers exactly six reactions", () => {
  assert.deepEqual([...REACTION_EMOJIS], ["👍", "❤️", "😂", "😮", "😢", "🙏"]);
});

test("an emoji of the list is accepted, with or without the heart's variation selector", () => {
  assert.equal(parseReactionEmoji("👍"), "👍");
  assert.equal(parseReactionEmoji("🙏"), "🙏");
  assert.equal(parseReactionEmoji("❤️"), "❤️");
  assert.equal(parseReactionEmoji("\u2764"), "❤️", "a heart sent without the selector is the same heart, stored in its canonical form");
});

test("an empty text means: remove my reaction", () => {
  assert.equal(parseReactionEmoji(""), "");
});

test("anything else is refused: another emoji, text, several emojis, a number, nothing", () => {
  for (const bad of ["🔥", "hola", "👍👍", "👍 ", " 👍", "<script>", 5, null, undefined, {}, []]) {
    assert.equal(parseReactionEmoji(bad as never), null, `refused: ${String(bad)}`);
  }
});

test("a message with a real WhatsApp id can be reacted to, and the id is that one", () => {
  assert.equal(reactableKeyOf({ keyId: "3EB0ABC123", type: "text" }), "3EB0ABC123");
});

test("a bot reply is reactable only through its real key (waKeyId), never through the bot- key", () => {
  assert.equal(reactableKeyOf({ keyId: "bot-1766400000", waKeyId: "REAL9", type: "text" }), "REAL9");
  assert.equal(reactableKeyOf({ keyId: "bot-1766400000", waKeyId: null, type: "text" }), null);
});

test("messages the app made up (out-, owner-, local-) have no real id and are not reactable", () => {
  for (const keyId of ["out-123", "owner-1766400000", "local-1-abc", ""]) {
    assert.equal(reactableKeyOf({ keyId, type: "text" }), null, keyId);
  }
  assert.equal(reactableKeyOf({ keyId: "out-1", waKeyId: "REAL2", type: "text" }), "REAL2", "unless the real key was noted");
});

test("a reaction is never reacted to", () => {
  assert.equal(reactableKeyOf({ keyId: "3EB0ABC", type: "reaction" }), null);
});

test("only a chat stored under a phone JID can be reacted to; a hidden-number chat cannot", () => {
  assert.equal(isReactableChatJid("5215550001111@s.whatsapp.net"), true);
  assert.equal(isReactableChatJid("9876543210@lid"), false);
  assert.equal(isReactableChatJid("120363000@g.us"), false);
  assert.equal(isReactableChatJid(""), false);
  assert.equal(isReactableChatJid(null), false);
});

test("the line stored for a reaction of the panel reads like the ones the sync stores", () => {
  assert.equal(reactionLineOf("👍"), "Reacción 👍");
  assert.equal(reactionLineOf(""), "Reacción eliminada");
});
