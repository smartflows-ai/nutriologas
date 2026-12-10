// tests/booking-team.test.ts
// The team (panel) books any service with booking on or with a duration; customers (web and bot) keep the stricter
// rule. Pure rules, no database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isBookable, isBookableByTeam } from "../src/lib/bookable";

const on = { isBookingEnabled: true };
const off = { isBookingEnabled: false };

test("the team books a service customers cannot book on their own, when it has a duration", () => {
  const info = { itemType: "SERVICE", requiresBooking: false, durationMinutes: 30 };
  assert.equal(isBookableByTeam(info, on), true);
  assert.equal(isBookable(info, on), false);
});

test("an information-only service with no duration is not offered to the team (a tour quoted through a consultation)", () => {
  assert.equal(isBookableByTeam({ itemType: "SERVICE", requiresBooking: false, durationMinutes: null }, on), false);
});

test("the team books a service that is open to customers", () => {
  assert.equal(isBookableByTeam({ itemType: "SERVICE", requiresBooking: true, durationMinutes: 30 }, on), true);
});

test("the team keeps booking an item of another type that already has booking on", () => {
  assert.equal(isBookableByTeam({ itemType: "PACKAGE", requiresBooking: true, durationMinutes: null }, on), true);
});

test("a physical product with no booking is never bookable, even with a duration", () => {
  assert.equal(isBookableByTeam({ itemType: "PHYSICAL", requiresBooking: false, durationMinutes: 30 }, on), false);
});

test("with booking off in the business, the team books nothing", () => {
  assert.equal(isBookableByTeam({ itemType: "SERVICE", requiresBooking: true, durationMinutes: 30 }, off), false);
});

// Wiring: the three server places that fed the panel no longer filter by the store switches.
import { readFileSync } from "node:fs";
const read = (file: string) => readFileSync(file, "utf8");

test("the panel service list is not filtered by isActive or requiresBooking", () => {
  const src = read("src/app/api/appointments/services/route.ts");
  assert.ok(src.includes("TEAM_BOOKABLE_WHERE") && src.includes("isBookableByTeam"));
  assert.ok(!/isActive:\s*true/.test(src), "services route must not require a visible service");
  assert.ok(!/requiresBooking:\s*true\s*\}/.test(src), "services route must not require requiresBooking");
});

test("the availability route applies the team rule to a team session and the customer rule to everyone else", () => {
  const src = read("src/app/api/appointments/availability/route.ts");
  assert.ok(src.includes("team ? isBookableByTeam(product, tenant) : isBookable(product, tenant)"));
});

test("the panel create and edit paths use the team rule and never require a visible service", () => {
  const src = read("src/lib/panel-appointments-core.ts");
  assert.ok(!/\bisBookable\(/.test(src), "panel core must not use the customer rule");
  assert.ok(!src.includes("activeOnly: true"));
});

test("the web and the bot keep the customer rule", () => {
  for (const file of ["src/app/api/appointments/route.ts", "src/app/api/internal/bot/book/route.ts", "src/app/api/internal/bot/availability/route.ts"]) {
    assert.ok(/\bisBookable\(/.test(read(file)), `${file} must keep isBookable`);
  }
});
