// tests/quick-service-wiring.test.ts
// The quick service (plan importadas-mover-google v13, Part 5): the route is narrow and the form keeps the visit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");
const ROUTE = read("src/app/api/appointments/services/route.ts");
const POST = ROUTE.slice(ROUTE.indexOf("export async function POST"));

test("route: the team's booking permission, the business from the session, a limit per minute", () => {
  assert.match(POST, /requirePermission\("appointments\.book"\)/);
  assert.match(POST, /const \{ tenantId \} = access;/);
  assert.match(POST, /rateLimited\(`quick-service:\$\{tenantId\}`, QUICK_SERVICES_PER_MINUTE, 60_000\)/);
  assert.doesNotMatch(POST, /body\.tenantId|input\.tenantId/);
});

test("route: only the checked fields plus the fixed ones reach the row, through the shared create", () => {
  assert.match(POST, /quickServiceInput\(body, tenant\.serviceModes\)/);
  assert.match(POST, /createProductRow\(tenantId, \{ \.\.\.input\.value, \.\.\.QUICK_SERVICE_FIXED \}, undefined\)/);
  assert.match(read("src/app/api/products/route.ts"), /createProductRow\(/);
});

test("route: a same name in the business (not deleted) answers with the existing service; the creator is logged", () => {
  assert.match(POST, /where: \{ tenantId, deletedAt: null, itemType: \{ not: "PHYSICAL" \} \}/);
  assert.match(POST, /const \{ error, \.\.\.extra \} = nameTakenAnswer\(same, tenant\);\s*return apiErrorWith\(error, 409, extra\);/);
  assert.match(POST, /select: \{ serviceModes: true, isBookingEnabled: true \}/);
  assert.match(POST, /console\.info\(`\[quick-service\] tenant=\$\{tenantId\} user=\$\{access\.session\.user\.id\} role=\$\{access\.role\} product=\$\{created\.id\}`\)/);
});

test("form: the button never submits the visit; the panel is portaled with the theme font; the new service is chosen", () => {
  const FORM = read("src/components/admin/appointments/AppointmentFormPanel.tsx");
  const PANEL = read("src/components/admin/appointments/NewServicePanel.tsx");
  const HOOK = read("src/components/admin/appointments/useAppointmentForm.ts");
  assert.match(FORM, /type="button"\s*onClick=\{\(\) => setNewServiceOpen\(true\)\}/);
  assert.match(PANEL, /createPortal\(/);
  assert.match(PANEL, /fontFamily: "var\(--font-family-base\), system-ui, sans-serif"/);
  assert.match(PANEL, /fetch\("\/api\/appointments\/services", \{\s*method: "POST"/);
  // Esc closes the panel only, never the visit behind it.
  assert.match(PANEL, /event\.stopPropagation\(\);\s*onClose\(\);/);
  assert.match(HOOK, /reloadServices/);
  assert.match(FORM, /onCreated=\{\(id\) => \{\s*setNewServiceOpen\(false\);\s*void f\.reloadServices\(\)\.then\(\(\) => set\.productId\(id\)\);/);
  // "Elegirlo": the same-name answer chooses the existing service.
  assert.match(PANEL, /onCreated\(taken\.id\)/);
});
