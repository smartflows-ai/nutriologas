// The visit phone's chat link is wired the way the rule needs it (#245 D10): the permission is checked on the server,
// every read is filtered by the business, the connection is the stored status, and the destination is decided before
// the click. Reads the source, no database.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const route = read("src/app/api/appointments/route.ts");
const data = read("src/lib/visit-chat-link-data.ts");
const parts = read("src/components/admin/appointments/VisitParts.tsx");

test("the agenda read asks for the chats once, with the server-side permission, and puts the id on each visit", () => {
  assert.match(route, /chatIdsForVisits\(\s*tenantId,\s*can\(role, "whatsapp\.chats"\),/);
  assert.equal((route.match(/chatIdsForVisits\(/g) ?? []).length, 1);
  assert.match(route, /waChatId: chatIdForPhone\(a\.customerPhone, chatIds\)/);
});

test("the chat read is filtered by the business, leaves out a line that is not connected and never calls WhatsApp", () => {
  assert.match(data, /if \(!tenantId \|\| !canSeeChats\) return none/);
  assert.match(data, /whatsAppChat\.findMany\(\{\s*where: \{ tenantId, remoteJid: \{ in: jids \} \}/);
  assert.match(data, /tenantId_provider: \{ tenantId, provider: "WHATSAPP" \}/);
  assert.match(data, /waStatus === WHATSAPP_CONNECTED/);
  assert.doesNotMatch(data, /fetch\(|evolution|EVOLUTION/i);
});

test("the phone link goes to the app's chat only when the visit carries the chat id, else WhatsApp Web, in a new tab", () => {
  assert.match(parts, /appt\.waChatId \? `\/admin\/whatsapp\?chat=\$\{encodeURIComponent\(appt\.waChatId\)\}` : `https:\/\/wa\.me\//);
  assert.match(parts, /target="_blank"\s+rel="noopener noreferrer"\s+aria-label=\{fill\(appt\.waChatId \? t\.agenda\.phoneLink\.chat : t\.agenda\.phoneLink\.web/);
});

test("the link names its destination in both languages, and each name still contains the number shown", () => {
  for (const file of ["src/i18n/es.ts", "src/i18n/en.ts"]) {
    const text = read(file);
    const block = text.match(/phoneLink: \{\s*chat: "([^"]+)",\s*web: "([^"]+)",\s*\}/);
    assert.ok(block, `${file} has agenda.phoneLink`);
    assert.match(block![1], /\{phone\}/);
    assert.match(block![2], /\{phone\}/);
    assert.notEqual(block![1], block![2]);
  }
  assert.match(read("src/i18n/types.ts"), /phoneLink: \{ chat: string; web: string \}/);
});
