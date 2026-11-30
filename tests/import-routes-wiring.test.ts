// tests/import-routes-wiring.test.ts
// Ticket #201: the import routes guard access before anything else, take the business from the session, answer
// "not there" when the import is off, and only ever READ the main calendar. They run against the database and the
// calendar, so this test reads the source (no network, no database).
// Run with: npx tsx --test tests/import-routes-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(__dirname, "..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

const EVENTS = read("src/app/api/admin/import/events/route.ts");
const IMPORT = read("src/app/api/admin/import/route.ts");
const DATA = read("src/lib/appointment-import-data.ts");
const CORE = read("src/lib/appointment-import.ts");

for (const [name, source] of [["events", EVENTS], ["import", IMPORT]] as const) {
  test(`${name} route: the permission is checked first, then the switch, then the rate limit`, () => {
    const guard = source.search(/requirePermission\("appointments\.import"\)/);
    const off = source.search(/if \(!tenant\) return apiError\("import_unavailable", 404\)/);
    const limit = source.search(/rateLimited\(/);
    assert.ok(guard > 0 && off > guard && limit > off, name);
  });

  test(`${name} route: the business comes from the session, never from the request`, () => {
    assert.match(source, /const \{ tenantId, session \} = access;/);
    assert.doesNotMatch(source, /searchParams\.get\("tenant|body\.tenantId|parsed\.data\.tenantId/);
  });

  test(`${name} route: errors carry a code, never a provider name or the error text`, () => {
    assert.doesNotMatch(source, /error\.message|Google|googleapis/);
    assert.match(source, /apiError\("internal_error", 500\)/);
  });
}

test("import route: the request is checked with the shared schema before any work", () => {
  const parse = IMPORT.search(/importRequestSchema\.safeParse/);
  const run = IMPORT.search(/runImport\(/);
  assert.ok(parse > 0 && parse < run);
  assert.match(IMPORT, /if \(!parsed\.success\) return apiError\("validation_failed", 400\)/);
});

test("calendar: only the main calendar is read, and only with GET (no method, no body)", () => {
  for (const source of [EVENTS, DATA]) {
    assert.doesNotMatch(source, /method:/);
    assert.doesNotMatch(source, /listGoogleCalendarEvents/);
    assert.doesNotMatch(source, /calendarId: "(?!primary")/);
  }
  assert.match(DATA, /\/calendars\/primary\/events\/\$\{encodeURIComponent\(eventId\)\}/);
});

test("data: every query is limited by the business; the linked-event read marks that it sees deleted visits", () => {
  const queries = DATA.match(/prisma\.\w+\.(findMany|findFirst|findUnique|upsert)\(\{\s*where: \{[^}]*\}/g) ?? [];
  assert.ok(queries.length >= 4);
  for (const q of queries) assert.match(q, /tenantId|id: tenantId|tenantId_email/, q);
  assert.match(DATA, /\/\/ soft-delete: includes deleted/);
});

test("core: an imported visit is created through the one booking service, unchecked and linked", () => {
  assert.match(DATA, /create: \(input\) => createAppointment\(input\)/);
  assert.match(CORE, /checkConflicts: false/);
  assert.match(CORE, /bookingChannel: IMPORT_CHANNEL/);
  assert.match(CORE, /linkedEvent: \{ externalProvider: "GOOGLE", externalEventId: event\.id \}/);
  assert.doesNotMatch(CORE, /sendWhatsApp|enqueue|notify/);
});

test("data: the account found for a phone is used only when it is a placeholder; otherwise the row fails", () => {
  assert.match(DATA, /select: \{ id: true, role: true, passwordHash: true \}/);
  assert.match(DATA, /if \(!isPlaceholderAccount\(user\)\) throw new Error\(/);
});

test("events route: the dates come from the request and are checked with the shared range rule before any read", () => {
  const rule = EVENTS.search(/resolveImportRange\(\{/);
  const refuse = EVENTS.search(/if \(!range\.ok\) return apiError\(range\.error, 400\);/);
  const read = EVENTS.search(/fetchEventPages\(/);
  assert.ok(rule > 0 && refuse > rule && read > refuse);
  assert.match(EVENTS, /zone: tenant\.timeZone/);
  assert.doesNotMatch(EVENTS, /importWindow|IMPORT_WINDOW_DAYS/);
});
