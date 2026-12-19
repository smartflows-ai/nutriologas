// tests/calendar-cancel-wiring.test.ts
// The cancel setting (plan importadas-mover-google, P12) reaches every reader of the business's calendar: the busy
// lookup of the bot and the panel, the agenda list and the calendar view. These paths run against the database and
// Google, so this test reads the source (no network, no database), like the other wiring tests. The pure rules are
// proven in calendar-cancel-rule.test.ts and calendar-cancel-mode.test.ts.
// Run with: npx tsx --test tests/calendar-cancel-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(__dirname, "..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

const SYNC = read("src/lib/calendar-sync.ts");
const EXTERNAL = read("src/lib/external-calendar.ts");
const VIEW = read("src/app/api/calendar/events/route.ts");
const SETTINGS = read("src/app/api/apps/calendar/settings/route.ts");
const PREVIEW = read("src/app/api/apps/calendar/settings/preview/route.ts");
const DATA = read("src/lib/calendar-cancel-data.ts");

test("busy lookup: a freed Google event does not hold its hour", () => {
  assert.match(SYNC, /const freed = await freedOrNone\(tenantId, events\);/);
  assert.match(SYNC, /if \(hidden\.has\(linkKey\("GOOGLE", e\.id\)\) \|\| freed\.has\(e\.id\)\) return \[\];/);
});

test("busy lookup: when the visits cannot be read, nothing is freed (the safe side)", () => {
  const body = SYNC.slice(SYNC.indexOf("async function freedOrNone"), SYNC.indexOf("async function fetchExternalBusy"));
  assert.match(body, /catch \(err\) \{[\s\S]*return new Set\(\);/);
});

test("agenda list and calendar view apply the same marks", () => {
  for (const [name, source] of [["external-calendar", EXTERNAL], ["calendar view", VIEW]] as const) {
    assert.match(source, /agendaCancelMarks\(\s*await cancelSettingFor\(tenantId\)/, name);
    assert.match(source, /marks\.freedByState\.has\(/, name);
    assert.match(source, /marks\.paintedCancelled\.has\(/, name);
    assert.match(source, /onPrimary: isPrimaryCalendar\(item\._calendarId, primaryCalEmail\)/, name);
  }
});

test("the visits read for the rule are this business's and not deleted", () => {
  assert.match(DATA, /where: \{ tenantId, externalProvider: provider, externalEventId: \{ in: ids \}, deletedAt: null \}/);
  assert.match(DATA, /where: \{ tenantId_provider: \{ tenantId, provider: "GOOGLE" \} \}/);
});

test("settings routes: admin only, tenant from the session, the write scoped by tenant", () => {
  for (const source of [SETTINGS, PREVIEW]) {
    assert.match(source, /cancelSettingsAccess\(await getServerSession\(authOptions\)\)/);
    assert.doesNotMatch(source, /searchParams\.get\("tenantId"\)|body\.tenantId/);
  }
  assert.match(SETTINGS, /updateMany\(\{\s*where: \{ id: connection\.id, tenantId: access\.tenantId, provider: "GOOGLE" \}/);
});

test("reopen runs the cancel setting's undo before any new event", () => {
  const core = read("src/lib/panel-appointments-core.ts");
  const body = core.slice(core.indexOf("export async function reopenCore"));
  const undo = body.search(/await deps\.reopenEvent\(tenantId, visit\)/);
  assert.ok(undo > 0 && undo < body.search(/deps\.replaceEvent\(/), "reopenEvent must run before replaceEvent");
  assert.match(read("src/lib/panel-appointments.ts"), /reopenEvent: async \(tenantId, visit\) => \{\s*const outcome = await reopenCalendarEvent\(tenantId, visit\);/);
});
