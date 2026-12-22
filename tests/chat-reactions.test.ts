// tests/chat-reactions.test.ts
// Ticket #250, commit 5 (rules 2, 3 and 4): reactions stuck to their message, and quotes with their author. Pure rules
// over the loaded messages. Texts are made up; no phone numbers.
// Run with: npx tsx --test tests/chat-reactions.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { groupChatMessages, quoteViewOf, reactionEmojiOf, type ChatMsg } from "../src/lib/chat-reactions";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

let clock = 0;
function text(id: string, fromMe: boolean, extra: Partial<ChatMsg> = {}): ChatMsg {
  clock += 1;
  return { id, keyId: id.toUpperCase(), type: "text", content: `texto ${id}`, fromMe, timestamp: new Date(2026, 11, 22, 10, clock).toISOString(), ...extra };
}
function reaction(id: string, fromMe: boolean, to: string | null, content: string, extra: Partial<ChatMsg> = {}): ChatMsg {
  clock += 1;
  return { id, keyId: id.toUpperCase(), type: "reaction", content, fromMe, reactionToKeyId: to, timestamp: new Date(2026, 11, 22, 10, clock).toISOString(), ...extra };
}

test("the emoji of a reaction line: the emoji itself, and nothing for a removed reaction", () => {
  assert.equal(reactionEmojiOf("Reacción 👍"), "👍");
  assert.equal(reactionEmojiOf("Reacción ❤️"), "❤️");
  assert.equal(reactionEmojiOf("Reacción eliminada"), "");
  assert.equal(reactionEmojiOf(""), "");
  assert.equal(reactionEmojiOf(undefined), "");
});

test("a reaction to a loaded message becomes a pill on it and leaves the list", () => {
  const a = text("a", false);
  const r = reaction("r1", true, "A", "Reacción 👍");
  const view = groupChatMessages([a, r]);
  assert.deepEqual(view.rows.map((m) => m.id), ["a"]);
  assert.deepEqual(view.pillsOf("a"), [{ emoji: "👍", count: 1, mine: true }]);
});

test("a reaction finds its message by the real WhatsApp key of a bot reply (waKeyId)", () => {
  const bot = text("b", true, { keyId: "bot-123", waKeyId: "REAL9" });
  const r = reaction("r1", false, "REAL9", "Reacción 🙏");
  const view = groupChatMessages([bot, r]);
  assert.deepEqual(view.rows.map((m) => m.id), ["b"]);
  assert.deepEqual(view.pillsOf("b"), [{ emoji: "🙏", count: 1, mine: false }]);
});

test("each person has ONE reaction per message: the newest replaces the older", () => {
  const a = text("a", false);
  const first = reaction("r1", true, "A", "Reacción 👍");
  const second = reaction("r2", true, "A", "Reacción ❤️");
  const view = groupChatMessages([a, first, second]);
  assert.deepEqual(view.pillsOf("a"), [{ emoji: "❤️", count: 1, mine: true }]);
  assert.deepEqual(view.rows.map((m) => m.id), ["a"], "the older reaction row is not shown either");
});

test("a removed reaction clears the pill, and the row stays out of the list", () => {
  const a = text("a", false);
  const view = groupChatMessages([a, reaction("r1", false, "A", "Reacción 👍"), reaction("r2", false, "A", "Reacción eliminada")]);
  assert.deepEqual(view.pillsOf("a"), []);
  assert.deepEqual(view.rows.map((m) => m.id), ["a"]);
});

test("the newest wins by time, not by the order of the list", () => {
  const a = text("a", false);
  const older = reaction("r1", false, "A", "Reacción 👍", { timestamp: "2026-12-22T10:00:00.000Z" });
  const newer = reaction("r2", false, "A", "Reacción 😮", { timestamp: "2026-12-22T11:00:00.000Z" });
  assert.deepEqual(groupChatMessages([a, newer, older]).pillsOf("a"), [{ emoji: "😮", count: 1, mine: false }]);
});

test("the business and the contact each keep their own reaction, and the same emoji counts twice", () => {
  const a = text("a", false);
  const both = groupChatMessages([a, reaction("r1", false, "A", "Reacción 👍"), reaction("r2", true, "A", "Reacción 👍")]);
  assert.deepEqual(both.pillsOf("a"), [{ emoji: "👍", count: 2, mine: true }]);
  const apart = groupChatMessages([a, reaction("r1", false, "A", "Reacción 👍"), reaction("r2", true, "A", "Reacción ❤️")]);
  assert.deepEqual(apart.pillsOf("a").map((p) => p.emoji).sort(), ["❤️", "👍"].sort());
});

test("one person removing their reaction leaves the other person's", () => {
  const a = text("a", false);
  const view = groupChatMessages([
    a,
    reaction("r1", false, "A", "Reacción 👍"),
    reaction("r2", true, "A", "Reacción 👍"),
    reaction("r3", true, "A", "Reacción eliminada"),
  ]);
  assert.deepEqual(view.pillsOf("a"), [{ emoji: "👍", count: 1, mine: false }]);
});

test("a reaction whose message is not loaded stays as a loose line, as today (rule 3)", () => {
  const a = text("a", false);
  const loose = reaction("r1", false, "NOT-LOADED", "Reacción 👍");
  const view = groupChatMessages([a, loose]);
  assert.deepEqual(view.rows.map((m) => m.id), ["a", "r1"]);
  assert.deepEqual(view.pillsOf("a"), []);
});

test("a reaction saved before the link existed (no target) stays as a loose line", () => {
  const view = groupChatMessages([text("a", false), reaction("r1", false, null, "Reacción 👍")]);
  assert.deepEqual(view.rows.map((m) => m.id), ["a", "r1"]);
});

test("a reaction never attaches to another reaction", () => {
  const view = groupChatMessages([reaction("r1", false, "R2", "Reacción 👍"), reaction("r2", false, "R1", "Reacción 👍")]);
  assert.deepEqual(view.rows.map((m) => m.id), ["r1", "r2"]);
});

test("the input list is not changed", () => {
  const list = [text("a", false), reaction("r1", true, "A", "Reacción 👍")];
  const copy = JSON.stringify(list);
  groupChatMessages(list);
  assert.equal(JSON.stringify(list), copy);
});

test("a message with no reactions has no pills", () => {
  assert.deepEqual(groupChatMessages([text("a", false)]).pillsOf("a"), []);
  assert.deepEqual(groupChatMessages([]).pillsOf("zzz"), []);
});

test("a quote with its original loaded: the author is the original's side, and the original can be reached", () => {
  const original = text("o", true, { content: "Su cita es mañana" });
  const answer = text("a", false, { quotedKeyId: "O", quotedPreview: "Su cita es mañana", quotedFromMe: null });
  const view = quoteViewOf(answer, groupChatMessages([original, answer]).originalOf);
  assert.equal(view?.author, "business");
  assert.equal(view?.original?.id, "o");
  assert.equal(view?.preview, "Su cita es mañana");
});

test("a quote of the contact's own message names the contact", () => {
  const original = text("o", false);
  const answer = text("a", true, { quotedKeyId: "O", quotedPreview: "x" });
  assert.equal(quoteViewOf(answer, groupChatMessages([original, answer]).originalOf)?.author, "contact");
});

test("a quote to a bot reply is found by its real key and counts as the business", () => {
  const bot = text("b", true, { keyId: "bot-1", waKeyId: "REAL1" });
  const answer = text("a", false, { quotedKeyId: "REAL1", quotedPreview: "hola" });
  const view = quoteViewOf(answer, groupChatMessages([bot, answer]).originalOf);
  assert.equal(view?.author, "business");
  assert.equal(view?.original?.id, "b");
});

test("a quote whose original is not loaded keeps its text, has nothing to jump to, and uses the saved author side", () => {
  const answer = text("a", false, { quotedKeyId: "OLD", quotedPreview: "mensaje de hace tres meses", quotedFromMe: true });
  const view = quoteViewOf(answer, groupChatMessages([answer]).originalOf);
  assert.equal(view?.original, null);
  assert.equal(view?.preview, "mensaje de hace tres meses");
  assert.equal(view?.author, "business");
  assert.equal(quoteViewOf({ ...answer, quotedFromMe: false }, groupChatMessages([answer]).originalOf)?.author, "contact");
  assert.equal(quoteViewOf({ ...answer, quotedFromMe: null }, groupChatMessages([answer]).originalOf)?.author, "unknown");
});

test("a message with no quote has no quote view", () => {
  const a = text("a", false);
  assert.equal(quoteViewOf(a, groupChatMessages([a]).originalOf), null);
});

test("the page groups the reactions, passes them down, and the bubble shows pills and the quote box", () => {
  const page = read("src/app/admin/whatsapp/page.tsx");
  assert.match(page, /groupChatMessages\(loadedMessages\)/);
  assert.match(page, /visibleMessages\(messages, unsentMessages, selectedChatId \?\? ""\)/);
  assert.match(page, /dayStartIndexes\(shownMessages, zone\)/, "day labels follow the rows that are shown");
  const list = read("src/components/admin/whatsapp/MessageList.tsx");
  assert.match(list, /data-msg-id=/);
  assert.match(list, /quoteViewOf\(msg, originalOf\)/);
  const bubble = read("src/components/admin/whatsapp/ChatBubble.tsx");
  assert.match(bubble, /<QuoteBox/);
  assert.match(bubble, /<ReactionPills/);
});

test("the quote box and the pills: i18n, theme tokens, no shadow, a labelled jump, free text kept as it is", () => {
  const quote = read("src/components/admin/whatsapp/QuoteBox.tsx");
  const pills = read("src/components/admin/whatsapp/ReactionPills.tsx");
  const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  for (const source of [quote, pills]) {
    assert.doesNotMatch(code(source), /#[0-9a-fA-F]{3,8}\b|\bshadow\b/);
    assert.doesNotMatch(code(source), /\b(?:bg|text|border|ring)-(?:green|emerald|blue|indigo|purple|pink|teal|cyan|sky|violet|rose|orange|yellow|lime)-\d{2,3}\b/);
  }
  assert.match(quote, /PRIMARY_BAR/, "the bar is the business color");
  assert.match(read("src/components/admin/whatsapp/look.ts"), /PRIMARY_BAR =\s*"border-primary /);
  assert.match(quote, /whitespace-pre-wrap/, "the quoted text keeps its line breaks");
  assert.match(quote, /line-clamp-3/);
  assert.match(quote, /<button/);
  assert.match(quote, /onJump/);
  assert.match(pills, /aria-label=/);
  assert.match(pills, /absolute/);
});

test("the texts exist in the types and in both dictionaries", () => {
  const types = read("src/i18n/types.ts");
  const es = read("src/i18n/es.ts");
  const en = read("src/i18n/en.ts");
  for (const key of ["quoteYou", "quoteNoText", "quoteJump", "reactionLabel"]) {
    assert.match(types, new RegExp(`${key}: string`), `${key} in types`);
    assert.match(es, new RegExp(`${key}: "`), `${key} in es`);
    assert.match(en, new RegExp(`${key}: "`), `${key} in en`);
  }
});
