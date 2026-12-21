// tests/import-rows.test.ts
// Ticket #201: the check of one row of the import table. The same function runs in the browser (to mark the cells)
// and in the server (which decides). One case per rule of the plan's section 6.3.
// Run with: npx tsx --test tests/import-rows.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { NO_AGE } from "../src/lib/age-account";
import {
  IMPORT_BATCH_MAX,
  checkRow,
  importRequestSchema,
  samePhoneOtherName,
  type RowEdits,
  type RowRules,
} from "../src/lib/import-rows";

const FUTURE: RowRules = { serviceIds: new Set(["p1", "p2"]), isPast: false };
const PAST: RowRules = { ...FUTURE, isPast: true };
const edits = (overrides: Partial<RowEdits> = {}): RowEdits => ({
  name: "Ana López",
  phone: "5550001234",
  productId: "p1",
  ...overrides,
});
const codes = (result: ReturnType<typeof checkRow>) => (result.ok ? [] : result.problems.map((p) => `${p.field}:${p.code}`));

test("a complete future row is ready: pending confirmation (#219), phone normalized, no optional data", () => {
  assert.deepEqual(checkRow(edits(), FUTURE), {
    ok: true,
    row: { name: "Ana López", phoneKey: "525550001234", productId: "p1", status: "PENDING", age: null, ageFacts: NO_AGE, email: null, companionName: null },
  });
});

test("name: required, and with a surname", () => {
  assert.deepEqual(codes(checkRow(edits({ name: "  " }), FUTURE)), ["name:name_required"]);
  assert.deepEqual(codes(checkRow(edits({ name: "Ana" }), FUTURE)), ["name:name_not_full"]);
});

test("name: extra spaces are cleaned, accents kept", () => {
  const result = checkRow(edits({ name: "  María   José  Núñez " }), FUTURE);
  assert.equal(result.ok && result.row.name, "María José Núñez");
});

test("phone: required and a valid number; the three ways of writing it are one patient", () => {
  assert.deepEqual(codes(checkRow(edits({ phone: "" }), FUTURE)), ["phone:phone_required"]);
  assert.deepEqual(codes(checkRow(edits({ phone: "12345" }), FUTURE)), ["phone:phone_invalid"]);
  for (const phone of ["5550001234", "+52 555 000 1234", "5215550001234"]) {
    const result = checkRow(edits({ phone }), FUTURE);
    assert.equal(result.ok && result.row.phoneKey, "525550001234", phone);
  }
});

test("phone: the business's number, its line or a team member's is refused", () => {
  const rules = { ...FUTURE, teamNumbers: ["+52 555 000 1234", null] };
  assert.deepEqual(codes(checkRow(edits(), rules)), ["phone:phone_business"]);
});

test("service: required, and one of the business's services", () => {
  assert.deepEqual(codes(checkRow(edits({ productId: "" }), FUTURE)), ["productId:service_required"]);
  assert.deepEqual(codes(checkRow(edits({ productId: "other-business" }), FUTURE)), ["productId:service_unknown"]);
});

test("status: a future row always enters pending confirmation, whatever is sent (#219, D1)", () => {
  const result = checkRow(edits({ status: "NO_SHOW" }), FUTURE);
  assert.equal(result.ok && result.row.status, "PENDING");
});

test("status: a past row is 'attended' unless changed to 'did not come'; nothing else", () => {
  const attended = checkRow(edits(), PAST);
  assert.equal(attended.ok && attended.row.status, "COMPLETED");
  const noShow = checkRow(edits({ status: "NO_SHOW" }), PAST);
  assert.equal(noShow.ok && noShow.row.status, "NO_SHOW");
  assert.deepEqual(codes(checkRow(edits({ status: "CANCELLED" as never }), PAST)), ["status:status_invalid"]);
});

test("age: optional, an age from 0 to 120 or a year of birth (#247)", () => {
  const result = checkRow(edits({ age: "34" }), FUTURE);
  assert.equal(result.ok && result.row.age, 34);
  const year = checkRow(edits({ age: "1990" }), { ...FUTURE, now: new Date("2026-12-21T15:00:00Z"), zone: "America/Bogota" });
  assert.equal(year.ok && year.row.ageFacts.customerBirthYear, 1990);
  assert.equal(year.ok && year.row.age, 35, "the lowest age that year can mean");
  assert.equal(year.ok && year.row.ageFacts.customerAge, null);
  for (const age of ["-1", "121", "3.5", "treinta", "1899", "2999"]) {
    assert.deepEqual(codes(checkRow(edits({ age }), FUTURE)), ["age:age_invalid"], age);
  }
  const empty = checkRow(edits({ age: "" }), FUTURE);
  assert.equal(empty.ok && empty.row.age, null);
});

test("email: optional; if written, it must look like an email", () => {
  const result = checkRow(edits({ email: " ana@mail.com " }), FUTURE);
  assert.equal(result.ok && result.row.email, "ana@mail.com");
  assert.deepEqual(codes(checkRow(edits({ email: "ana@" }), FUTURE)), ["email:email_invalid"]);
});

test("every problem of a row is listed at once, so each cell says its own", () => {
  assert.deepEqual(codes(checkRow({ name: "", phone: "", productId: "" }, FUTURE)), [
    "name:name_required",
    "phone:phone_required",
    "productId:service_required",
  ]);
});

test("same phone, two different names: a warning on both rows; the same name twice is fine", () => {
  const warned = samePhoneOtherName([
    { eventId: "e1", phoneKey: "525550001234", name: "Ana López" },
    { eventId: "e2", phoneKey: "525550001234", name: "ana  lópez" },
    { eventId: "e3", phoneKey: "525550001234", name: "Rosa Pérez" },
    { eventId: "e4", phoneKey: "525550009876", name: "Luis Díaz" },
    { eventId: "e5", phoneKey: null, name: "Sin Número" },
  ]);
  assert.deepEqual(Array.from(warned).sort(), ["e1", "e2", "e3"]);
});

test("request: a batch has 1 to 50 rows, each with the event it copies and what was read", () => {
  const row = { eventId: "evt-1", seen: { updated: "u", start: "s", end: "e" }, name: "Ana López", phone: "1", productId: "p1" };
  assert.equal(importRequestSchema.safeParse({ mode: "preview", rows: [row] }).success, true);
  assert.equal(importRequestSchema.safeParse({ mode: "preview", rows: [] }).success, false);
  assert.equal(importRequestSchema.safeParse({ mode: "import", rows: Array(IMPORT_BATCH_MAX + 1).fill(row) }).success, false);
  assert.equal(importRequestSchema.safeParse({ mode: "delete", rows: [row] }).success, false);
  assert.equal(importRequestSchema.safeParse({ mode: "import", rows: [{ ...row, eventId: "" }] }).success, false);
});

test("request: the same event twice in one batch is refused", () => {
  const row = { eventId: "evt-1", seen: { updated: "u", start: "s", end: "e" }, name: "Ana López", phone: "1", productId: "p1" };
  assert.equal(importRequestSchema.safeParse({ mode: "import", rows: [row, row] }).success, false);
});

test("request: a row that carries a date, time, duration or business id is refused (the server reads the event)", () => {
  const row = { eventId: "evt-1", seen: { updated: "u", start: "s", end: "e" }, name: "Ana López", phone: "1", productId: "p1" };
  for (const extra of [{ appointmentDate: "2026-12-10" }, { start: "x" }, { durationMinutes: 30 }, { tenantId: "t2" }]) {
    assert.equal(importRequestSchema.safeParse({ mode: "import", rows: [{ ...row, ...extra }] }).success, false, Object.keys(extra)[0]);
  }
  assert.equal(importRequestSchema.safeParse({ mode: "import", tenantId: "t2", rows: [row] }).success, false);
});
