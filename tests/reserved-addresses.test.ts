// tests/reserved-addresses.test.ts
// The app's internal placeholder addresses (the per-phone login of a patient without email) can never be used to
// create an account with a password: those accounts are made by the app only and have no way to sign in.
// Run with: npx tsx --test tests/reserved-addresses.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { guestEmailFor, isReservedEmail } from "../src/lib/patient-intake";

test("the app's own placeholder address is reserved", () => {
  assert.equal(isReservedEmail(guestEmailFor("525550001234")), true);
});

test("both internal domains are reserved, whatever the case and the spaces around", () => {
  for (const email of ["525550001234@wa.guest.local", " 525550001234@WA.GUEST.LOCAL ", "x@booking.local", "X@Booking.Local"]) {
    assert.equal(isReservedEmail(email), true, email);
  }
});

test("variants of the internal domains are reserved too: a final dot, a subdomain", () => {
  for (const email of ["x@wa.guest.local.", "x@sub.wa.guest.local", "x@a.booking.local"]) {
    assert.equal(isReservedEmail(email), true, email);
  }
});

test("ordinary addresses and look-alike domains are not reserved", () => {
  for (const email of ["ana@gmail.com", "ana@wa.guest.local.com", "ana@wa-guest.local", "ana@guest.local", "wa.guest.local@gmail.com"]) {
    assert.equal(isReservedEmail(email), false, email);
  }
});

test("no address, or not text, is not reserved (other checks refuse it)", () => {
  for (const value of [null, undefined, "", 42, {}]) assert.equal(isReservedEmail(value), false, String(value));
});
