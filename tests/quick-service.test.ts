// tests/quick-service.test.ts
// Creating a service from the visit form (plan importadas-mover-google v13, Part 5): the four fields the panel sends,
// checked without a database, and the same-name match that offers the existing service instead of a copy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { QUICK_SERVICE_FIXED, nameTakenAnswer, quickServiceInput, sameNameService, serviceNameKey } from "../src/lib/quick-service";
import { MAX_DURATION_MINUTES } from "../src/lib/duration-units";

const OK = { name: "Limpieza dental", durationMinutes: 45, price: 600 };

test("a valid service: name trimmed, duration and price kept, the business's own modality when it offers one", () => {
  const result = quickServiceInput({ ...OK, name: "  Limpieza dental  " }, "IN_PERSON");
  assert.deepEqual(result, { ok: true, value: { name: "Limpieza dental", durationMinutes: 45, price: 600, priceMode: "FIXED", visitModes: null } });
});

test("price 0 is a free service; an empty or negative price is refused", () => {
  assert.equal(quickServiceInput({ ...OK, price: 0 }, "IN_PERSON").ok, true);
  assert.deepEqual(quickServiceInput({ ...OK, price: undefined }, "IN_PERSON"), { ok: false, error: "quick_service_price_required" });
  assert.deepEqual(quickServiceInput({ ...OK, price: "600" }, "IN_PERSON"), { ok: false, error: "quick_service_price_required" });
  assert.deepEqual(quickServiceInput({ ...OK, price: -1 }, "IN_PERSON"), { ok: false, error: "quick_service_price_required" });
});

test("a name needs 2 letters and at most 120", () => {
  assert.deepEqual(quickServiceInput({ ...OK, name: " a " }, "IN_PERSON"), { ok: false, error: "quick_service_name_required" });
  assert.deepEqual(quickServiceInput({ ...OK, name: 7 }, "IN_PERSON"), { ok: false, error: "quick_service_name_required" });
  assert.deepEqual(quickServiceInput({ ...OK, name: "x".repeat(121) }, "IN_PERSON"), { ok: false, error: "quick_service_name_required" });
});

test("a duration is a whole number of minutes, from 1 up to the platform's limit", () => {
  for (const bad of [undefined, null, 0, -5, 12.5, "45"]) {
    assert.deepEqual(quickServiceInput({ ...OK, durationMinutes: bad }, "IN_PERSON"), { ok: false, error: "quick_service_duration_required" }, String(bad));
  }
  assert.equal(quickServiceInput({ ...OK, durationMinutes: MAX_DURATION_MINUTES }, "IN_PERSON").ok, true);
  assert.deepEqual(quickServiceInput({ ...OK, durationMinutes: MAX_DURATION_MINUTES + 1 }, "IN_PERSON"), { ok: false, error: "quick_service_duration_required" });
});

test("modality: only a business that offers both may choose; anything else saves 'same as the business'", () => {
  const both = (visitModes: unknown) => quickServiceInput({ ...OK, visitModes }, "BOTH");
  assert.deepEqual(both("ONLINE"), { ok: true, value: { ...OK, priceMode: "FIXED", visitModes: "ONLINE" } });
  assert.deepEqual(both("IN_PERSON"), { ok: true, value: { ...OK, priceMode: "FIXED", visitModes: "IN_PERSON" } });
  assert.deepEqual(both("BOTH"), { ok: true, value: { ...OK, priceMode: "FIXED", visitModes: "BOTH" } });
  assert.deepEqual(both(null), { ok: true, value: { ...OK, priceMode: "FIXED", visitModes: null } });
  assert.deepEqual(both("SOMEWHERE"), { ok: true, value: { ...OK, priceMode: "FIXED", visitModes: null } });
  assert.deepEqual(quickServiceInput({ ...OK, visitModes: "ONLINE" }, "IN_PERSON"), { ok: true, value: { ...OK, priceMode: "FIXED", visitModes: null } });
});

test("only the four fields are read: the rest of a product never comes from the request", () => {
  const result = quickServiceInput(
    { ...OK, images: ["x"], stock: 9, isActive: false, botHandling: "STAFF_ONLY", tenantId: "other", itemType: "PHYSICAL", spaceId: "s1" },
    "IN_PERSON",
  );
  assert.deepEqual(result, { ok: true, value: { ...OK, priceMode: "FIXED", visitModes: null } });
  assert.equal(quickServiceInput(null, "IN_PERSON").ok, false);
  assert.equal(quickServiceInput("text", "IN_PERSON").ok, false);
});

test("what the rule fixes: a bookable, visible service handled like any new service", () => {
  assert.deepEqual(QUICK_SERVICE_FIXED, { itemType: "SERVICE", requiresBooking: true, isActive: true, botHandling: "AUTO" });
});

test("same name ignores case, accents and extra spaces", () => {
  assert.equal(serviceNameKey("  Limpieza   DENTAL "), "limpieza dental");
  assert.equal(serviceNameKey("Planificación"), serviceNameKey("planificacion"));
  const list = [{ id: "a", name: "Checkup" }, { id: "b", name: "Planificación Familiar" }];
  assert.deepEqual(sameNameService("planificacion familiar", list), { id: "b", name: "Planificación Familiar" });
  assert.deepEqual(sameNameService("CHECKUP", list), { id: "a", name: "Checkup" });
  assert.equal(sameNameService("Checkup completo", list), null);
});

test("a taken name offers the existing service only when the visit form lists it", () => {
  const on = { isBookingEnabled: true };
  // A bookable service: the panel can choose it.
  assert.deepEqual(nameTakenAnswer({ id: "s1", itemType: "SERVICE", requiresBooking: true, durationMinutes: 60 }, on), { error: "service_name_taken", serviceId: "s1" });
  // A service the team books (fits in a day) even if customers cannot book it alone.
  assert.deepEqual(nameTakenAnswer({ id: "s2", itemType: "SERVICE", requiresBooking: false, durationMinutes: 30 }, on), { error: "service_name_taken", serviceId: "s2" });
  // Information only: no booking and no duration, or a stay of days. No id, so "Elegirlo" never shows.
  assert.deepEqual(nameTakenAnswer({ id: "i1", itemType: "SERVICE", requiresBooking: false, durationMinutes: null }, on), { error: "service_name_taken_unbookable" });
  assert.deepEqual(nameTakenAnswer({ id: "i2", itemType: "PACKAGE", requiresBooking: false, durationMinutes: 3 * 1440 }, on), { error: "service_name_taken_unbookable" });
});

test("the price can be fixed, a starting price, or set after an assessment (owner, 19-dic): never a promise the business cannot keep", () => {
  const base = { name: "Ortodoncia", durationMinutes: 60 };
  // Fixed is the default; 0 is free.
  assert.deepEqual(quickServiceInput({ ...base, price: 0 }, "IN_PERSON"), { ok: true, value: { ...base, price: 0, priceMode: "FIXED", visitModes: null } });
  // "Desde": a starting amount above 0.
  assert.deepEqual(quickServiceInput({ ...base, priceMode: "FROM", price: 800 }, "IN_PERSON"), { ok: true, value: { ...base, price: 800, priceMode: "FROM", visitModes: null } });
  assert.deepEqual(quickServiceInput({ ...base, priceMode: "FROM", price: 0 }, "IN_PERSON"), { ok: false, error: "quick_service_starting_price_required" });
  assert.deepEqual(quickServiceInput({ ...base, priceMode: "FROM" }, "IN_PERSON"), { ok: false, error: "quick_service_starting_price_required" });
  // "Según valoración": no amount at all, whatever was typed; the service stays bookable (no pointer to another one).
  assert.deepEqual(quickServiceInput({ ...base, priceMode: "ON_REQUEST" }, "IN_PERSON"), { ok: true, value: { ...base, price: 0, priceMode: "ON_REQUEST", visitModes: null } });
  assert.deepEqual(quickServiceInput({ ...base, priceMode: "ON_REQUEST", price: 500, assessmentProductId: "x" }, "IN_PERSON"), { ok: true, value: { ...base, price: 0, priceMode: "ON_REQUEST", visitModes: null } });
  // An unknown mode is read as fixed.
  assert.deepEqual(quickServiceInput({ ...base, priceMode: "FREE", price: 100 }, "IN_PERSON"), { ok: true, value: { ...base, price: 100, priceMode: "FIXED", visitModes: null } });
});

