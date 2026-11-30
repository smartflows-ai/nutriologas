// tests/import-access.test.ts
// Ticket #201: the import screen and its routes exist for every business that books appointments and has its Google
// calendar connected. No server switch (owner, 30-nov: no redeploy just to turn it on).
// Run with: npx tsx --test tests/import-access.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import * as access from "../src/lib/import-access";
import { importAvailable } from "../src/lib/import-access";

const on = { isBookingEnabled: true, hasGoogleCalendar: true };

test("on for any business that books appointments and has its calendar connected; no list to be on", () => {
  assert.equal(importAvailable(on), true);
  assert.equal("IMPORT_SWITCH_ENV" in access, false);
});

test("off when it does not book appointments or has no calendar connected", () => {
  assert.equal(importAvailable({ ...on, isBookingEnabled: false }), false);
  assert.equal(importAvailable({ ...on, hasGoogleCalendar: false }), false);
  assert.equal(importAvailable({ isBookingEnabled: false, hasGoogleCalendar: false }), false);
});

test("an imported visit hangs only from a placeholder account: a customer with no password", async () => {
  const { isPlaceholderAccount } = await import("../src/lib/import-access");
  assert.equal(isPlaceholderAccount({ role: "CUSTOMER", passwordHash: null }), true);
  // Any account that is not the app's own placeholder is never used for an import.
  assert.equal(isPlaceholderAccount({ role: "CUSTOMER", passwordHash: "$2b$10$abc" }), false);
  assert.equal(isPlaceholderAccount({ role: "STAFF", passwordHash: null }), false);
  assert.equal(isPlaceholderAccount({ role: "ADMIN", passwordHash: null }), false);
});
