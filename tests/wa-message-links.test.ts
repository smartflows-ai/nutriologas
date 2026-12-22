// tests/wa-message-links.test.ts
// Ticket #250, commit 4: what a WhatsApp message says about OTHER messages. A quote (the message it answers) and a
// reaction (the message it is stuck to). Bodies are made up; the phone numbers are fictitious 555 numbers.
// Run with: npx tsx --test tests/wa-message-links.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { echoPatchOf, messageLinksOf, QUOTE_PREVIEW_MAX } from "../src/lib/wa-message-links";

const CHAT = "5215550001111@s.whatsapp.net";
const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

test("a text with no quote links to nothing", () => {
  const links = messageLinksOf({ conversation: "Hola" }, null, CHAT);
  assert.deepEqual(links, { quotedKeyId: null, quotedPreview: null, quotedFromMe: null, reactionToKeyId: null });
});

test("a quote inside extendedTextMessage gives the quoted id, a short text and the author side", () => {
  const message = {
    extendedTextMessage: {
      text: "Sí, ahí estaré",
      contextInfo: {
        stanzaId: "ABC123",
        participant: "5215559990000@s.whatsapp.net",
        quotedMessage: { conversation: "Su cita es mañana a las 10" },
      },
    },
  };
  const links = messageLinksOf(message, null, CHAT);
  assert.equal(links.quotedKeyId, "ABC123");
  assert.equal(links.quotedPreview, "Su cita es mañana a las 10");
  assert.equal(links.quotedFromMe, true, "the author is another number than the contact: the business");
  assert.equal(links.reactionToKeyId, null);
});

test("a quote whose author is the contact says so, even when the number has the 52 or the 521 prefix", () => {
  const message = {
    extendedTextMessage: {
      text: "Gracias",
      contextInfo: { stanzaId: "K1", participant: "525550001111@s.whatsapp.net", quotedMessage: { conversation: "Hola" } },
    },
  };
  assert.equal(messageLinksOf(message, null, CHAT).quotedFromMe, false);
});

test("a quote read from data.contextInfo, outside the message, works the same", () => {
  const outer = { stanzaId: "OUT9", participant: CHAT, quotedMessage: { conversation: "Texto original" } };
  const links = messageLinksOf({ conversation: "Respuesta" }, outer, CHAT);
  assert.equal(links.quotedKeyId, "OUT9");
  assert.equal(links.quotedPreview, "Texto original");
  assert.equal(links.quotedFromMe, false);
});

test("when both places carry a quote, the one inside the message wins", () => {
  const message = { extendedTextMessage: { text: "x", contextInfo: { stanzaId: "IN", quotedMessage: { conversation: "dentro" } } } };
  const links = messageLinksOf(message, { stanzaId: "OUT", quotedMessage: { conversation: "fuera" } }, CHAT);
  assert.equal(links.quotedKeyId, "IN");
  assert.equal(links.quotedPreview, "dentro");
});

test("a quote with no quoted body keeps the id and no preview", () => {
  const message = { extendedTextMessage: { text: "ok", contextInfo: { stanzaId: "S1" } } };
  const links = messageLinksOf(message, null, CHAT);
  assert.equal(links.quotedKeyId, "S1");
  assert.equal(links.quotedPreview, null);
});

test("a quoted photo shows its caption, and a quoted file with no caption shows its marker", () => {
  const withCaption = { extendedTextMessage: { text: "a", contextInfo: { stanzaId: "P1", quotedMessage: { imageMessage: { caption: "Su receta" } } } } };
  assert.equal(messageLinksOf(withCaption, null, CHAT).quotedPreview, "Su receta");
  const bare = { extendedTextMessage: { text: "a", contextInfo: { stanzaId: "P2", quotedMessage: { audioMessage: {} } } } };
  assert.equal(messageLinksOf(bare, null, CHAT).quotedPreview, "[Audio]");
});

test("the preview is cut at 200 characters and keeps its line breaks", () => {
  const long = `${"a".repeat(150)}\n${"b".repeat(150)}`;
  const message = { extendedTextMessage: { text: "r", contextInfo: { stanzaId: "L1", quotedMessage: { conversation: long } } } };
  const preview = messageLinksOf(message, null, CHAT).quotedPreview ?? "";
  assert.equal(QUOTE_PREVIEW_MAX, 200);
  assert.equal(preview.length, 200);
  assert.ok(preview.includes("\n"));
});

test("an author that cannot be compared (a hidden-number id) is unknown, never guessed", () => {
  const message = { extendedTextMessage: { text: "r", contextInfo: { stanzaId: "Q", participant: "9876543210@lid", quotedMessage: { conversation: "x" } } } };
  assert.equal(messageLinksOf(message, null, CHAT).quotedFromMe, null);
  const noParticipant = { extendedTextMessage: { text: "r", contextInfo: { stanzaId: "Q", quotedMessage: { conversation: "x" } } } };
  assert.equal(messageLinksOf(noParticipant, null, CHAT).quotedFromMe, null);
});

test("a reaction points to the message in its key", () => {
  const message = { reactionMessage: { key: { id: "TARGET1", fromMe: true, remoteJid: CHAT }, text: "👍" } };
  const links = messageLinksOf(message, null, CHAT);
  assert.equal(links.reactionToKeyId, "TARGET1");
  assert.equal(links.quotedKeyId, null);
});

test("a removed reaction (empty text) still points to its message", () => {
  const message = { reactionMessage: { key: { id: "TARGET1" }, text: "" } };
  assert.equal(messageLinksOf(message, null, CHAT).reactionToKeyId, "TARGET1");
});

test("a reaction with no key links to nothing", () => {
  assert.equal(messageLinksOf({ reactionMessage: { text: "👍" } }, null, CHAT).reactionToKeyId, null);
});

test("a quote inside a wrapper (disappearing messages) is still read", () => {
  const message = {
    ephemeralMessage: { message: { extendedTextMessage: { text: "r", contextInfo: { stanzaId: "E1", quotedMessage: { conversation: "uno" } } } } },
  };
  assert.equal(messageLinksOf(message, null, CHAT).quotedKeyId, "E1");
});

test("anything that is not an object is read as no links", () => {
  for (const bad of [null, undefined, "x", 5, []]) {
    assert.deepEqual(messageLinksOf(bad as never, bad as never, CHAT), { quotedKeyId: null, quotedPreview: null, quotedFromMe: null, reactionToKeyId: null });
  }
});

test("the bot echo notes the real key on the bot's own row, once", () => {
  assert.deepEqual(echoPatchOf({ waKeyId: null }, "REAL1"), { waKeyId: "REAL1" });
  assert.equal(echoPatchOf({ waKeyId: "REAL1" }, "REAL1"), null, "already noted");
  assert.equal(echoPatchOf({ waKeyId: "OLD" }, "REAL2"), null, "the first real key stays");
  assert.equal(echoPatchOf({ waKeyId: null }, ""), null, "no key, nothing to note");
});

test("whatsapp/sync reads both places, saves the links, and notes the echo key without a second row", () => {
  const sync = read("src/app/api/internal/whatsapp/sync/route.ts");
  assert.match(sync, /messageLinksOf\(data\.message, data\.contextInfo, remoteJid\)/);
  for (const field of ["quotedKeyId", "quotedPreview", "quotedFromMe", "reactionToKeyId"]) {
    assert.match(sync, new RegExp(`${field}: links\\.${field}`), `${field} is stored`);
  }
  assert.match(sync, /echoPatchOf\(botRecord, keyId\)/);
  assert.match(sync, /whatsAppMessage\.update\(\{ where: \{ id: botRecord\.id \}/);
  // The echo is still recognised and dropped: no new row is created for it.
  assert.match(sync, /isEcho = !!alreadyStored \|\| !!botRecord/);
});

test("the schema and the SQL carry the five new nullable columns, with no default", () => {
  const schema = read("prisma/schema.prisma");
  const model = schema.slice(schema.indexOf("model WhatsAppMessage"), schema.indexOf('@@map("whatsapp_messages")'));
  for (const column of ["quotedKeyId", "quotedPreview", "quotedFromMe", "reactionToKeyId", "waKeyId"]) {
    assert.match(model, new RegExp(`${column}\\s+(String|Boolean)\\?[^\\n]*\\n`), `${column} is optional in the model`);
    assert.doesNotMatch(model, new RegExp(`${column}[^\\n]*@default`), `${column} has no default`);
  }
  const up = read("prisma/sql/46-message-quote-reaction/up.sql");
  const down = read("prisma/sql/46-message-quote-reaction/down.sql");
  assert.match(up, /SET LOCAL lock_timeout/);
  const upCode = up.replace(/^--.*$/gm, ""); // the comments say "no default" and "no index"
  assert.doesNotMatch(upCode, /NOT NULL|DEFAULT/i, "additive: no rewrite of the table");
  assert.doesNotMatch(upCode, /CREATE (UNIQUE )?INDEX/i, "no index: reactions are grouped in memory over the loaded messages");
  assert.match(up, /ADD COLUMN\s+"quotedPreview" VARCHAR\(200\)/);
  for (const column of ["quotedKeyId", "quotedPreview", "quotedFromMe", "reactionToKeyId", "waKeyId"]) {
    assert.match(up, new RegExp(`ADD COLUMN\\s+"${column}"`), `up adds ${column}`);
    assert.match(down, new RegExp(`DROP COLUMN\\s+"${column}"`), `down drops ${column}`);
  }
  assert.doesNotMatch(up + down, /whatsapp_bot_memory/i);
});

test("GET messages returns every column of the message, the new ones included", () => {
  const route = read("src/app/api/apps/whatsapp/messages/route.ts");
  assert.match(route, /\.\.\.message,/);
  assert.doesNotMatch(route, /select:\s*\{/, "no narrow select that would drop the new fields");
});
