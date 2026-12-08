// tests/item-handoff-store.test.ts
// Run: npx tsx --test tests/item-handoff-store.test.ts
// Website and money rules for an item a person handles: never booked or bought on its own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isPurchasable, priceView, resolveAssessmentTarget, storeAction } from "../src/lib/price-display";
import { priceFieldsFor } from "../src/lib/price-text";

const copy = { from: "From {amount}", onRequest: "On request", free: "Free", footnote: "f", staffOnly: "Ask us" };
const money = (n: number) => "$" + n;

test("a handled item is asked about, never booked or added to the cart", () => {
  for (const botHandling of ["INFO_THEN_STAFF", "STAFF_ONLY"]) {
    const item = { price: 500, botHandling };
    assert.equal(isPurchasable(item), false);
    assert.deepEqual(storeAction(item, { bookable: true, target: null }), { kind: "ask" });
  }
});

test("an automatic item keeps today's behaviour", () => {
  assert.equal(isPurchasable({ price: 500, botHandling: "AUTO" }), true);
  assert.deepEqual(storeAction({ price: 500, botHandling: "AUTO" }, { bookable: true, target: null }), { kind: "book" });
});

test("STAFF_ONLY shows no price; INFO_THEN_STAFF shows it", () => {
  assert.equal(priceView({ price: 500, botHandling: "STAFF_ONLY" }, copy, money).text, "Ask us");
  assert.equal(priceView({ price: 500, botHandling: "STAFF_ONLY" }, copy, money).amount, null);
  assert.equal(priceView({ price: 500, botHandling: "INFO_THEN_STAFF" }, copy, money).text, "$500");
  assert.equal(priceFieldsFor({ price: 500, botHandling: "STAFF_ONLY" }, "es").price, null);
});

test("a handled service cannot be the one offered to learn a price", () => {
  const owner = { id: "a", tenantId: "t", priceMode: "ON_REQUEST" as const, assessmentProductId: "b" };
  const candidate = { id: "b", tenantId: "t", name: "Consulta", slug: "consulta", isActive: true, deletedAt: null, requiresBooking: true, price: 100 };
  const tenant = { isBookingEnabled: true };
  assert.notEqual(resolveAssessmentTarget(owner, candidate, tenant), null);
  assert.equal(resolveAssessmentTarget(owner, { ...candidate, botHandling: "STAFF_ONLY" }, tenant), null);
});
