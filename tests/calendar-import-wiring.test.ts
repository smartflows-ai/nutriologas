// tests/calendar-import-wiring.test.ts
// Ticket #189 part 1: every path that can write to the business's calendar consults the import rule, and the
// readers hide the event of an imported visit. These paths run against the database, so this test reads the source
// (no network, no database), like the other wiring tests. The pure rules are proven in calendar-import-rule.test.ts.
// Run with: npx tsx --test tests/calendar-import-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(__dirname, "..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

// The body of one exported function: from its signature to the next top-level `export`.
function fnBody(source: string, name: string): string {
  const start = source.search(new RegExp(`export async function ${name}\\b`));
  assert.ok(start >= 0, `function ${name} not found`);
  const next = source.slice(start + 1).search(/\nexport /);
  return next < 0 ? source.slice(start) : source.slice(start, start + 1 + next);
}

const SYNC = read("src/lib/calendar-sync.ts");
const SERVICE = read("src/lib/appointments-service.ts");
const PANEL_SERVICE = read("src/lib/appointments-panel-service.ts");

test("calendar-sync: create, update and delete refuse an imported visit before any token or call", () => {
  for (const name of ["syncCalendarCreate", "syncCalendarUpdate", "syncCalendarDelete"]) {
    const body = fnBody(SYNC, name);
    const guard = body.search(/isImported\(/);
    const token = body.search(/getAppToken\(|getConnectedProvider\(/);
    assert.ok(guard > 0, `${name} has no import guard`);
    assert.ok(guard < token, `${name} looks up a token before the import guard`);
  }
});

test("calendar-sync: every write target says where the visit came from (the type forces each caller)", () => {
  assert.match(SYNC, /export interface SyncTarget extends CalendarLink \{\s*readonly bookingChannel: string \| null;/);
  assert.match(SYNC, /export async function syncCalendarUpdate\(\s*tenantId: string,\s*link: SyncTarget,/);
  assert.match(SYNC, /export async function syncCalendarDelete\(tenantId: string, link: SyncTarget\)/);
  assert.match(SYNC, /bookingChannel: string \| null;\s*\}/);
});

test("create: an imported visit links its existing event and never creates one", () => {
  const body = fnBody(SERVICE, "createAppointment");
  assert.match(body, /linkedEvent/);
  assert.match(body, /isImported\(/);
  assert.match(SERVICE, /bookingChannel\?: "WHATSAPP" \| "WEB" \| "PANEL" \| "IMPORT" \| null;/);
  assert.match(SERVICE, /reminderSentAt\?: Date \| null;/);
});

// Changed by plan importadas-mover-google, P12 (owner, 2026-12-18): cancelling an imported visit now deletes or paints
// its event per the business's setting, always with sendUpdates=none (its guests belong to the business). "No vino"
// never touches it. The rules are proven in calendar-cancel-paint.test.ts and calendar-cancel-sync.test.ts.
test("cancel, no-show and auto-release go through the cancel setting; an imported delete never tells the guests", () => {
  const core = read("src/lib/calendar-cancel-sync-core.ts");
  assert.match(core, /await deps\.deleteGoogleEvent\(token, visit\.externalEventId, "none"\);/);
  assert.match(core, /if \(action\.kind === "delete" && !imported\) \{\s*if \(await deps\.deleteNativeEvent\(/);
  assert.match(SERVICE, /await cancelCalendarEvent\(tenantId, appointment, status\);/);
  assert.doesNotMatch(SERVICE, /removeMirrorEvent/);
  assert.match(read("src/lib/reminder-actions.ts"), /await cancelCalendarEvent\(\s*visit\.tenantId,[\s\S]*?"CANCELLED",\s*\);/);
});

test("delete: an imported visit is hidden but keeps its link (re-import says 'already there')", () => {
  const body = fnBody(SERVICE, "softDeleteAppointment");
  assert.match(body, /linkClearOnDelete\(appointment\)/);
  assert.doesNotMatch(body, /externalProvider: null, externalEventId: null/);
});

test("restore: an imported visit does not clash with its own event and gets no new event", () => {
  const body = fnBody(SERVICE, "restoreAppointment");
  assert.match(body, /externalEventId: visit\.externalEventId/);
  const guard = body.search(/isImported\(visit\)/);
  assert.ok(guard > 0 && guard < body.search(/syncCalendarCreate\(/), "restore must stop before creating an event");
});

test("replace (modality, email, reopen): an imported visit is refused before its link is cleared", () => {
  const body = fnBody(PANEL_SERVICE, "replaceCalendarEvent");
  const guard = body.search(/isImported\(visit\)/);
  assert.ok(guard > 0 && guard < body.search(/syncCalendarDelete\(/));
});

test("stuck events clean-up never deletes the event of an imported visit, and keeps visits with no channel", () => {
  const route = read("src/app/api/internal/reminders/run/route.ts");
  assert.match(route, /status: "CANCELLED",\s*externalEventId: \{ not: null \},\s*deletedAt: null,/);
  assert.match(route, /\.\.\.NOT_IMPORTED,\s*\},/);
  assert.match(route, /bookingChannel: true/);
  // And the rule itself skips one even if the query returned it (owner, 2026-12-19).
  assert.match(read("src/lib/calendar-cancel-sweeper.ts"), /if \(isImported\(visit\) \|\| !visit\.externalEventId\) continue;/);
});

test("panel route: moving or cancelling still tells the patient, whatever the channel (owner, 29-nov)", () => {
  const route = read("src/app/api/appointments/[id]/route.ts");
  assert.match(route, /await notifyMovedFromPanel\(params\.id, tenantId\)/);
  assert.match(route, /notifyCancelledFromPanel\(params\.id, tenantId\)/);
  assert.doesNotMatch(route, /isImported|IMPORT_CHANNEL|"IMPORT"/);
});

test("busy times: the bot and the panel do not see an imported visit's event twice", () => {
  assert.match(SYNC, /hiddenImportEvents\(/);
  assert.match(SYNC, /importLinksFor\(/);
});

test("agenda list and calendar view hide only the exact double; any other imported event shows", () => {
  const external = read("src/lib/external-calendar.ts");
  const view = read("src/app/api/calendar/events/route.ts");
  for (const source of [external, view]) {
    assert.match(source, /importLinksFor\(/);
    assert.match(source, /hiddenImportEvents\(/);
    assert.match(source, /linkedImportEvents\(/);
  }
  // The drift mark rides on the agenda list items for part 2.
  assert.match(external, /driftedImportEvents\(/);
  // An event an imported visit links but does not double holds its hour: never dropped as "already listed".
  assert.match(external, /if \(item\.importLinked\) return true;/);
  assert.match(view, /linkedShown\.has\(key\) \|\| !linked\.has\(key\)/);
});

test("import links include every status and the deleted visits (marked for the soft-delete guard)", () => {
  const data = read("src/lib/calendar-import-data.ts");
  assert.match(data, /\/\/ soft-delete: includes deleted/);
  assert.match(data, /bookingChannel: IMPORT_CHANNEL/);
  // The rule needs to know if the visit is live: status and deletedAt are read, never filtered.
  assert.match(data, /status: true/);
  assert.match(data, /deletedAt: true/);
  assert.doesNotMatch(data, /where: \{[^}]*(status|deletedAt)/);
});

test("new customers: Newy AI keeps its own rule (imported-only people left out); the dashboard uses the counted rule", () => {
  const ai = read("src/lib/ai/execute-tool.ts");
  assert.match(ai, /const newCustomers = await prisma\.user\.count\(\{ where: newCustomersWhere\(tenantId, /);
  assert.match(ai, /const totalCustomers = await prisma\.user\.count\(\{ where: \{ tenantId, role: "CUSTOMER" \} \}\)/);
  const dashboard = read("src/lib/dashboard/data.ts");
  assert.match(dashboard, /const newCustomers = await prisma\.user\.count\(\{ where: newCustomerWhere\(tenantId, period\) \}\)/);
  assert.match(dashboard, /const totalCustomers = await prisma\.user\.count\(\{ where: countedCustomer\(tenantId\) \}\)/);
});

test("consent: the business-declared source exists", () => {
  assert.match(read("src/lib/wa-consent.ts"), /\| "BUSINESS_IMPORT"/);
});

test("create: inside the day lock, an event some visit already links is refused (two imports at once make one visit)", () => {
  const body = fnBody(SERVICE, "createAppointment");
  const lock = body.search(/lockDay\(/);
  const guard = body.search(/soft-delete: includes deleted \(an event already linked/);
  const insert = body.search(/tx\.appointment\.create\(/);
  assert.ok(lock > 0 && guard > lock && guard < insert, "the linked-event check must run inside the lock, before the insert");
  assert.match(SERVICE, /\| \{ ok: false; reason: "slot_unavailable" \| "already_imported"; conflict\?: SlotConflict \}/);
});

// ── Plan importadas-mover-google, part 1 v14 (owner, 2026-12-19): a move reaches the event, only its time ──────────

test("move: the panel edit sends an imported visit through the move path, before any rebuild of the event", () => {
  const core = read("src/lib/panel-appointments-core.ts");
  const start = core.indexOf("async function syncEditedEvent(");
  const body = core.slice(start, core.indexOf("\n}\n", start));
  const guard = body.search(/if \(isImported\(after\)\) \{/);
  assert.ok(guard > 0, "syncEditedEvent has no import branch");
  assert.ok(guard < body.search(/deps\.moveImportedEvent\(/), "the import branch must call the move path");
  assert.ok(body.search(/deps\.moveImportedEvent\(/) < body.search(/deps\.updateEvent\(/), "an imported visit must stop before updateEvent");
  assert.ok(body.search(/deps\.moveImportedEvent\(/) < body.search(/deps\.replaceEvent\(/), "an imported visit must stop before replaceEvent");
  assert.match(read("src/lib/panel-appointments.ts"), /moveImportedEvent: async \(tenantId, before, after\) => \{\s+const moved = await moveImportedEvent\(tenantId, before, after\);/);
});

test("move: the bot reschedule sends an imported visit through the same move path, never syncCalendarUpdate", () => {
  const body = fnBody(SERVICE, "rescheduleAppointment");
  assert.match(body, /if \(isImported\(appointment\)\) \{\s*(\/\/[^\n]*\n\s*)*await moveImportedEvent\(input\.tenantId, appointment,/);
  assert.match(body, /\} else \{\s*await syncCalendarUpdate\(/);
  // The bot route passes the whole stored row (with createdAt and appointmentDate) as the visit before the move.
  assert.match(read("src/app/api/internal/bot/reschedule/route.ts"), /rescheduleAppointment\(\{\s*tenantId: bot\.tenantId,\s*appointment,/);
});

test("move: only start and end, on the primary calendar, with sendUpdates=none; the event is read first", () => {
  const sync = read("src/lib/calendar-import-move-sync.ts");
  assert.match(sync, /readEvent: getCalendarEvent,/);
  assert.match(sync, /patchCalendarEvent\(\s*token,\s*eventId,\s*\{\s*start: \{ dateTime: range\.start\.toISOString\(\), timeZone \},\s*end: \{ dateTime: range\.end\.toISOString\(\), timeZone \},\s*\},\s*sendUpdates,\s*\)/);
  // An imported event's guests belong to the business: "none" unless a visit made in the app asks otherwise (#245, D5).
  assert.match(sync, /patchTimes: async \(token, eventId, range, sendUpdates = "none"\)/);
  assert.match(read("src/lib/calendar-import-move.ts"), /await deps\.patchTimes\(token, eventId, \{ start, end: new Date\(start\.getTime\(\) \+ \w+\.durationMinutes \* MINUTE_MS\) \}\);/);
  const code = sync.replace(/\/\/[^\n]*/g, "");
  assert.doesNotMatch(code, /colorId|summary|description|attendees|extendedProperties/);
  assert.match(sync, /where: \{ id: visitId, tenantId: id, deletedAt: null \}/);
  // Both Google helpers address the primary calendar.
  assert.match(read("src/lib/google-calendar.ts"), /const eventUrl = \(eventId: string\) => `https:\/\/www\.googleapis\.com\/calendar\/v3\/calendars\/primary\/events\//);
});

test("move: the agenda labels an event left at another time, and the panel tells a change made there", () => {
  const external = read("src/lib/external-calendar.ts");
  assert.match(external, /const mismatched = mismatchedImportEvents\("GOOGLE", events, links\);/);
  // #225: the mark also carries the visit id and the real end, for the two fixes (tests/import-mismatch.test.ts).
  assert.match(external, /mismatched\.has\(key\) \? mismatchFieldsOf\(_event, visitIdByEvent\.get\(item\.externalEventId\)\) : \{\}/);
  assert.match(external, /importMismatch: true as const/);
  const card = read("src/components/admin/appointments/VisitParts.tsx");
  assert.match(card, /if \(isExternal && appt\.importMismatch\) \{/);
  assert.match(card, /label: t\.agenda\.importMismatch, hint: t\.agenda\.importMismatchHint/);
  // The list shows it as a chip, the calendar's panel with its explanation (#225).
  assert.match(read("src/components/admin/appointments/AppointmentCard.tsx"), /<VisitBadges appt=\{appt\} locale=\{locale\} warnings \/>/);
  assert.match(read("src/components/admin/appointments/calendar/VisitDetail.tsx"), /const warnings = useVisitWarnings\(appt\);/);
  const page = read("src/app/admin/citas/page.tsx");
  assert.match(page, /const notice = calendarNoticeOf\(calendarSynced, note\);/);
  assert.match(page, /t\.agenda\.toastCalendarChangedThere/);
  assert.match(read("src/components/admin/appointments/useAppointmentForm.ts"), /data\.calendarNote === "calendar_changed"/);
});
