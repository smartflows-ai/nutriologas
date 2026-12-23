// tests/calendar-repaint-route.test.ts
// Plan colores-cita-espejo, part B (#255): the brush's routes. Only an ADMIN of a business with Google, the tenant from the
// session, no body read, rate limited, and no internal detail in the answers.
// Run with: npx tsx --test tests/calendar-repaint-route.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cancelSettingsAccess } from "../src/lib/calendar-cancel-mode";

const route = readFileSync("src/app/api/apps/calendar/repaint/route.ts", "utf8");
const sync = readFileSync("src/lib/calendar-repaint-sync.ts", "utf8");

test("access: no session or no business is 401, a non-admin is 403, an admin passes with the session's tenant", () => {
  assert.deepEqual(cancelSettingsAccess(null), { ok: false, status: 401 });
  assert.deepEqual(cancelSettingsAccess({ user: { role: "ADMIN" } }), { ok: false, status: 401 });
  assert.deepEqual(cancelSettingsAccess({ user: { role: "STAFF", tenantId: "t1" } }), { ok: false, status: 403 });
  assert.deepEqual(cancelSettingsAccess({ user: { role: "CUSTOMER", tenantId: "t1" } }), { ok: false, status: 403 });
  assert.deepEqual(cancelSettingsAccess({ user: { role: "ADMIN", tenantId: "t1" } }), { ok: true, tenantId: "t1" });
});

test("both routes use that access, then the tenant of the session only", () => {
  assert.equal((route.match(/cancelSettingsAccess\(await getServerSession\(authOptions\)\)/g) ?? []).length, 2);
  assert.match(route, /countRepaint\(access\.tenantId, new Date\(\)\)/);
  assert.match(route, /runRepaint\(access\.tenantId, new Date\(\)\)/);
  assert.match(route, /tenantId_provider: \{ tenantId, provider: "GOOGLE" \}/);
});

test("the tenant never comes from the request: the handlers take no request and read no body", () => {
  assert.doesNotMatch(route, /export async function (GET|POST)\([^)]+\)/);
  assert.doesNotMatch(route, /req\.json|searchParams|headers\(/);
});

test("without Google the answer is calendar_repaint_google_required; a flood is stopped", () => {
  assert.match(route, /hasGoogle\(access\.tenantId\)/);
  assert.match(route, /repaintError\(REPAINT_GOOGLE_REQUIRED, 409\)/);
  assert.equal((route.match(/rateLimited\(/g) ?? []).length, 2);
  assert.match(route, /calendar_repaint_rate_limited/);
});

test("a failure answers a stable code, never the provider's message", () => {
  assert.match(route, /repaintError\("calendar_repaint_failed", 502\)/);
  assert.doesNotMatch(route, /NextResponse\.json\(\{ error: (err|error)/);
});

test("the visits query is limited by tenant, never reads a deleted visit and only the upcoming Google ones", () => {
  assert.match(sync, /tenantId,\s+deletedAt: null/);
  assert.match(sync, /appointmentDate: \{ gt: now \}/);
  assert.match(sync, /externalProvider: "GOOGLE"/);
  assert.match(sync, /status: \{ in: \["PENDING", "CONFIRMED"\] \}/);
});

test("the brush never creates an event and never changes a time: only the color call is imported", () => {
  assert.match(sync, /import \{ getCalendarEvent, setCalendarEventColor \} from "@\/lib\/google-calendar"/);
  assert.doesNotMatch(sync, /createCalendarEvent|updateCalendarEvent|patchCalendarEvent|deleteCalendarEvent/);
});
