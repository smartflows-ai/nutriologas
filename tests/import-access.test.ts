// tests/import-access.test.ts
// Ticket #201: the import screen and its routes exist only for a business that is on the server switch, books
// appointments and has its Google calendar connected. Off by default for everyone.
// Run with: npx tsx --test tests/import-access.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { IMPORT_SWITCH_ENV, importAvailable } from "../src/lib/import-access";

const on = { tenantId: "t1", switchList: "t9, t1", isBookingEnabled: true, hasGoogleCalendar: true };

test("the switch is read from its own environment variable", () => {
  assert.equal(IMPORT_SWITCH_ENV, "IMPORT_ENABLED_TENANTS");
});

test("on: listed, books appointments and has the calendar connected", () => {
  assert.equal(importAvailable(on), true);
});

test("off when any of the three is missing; off for everyone when the list is empty or missing", () => {
  assert.equal(importAvailable({ ...on, switchList: "t9" }), false);
  assert.equal(importAvailable({ ...on, switchList: "" }), false);
  assert.equal(importAvailable({ ...on, switchList: undefined }), false);
  assert.equal(importAvailable({ ...on, isBookingEnabled: false }), false);
  assert.equal(importAvailable({ ...on, hasGoogleCalendar: false }), false);
});

test("a business id is matched whole, never as part of another id", () => {
  assert.equal(importAvailable({ ...on, tenantId: "t", switchList: "t1" }), false);
  assert.equal(importAvailable({ ...on, tenantId: "", switchList: "," }), false);
});

test("an imported visit hangs only from a placeholder account: a customer with no password", async () => {
  const { isPlaceholderAccount } = await import("../src/lib/import-access");
  assert.equal(isPlaceholderAccount({ role: "CUSTOMER", passwordHash: null }), true);
  // Any account that is not the app's own placeholder is never used for an import.
  assert.equal(isPlaceholderAccount({ role: "CUSTOMER", passwordHash: "$2b$10$abc" }), false);
  assert.equal(isPlaceholderAccount({ role: "STAFF", passwordHash: null }), false);
  assert.equal(isPlaceholderAccount({ role: "ADMIN", passwordHash: null }), false);
});
