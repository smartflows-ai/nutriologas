// "Confirmar" must not tell a patient that a visit already gone is confirmed.
// Run: npx tsx --test tests/confirm-offer.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { canOfferConfirm, shouldSendConfirmation } from "../src/lib/appointment-admin-rules";

const now = new Date("2026-12-16T12:00:00Z");
const future = new Date("2026-12-17T12:00:00Z");
const past = new Date("2026-12-15T12:00:00Z");

test("offered on every unconfirmed visit to come", () => {
  for (const status of ["PENDING", "CONFIRMED"]) assert.equal(canOfferConfirm(status, false, future, now), true);
});

test("a past visit offers it only when pending, as before (its one way to Atendida)", () => {
  assert.equal(canOfferConfirm("PENDING", false, past, now), true);
  assert.equal(canOfferConfirm("CONFIRMED", false, past, now), false);
});

test("never on a confirmed or closed visit", () => {
  assert.equal(canOfferConfirm("CONFIRMED", true, future, now), false);
  for (const status of ["CANCELLED", "COMPLETED", "NO_SHOW"]) assert.equal(canOfferConfirm(status, false, future, now), false);
});

test("the patient is only told about a visit to come", () => {
  assert.equal(shouldSendConfirmation(future, now), true);
  assert.equal(shouldSendConfirmation(past, now), false);
});
