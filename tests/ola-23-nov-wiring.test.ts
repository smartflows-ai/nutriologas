// tests/ola-23-nov-wiring.test.ts
// Reads the source (no database) to check the routes use the shared rules of the 23-nov wave
// (tickets #128, #127, #74, #129 and the readable text on the primary color). Run with:
// npx tsx --test tests/ola-23-nov-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string): string => readFileSync(path.join(__dirname, "..", rel), "utf8").replace(/\r\n/g, "\n");

test("bot/context shows the patient through contextPatientView, so a name without a surname is asked (#128)", () => {
  const src = read("src/app/api/internal/bot/context/route.ts");
  assert.match(src, /patient: patientForAgent\(known, /);
  assert.match(src, /contextPatientView\(known, new Date\(\), zone\)/);
  assert.doesNotMatch(src, /name: known\.name/);
  // #247: the age is optional and asked once (a new patient only), whatever the minors policy.
  assert.match(src, /\.\.\.intakeNeeds\(known\)/);
});

test("saving a new zone that shifts booked visits needs the owner's confirmation, on the server (#127)", () => {
  const src = read("src/app/api/tenants/business/route.ts");
  assert.match(src, /confirmZoneShift: z\.boolean\(\)\.optional\(\)/);
  assert.match(src, /parsed\.data\.confirmZoneShift !== true/);
  assert.match(src, /loadZoneShift\(tenantId, zone\.timeZone\)/);
  assert.match(src, /apiErrorWith\("time_zone_shift_unconfirmed", 409/);
});

test("the zone impact reads only future active visits of the session's business (#127)", () => {
  const data = read("src/lib/time-zone-change-data.ts");
  assert.match(data, /deletedAt: null/);
  assert.match(data, /status: \{ in: \["PENDING", "CONFIRMED"\] \}/);
  assert.match(data, /appointmentDate: \{ gt: now \}/);
  for (const rel of ["src/app/api/tenants/business/time-zone-impact/route.ts", "src/app/api/tenants/business/time-zone-check/route.ts"]) {
    const route = read(rel);
    assert.match(route, /session\.user\.role !== "ADMIN"/, rel);
    assert.match(route, /session\.user\.tenantId/, rel);
  }
});

test("/admin/negocio shows the shifted visits and sends the owner's confirmation (#127)", () => {
  const page = read("src/app/admin/negocio/page.tsx");
  assert.match(page, /useZoneShift\(savedTimeZone, timeZone\)/);
  assert.match(page, /<TimeZoneShiftReview /);
  assert.match(page, /<TimeZoneMismatchNotice/);
  assert.match(page, /confirmZoneShift: zoneShiftConfirmed/);
});

test("every confirmation the customer gets carries the place of an in person visit (#74)", () => {
  const confirm = read("src/app/api/internal/bot/confirm/route.ts");
  assert.match(confirm, /withLocation\(body, inPerson, tenant \? placeTextOf\(tenant\) : null, language\)/);
  assert.match(confirm, /\.\.\.TENANT_PLACE_SELECT/);
  for (const rel of ["src/app/api/apps/whatsapp/confirmations/[id]/route.ts", "src/app/api/appointments/[id]/route.ts"]) {
    const src = read(rel);
    assert.match(src, /\.\.\.TENANT_PLACE_SELECT/, rel);
    assert.match(src, /locationText: placeTextOf\(/, rel);
  }
  const actions = read("src/lib/reminder-actions.ts");
  assert.match(actions, /locationText: placeTextOf\(row\.tenant\)/);
});

test("two periods after a tag are checked on save, not at send time (#74)", () => {
  const card = read("src/components/admin/whatsapp/messages/MessageEditor.tsx");
  assert.match(card, /saveIssues\(trimmed, piece\.kind\)/);
  assert.doesNotMatch(card, /templateIssues\(/);
  assert.match(read("src/lib/customer-text-validation.ts"), /validatePunctuation\(text\)/);
  assert.match(read("src/app/api/tenants/reminders/route.ts"), /firstCustomerTextProblem\(data\)/);
  assert.doesNotMatch(read("src/lib/reminder-messages.ts"), /punctuationIssues|saveIssues/);
});

test("bot/help checks a person_requested call against the chat before pausing the bot (#129)", () => {
  const src = read("src/lib/help-handler.ts");
  const check = src.indexOf("personRequestAllowed(reason, lines)");
  const pause = src.indexOf("if (pausesBot(reason))");
  assert.ok(check > 0 && pause > check, "the check runs before the pause");
  assert.match(src, /where: \{ tenantId: bot\.tenantId, chatId: \{ in: chats\.map\(\(chat\) => chat\.id\) \} \}/);
  assert.match(src, /reason: "not_requested"/);
});

test("the optional email of /agendar has no required mark (#116 follow-up)", async () => {
  const { es } = await import("../src/i18n/es");
  const { en } = await import("../src/i18n/en");
  assert.doesNotMatch(es.booking.email, /\*/);
  assert.doesNotMatch(en.booking.email, /\*/);
  assert.match(read("src/components/shop/BookingFlow.tsx"), /\{t\.booking\.email\}\{" "\}/);
});

test("no screen puts fixed white text on the business primary color (readable --on-primary instead)", async () => {
  const { execSync } = await import("node:child_process");
  const hits = execSync("grep -rn 'bg-primary' src || true", { cwd: path.join(__dirname, ".."), encoding: "utf8" })
    .split("\n")
    .filter((line) => /(?<![:\w/-])bg-primary(?![\w/-])/.test(line) && /(?<![:\w/[-])text-white(?![\w/-])/.test(line))
    .filter((line) => !line.startsWith("src/lib/theme-vars.ts"));
  assert.deepEqual(hits, []);
});

test("no screen puts fixed white text on bg-[var(--color-primary)] (same rule, arbitrary-value form)", async () => {
  const { execSync } = await import("node:child_process");
  const hits = execSync("grep -rnF 'bg-[var(--color-primary)]' src || true", { cwd: path.join(__dirname, ".."), encoding: "utf8" })
    .split("\n")
    .filter((line) => /(?<![:\w/[-])text-white(?![\w/-])/.test(line))
    .filter((line) => !line.startsWith("src/lib/theme-vars.ts"));
  assert.deepEqual(hits, []);
});
