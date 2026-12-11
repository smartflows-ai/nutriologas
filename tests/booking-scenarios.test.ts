// tests/booking-scenarios.test.ts
// Real catalog cases by vertical run through the real rules: who books what (web, bot, panel), the data filter the
// panel list uses, the slot engine, the duration form round trip and the save rule. Pure, no database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isBookable, isBookableByTeam, TEAM_BOOKABLE_WHERE } from "../src/lib/bookable";
import { needsStaff } from "../src/lib/item-handoff";
import { daySlots, longestBlockMinutes, parseBusinessHours } from "../src/lib/business-hours";
import { durationErrorOnSave, formatDuration, minutesFrom, splitMinutes } from "../src/lib/duration-units";
import { SCENARIOS, type ScenarioItem } from "./helpers/booking-scenarios";

// What the real routes compose from the building blocks: the web page and the bot need a visible item that is
// bookable by customers and not handled by a person; the panel needs the team rule and ignores visibility.
const channels = (item: ScenarioItem, tenantBooking: boolean) => {
  const tenant = { isBookingEnabled: tenantBooking };
  const customerBooks = item.isActive && isBookable(item, tenant) && !needsStaff(item);
  return { store: item.isActive, botSees: item.isActive, web: customerBooks, bot: customerBooks, team: isBookableByTeam(item, tenant) };
};

for (const scenario of SCENARIOS) {
  test(`[${scenario.vertical}] ${scenario.name}: who can book it`, () => {
    assert.deepEqual(channels(scenario.item, scenario.tenantBooking), scenario.expect);
  });
}

// The panel list is a database filter. It must say exactly what isBookableByTeam says, or the list and the booking
// check would disagree.
type Clause = { requiresBooking?: boolean; itemType?: string; durationMinutes?: { gt: number; lt: number } };
const matchesClause = (item: ScenarioItem, c: Clause) =>
  (c.requiresBooking === undefined || item.requiresBooking === c.requiresBooking) &&
  (c.itemType === undefined || item.itemType === c.itemType) &&
  (c.durationMinutes === undefined || (item.durationMinutes !== null && item.durationMinutes > c.durationMinutes.gt && item.durationMinutes < c.durationMinutes.lt));

test("the panel list filter agrees with the team rule on every scenario", () => {
  for (const { name, item } of SCENARIOS) {
    const byFilter = (TEAM_BOOKABLE_WHERE.OR as Clause[]).some((c) => matchesClause(item, c));
    assert.equal(byFilter, isBookableByTeam(item, { isBookingEnabled: true }), `${name}: filter and rule disagree`);
  }
});

test("a visibility switch never changes what the team can book, only what customers see", () => {
  for (const { item } of SCENARIOS) {
    const tenant = { isBookingEnabled: true };
    const { itemType, requiresBooking, durationMinutes } = item; // the visibility switch is not even an input of the rule
    assert.equal(isBookableByTeam({ itemType, requiresBooking, durationMinutes }, tenant), channels({ ...item, isActive: false }, true).team);
  }
});

test("a service handled by a person is still booked by the team", () => {
  const handled = SCENARIOS.filter(({ item }) => needsStaff(item) && item.requiresBooking);
  assert.ok(handled.length >= 3);
  for (const { name, item } of handled) assert.equal(isBookableByTeam(item, { isBookingEnabled: true }), true, name);
});

// Slot engine: the agenda fits a session inside one open block of one day.
const HOURS = parseBusinessHours(null); // Monday to Saturday, 09:00 to 18:00
const MONDAY = "2026-11-16";

test("every service the team is offered, up to the longest open block, has real free times", () => {
  const block = longestBlockMinutes(HOURS);
  assert.equal(block, 540);
  for (const { name, item, tenantBooking } of SCENARIOS) {
    if (!tenantBooking || !isBookableByTeam(item, { isBookingEnabled: true })) continue;
    const duration = item.durationMinutes ?? 30; // the fallback of an old service with no duration
    if (duration <= block) assert.ok(daySlots(HOURS, MONDAY, duration).length > 0, `${name}: no free time offered`);
  }
});

test("a duration of days has no free times, and is never offered to the team as information", () => {
  for (const { name, item } of SCENARIOS.filter(({ item }) => (item.durationMinutes ?? 0) >= 1440)) {
    assert.deepEqual(daySlots(HOURS, MONDAY, item.durationMinutes as number), [], name);
    assert.equal(isBookableByTeam(item, { isBookingEnabled: true }), false, `${name}: must not be offered`);
  }
});

test("with a lunch break a 90-minute service gets times in both blocks", () => {
  const closed = { sunday: [], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [] };
  const lunch = parseBusinessHours({ ...closed, monday: [{ start: "09:00", end: "14:00" }, { start: "15:00", end: "19:00" }] });
  const slots = daySlots(lunch, MONDAY, 90);
  assert.ok(slots.includes("09:00") && slots.includes("15:00"));
  assert.ok(!slots.some((time) => time > "13:00" && time < "15:00"), "no session spans the break");
});

// Form round trip: what the owner types is what is stored and what opens again.
test("every scenario duration survives type, save and reopen", () => {
  for (const { name, item } of SCENARIOS) {
    if (item.durationMinutes === null) continue;
    const { amount, unit } = splitMinutes(item.durationMinutes);
    assert.equal(minutesFrom(amount, unit), item.durationMinutes, name);
  }
});

test("the owner types a duration the way people talk", () => {
  assert.equal(minutesFrom("90", "MINUTES"), 90);
  assert.equal(minutesFrom("1,5", "HOURS"), 90);
  assert.equal(minutesFrom("8", "HOURS"), 480);
  assert.equal(minutesFrom("3", "DAYS"), 4320);
  assert.equal(minutesFrom("5", "DAYS"), 7200);
  const labels = { minute: "min", hour: "h", day: "d" };
  assert.equal(formatDuration(480, labels), "8 h");
  assert.equal(formatDuration(7200, labels), "5 d");
});

// Save rule on create and on update.
test("saving a catalog: bookable needs a duration, information does not", () => {
  const create = (input: { requiresBooking?: boolean; durationMinutes?: number | null }) => durationErrorOnSave({ existing: null, input });
  assert.equal(create({ requiresBooking: true, durationMinutes: 90 }), null);
  assert.equal(create({ requiresBooking: true, durationMinutes: null }), "durationRequired");
  assert.equal(create({ requiresBooking: true }), "durationRequired");
  assert.equal(create({ requiresBooking: false, durationMinutes: 4320 }), null);
  assert.equal(create({ requiresBooking: false, durationMinutes: null }), null);
  assert.equal(create({}), null);
});

test("updating a catalog: a partial update never trips over an older service, a booking change does", () => {
  type Stored = { requiresBooking: boolean; durationMinutes: number | null };
  const legacy: Stored = { requiresBooking: true, durationMinutes: null }; // the old bookable service with no duration
  const update = (input: { requiresBooking?: boolean; durationMinutes?: number | null }, existing: Stored = legacy, forced?: boolean) =>
    durationErrorOnSave({ existing, input, forcedRequiresBooking: forced });
  assert.equal(update({}), null, "a visibility switch sends neither field");
  assert.equal(update({ durationMinutes: 45 }), null, "typing the missing duration fixes it");
  assert.equal(update({ durationMinutes: null }), "durationRequired", "clearing the duration of a bookable service");
  assert.equal(update({ requiresBooking: false }), null, "turning customer booking off frees the duration");
  assert.equal(update({ requiresBooking: true }, { requiresBooking: false, durationMinutes: null }), "durationRequired", "turning booking on without one");
  assert.equal(update({ requiresBooking: true }, { requiresBooking: false, durationMinutes: 60 }), null);
  assert.equal(update({ requiresBooking: true, durationMinutes: null }, legacy, false), null, "an item that points to another service is not booked itself");
});
