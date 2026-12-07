// tests/wa-media-wiring.test.ts
// Ticket #182: the routes and the job call the media rules at the right place, scoped to the session's business,
// and never send anything. Reads the source (no database), like tests/booking-limit-wiring.test.ts.
// Run with: npx tsx --test tests/wa-media-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const file = (rel: string): string => path.join(__dirname, "..", rel);
const read = (rel: string): string => (existsSync(file(rel)) ? readFileSync(file(rel), "utf8") : "");

const LINK = read("src/app/api/apps/whatsapp/media/[id]/route.ts");
const HIDE = read("src/app/api/apps/whatsapp/media/[id]/hide/route.ts");
const RESTORE = read("src/app/api/apps/whatsapp/media/[id]/restore/route.ts");
const MESSAGES = read("src/app/api/apps/whatsapp/messages/route.ts");
const CHAT = read("src/app/api/apps/whatsapp/chats/[id]/route.ts");
const SYNC = read("src/app/api/internal/whatsapp/sync/route.ts");
const RUN = read("src/app/api/internal/reminders/run/route.ts");
const BOT_MEDIA = read("src/app/api/internal/bot/media/route.ts");
const NEXT_CONFIG = read("next.config.mjs");
const DATA = read("src/lib/wa-media-data.ts");
const SUMMARY = read("src/lib/wa-media-summary.ts");

test("the link route needs the chats permission and loads the file with the session's business", () => {
  assert.match(LINK, /requirePermission\("whatsapp\.chats"\)/);
  assert.match(LINK, /findMediaForTenant\(tenantId, /);
  assert.match(LINK, /decideMediaLink\(/);
  assert.match(LINK, /serverMediaStore\(\)/);
  assert.doesNotMatch(LINK, /searchParams\.get\("(name|filename|type)"\)/, "the download name never comes from the browser");
  assert.match(LINK, /no-store/, "a link is never cached");
});

test("hide and restore need the chats permission and write the trail with the session's user and role", () => {
  for (const route of [HIDE, RESTORE]) {
    assert.match(route, /requirePermission\("whatsapp\.chats"\)/);
    assert.match(route, /setMediaHidden\(tenantId, /);
    assert.match(route, /session\.user\.id/);
    assert.match(route, /role/);
  }
  assert.match(HIDE, /setMediaHidden\([^)]*true\)/);
  assert.match(RESTORE, /setMediaHidden\([^)]*false\)/);
  assert.match(DATA, /whatsAppMediaTrail\.create/);
});

test("the messages of a chat carry the summary of their file, sizes as numbers", () => {
  assert.match(MESSAGES, /mediaSummariesFor\(tenantId, /);
  assert.match(SUMMARY, /Number\(row\.sizeBytes\)/);
  assert.match(DATA, /summaryOf\(row, now\)/);
});

test("deleting a chat marks its files for destruction in the same transaction, before the chat is gone", () => {
  const mark = CHAT.indexOf("destructionRequestForChat(");
  const remove = CHAT.indexOf("whatsAppChat.delete(");
  assert.ok(mark > 0 && remove > 0 && mark < remove);
  assert.match(CHAT, /\$transaction\(/);
});

test("#213: sync notes the file for any business, only when the store is configured, and a media failure never breaks the sync", () => {
  assert.match(SYNC, /if \(stored && mediaStoreConfigured\(\)\) \{/);
  assert.match(SYNC, /noteMediaFromSync\(/);
  assert.match(SYNC, /noteMediaFromSync\([\s\S]*?\.catch\(/);
});

test("the 15-minute job runs the media purge in its own error block, after the reminders", () => {
  assert.match(RUN, /runMediaPurge\(/);
  const block = RUN.slice(RUN.indexOf("async function runMediaChecks"));
  assert.match(block, /try \{[\s\S]*runMediaPurge[\s\S]*\} catch/);
});

test("#213: the bot's media answer adds the storage line for any business only when the store is configured", () => {
  assert.match(BOT_MEDIA, /mediaReplyText\(bot\.messageLanguage, bot\.tenantName, \{ storesFiles: mediaStoreConfigured\(\), privacyUrl: bot\.privacyUrl \}\)/);
});

test("the page policy lets images, audio and video load from the store origin, read from the server variable", () => {
  assert.match(NEXT_CONFIG, /process\.env\.WA_MEDIA_STORE_ENDPOINT/);
  assert.match(NEXT_CONFIG, /withMediaStore\("img-src /);
  assert.match(NEXT_CONFIG, /withMediaStore\("media-src /);
  assert.match(NEXT_CONFIG, /url\.origin/, "only scheme, host and port, never a path or a key");
});

test("no media file of the app calls a send route or the bot", () => {
  for (const source of [LINK, HIDE, RESTORE, DATA]) {
    assert.doesNotMatch(source, /sendWhatsAppMessage|sendOutbound|bot\/media|whatsapp\/send/);
  }
});

test("#213: the panel reads the files of any business, always with the chats permission and the session's business", () => {
  assert.match(MESSAGES, /const media = await mediaSummariesFor\(tenantId, /);
  for (const route of [LINK, HIDE, RESTORE]) {
    assert.match(route, /requirePermission\("whatsapp\.chats"\)/);
    assert.match(route, /(findMediaForTenant|setMediaHidden)\(tenantId, params\.id/);
    assert.match(route, /whatsapp_media_not_found/);
  }
});

// ── #213: no list of businesses anywhere ────────────────────────────────────

/** Built from parts so this file does not name them itself. */
const LIST_NAMES = ["WA_MEDIA_" + "ENABLED_TENANTS", "media" + "EnabledFor", "isMedia" + "EnabledFor", "media" + "EnabledTenantIds", "enabled" + "TenantIds"];
const THIS_FILE = path.join("tests", "wa-media-wiring.test.ts");

function filesUnder(rel: string): string[] {
  const full = file(rel);
  if (!existsSync(full)) return [];
  if (statSync(full).isFile()) return [rel];
  return readdirSync(full).flatMap((name) => filesUnder(path.join(rel, name)));
}

test("#213: nobody reads the list of businesses: not the code, the tests, the rules, the status or the code maps", () => {
  const scanned = ["src", "tests", ".claude/rules", "docs/STATUS.md", "docs/CODEMAPS"].flatMap(filesUnder).filter((rel) => rel !== THIS_FILE);
  assert.ok(scanned.length > 100, "the scan reads the tree");
  const found = scanned.flatMap((rel) => {
    const source = readFileSync(file(rel), "utf8");
    return LIST_NAMES.filter((name) => source.includes(name)).map((name) => `${rel}: ${name}`);
  });
  assert.deepEqual(found, []);
});

// ── #182 production round: the file is fetched at arrival and by the 15-minute round (plan v9-v11) ──

const ORIGIN = read("src/lib/wa-media-origin.ts");

test("sync tries the download right after noting the file, only when the store is configured, and never breaks", () => {
  const gate = SYNC.indexOf("mediaStoreConfigured()");
  const note = SYNC.indexOf("noteMediaFromSync(");
  const fetchNow = SYNC.indexOf("fetchMediaAtArrival(");
  assert.ok(gate > 0 && gate < note && note < fetchNow, "store gate, then the row, then the attempt");
  assert.match(SYNC, /fetchMediaAtArrival\([\s\S]*?\.catch\(/);
});

test("the attempt at arrival takes only light files, inside ONE deadline that covers the whole attempt", () => {
  const block = DATA.slice(DATA.indexOf("export async function fetchMediaAtArrival"));
  assert.match(block, /maxBytes: INLINE_MAX_BYTES/);
  assert.match(block, /AbortSignal\.timeout\(INLINE_DEADLINE_MS\)/);
  assert.match(block, /Promise\.race\(/, "sync answers by the deadline even if a write ignores the signal");
});

test("the 15-minute job passes the real origin and the run's own clock to the round", () => {
  assert.match(RUN, /const startedAt = Date\.now\(\)/);
  assert.match(RUN, /runMediaPurge\(mediaPurgeDeps\(serverMediaOrigin\(\)\), now, runClockFrom\(startedAt\)\)/);
});

test("#213: the retries list the rows of every business (an internal job: each row is fetched with its own business)", () => {
  assert.match(DATA, /export async function listRetryable\(now: Date, idleMs: number, limit: number\): Promise<string\[\]>/);
  const block = DATA.slice(DATA.indexOf("export async function listRetryable"), DATA.indexOf("export function mediaPurgeDeps"));
  assert.doesNotMatch(block, /tenantId: \{ in:/);
});

test("the origin is built from the row's business only: its own line and key, read from its own row", () => {
  assert.match(ORIGIN, /where: \{ tenantId_provider: \{ tenantId, provider: "WHATSAPP" \} \}/);
  assert.doesNotMatch(ORIGIN, /process\.env\.WA_MEDIA/);
  assert.doesNotMatch(ORIGIN, /sendText|sendWhatsAppMessage|setWebhook|logoutInstance|deleteInstance/, "the origin only reads");
});

test("the attempt at arrival runs LAST: every write of the chat's state and the loop guard come before it", () => {
  const fetchNow = SYNC.indexOf("fetchMediaAtArrival(mediaId)");
  assert.ok(fetchNow > 0);
  for (const before of ['botPausedReason: "owner_reply"', "resolvePatch()", "shouldRespond = false"]) {
    const at = SYNC.indexOf(before);
    assert.ok(at > 0 && at < fetchNow, `${before} comes before the download`);
  }
  assert.ok(fetchNow < SYNC.indexOf("return Response.json({ success: true"), "then sync answers");
});

test("the retries list only rows idle since the cutoff the round computes", () => {
  const block = DATA.slice(DATA.indexOf("export async function listRetryable"));
  assert.match(block, /updatedAt: \{ lte: retryCutoff\(now, idleMs\) \}/);
});

test("the round's store has its own timeout for removals too, not only uploads", () => {
  const block = DATA.slice(DATA.indexOf("export function mediaPurgeDeps"));
  assert.match(block, /withStoreTimeouts\(serverMediaStore\(\), STORE_TIMEOUT_MS\)/);
});
