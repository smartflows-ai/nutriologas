// tests/duration-units.test.ts
// A service duration is typed in minutes, hours or days and always stored in minutes. Pure rules, no database.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SERVICE_DURATION,
  MAX_DURATION_MINUTES,
  durationRuleError,
  formatDuration,
  minutesFrom,
  splitMinutes,
} from "../src/lib/duration-units";

const UNITS = { minute: "min", hour: "h", day: "d" };

test("an amount and a unit become whole minutes", () => {
  assert.equal(minutesFrom("45", "MINUTES"), 45);
  assert.equal(minutesFrom("2", "HOURS"), 120);
  assert.equal(minutesFrom("3", "DAYS"), 4320);
});

test("a decimal amount works with a point or a comma and rounds to the minute", () => {
  assert.equal(minutesFrom("1.5", "HOURS"), 90);
  assert.equal(minutesFrom("1,5", "HOURS"), 90);
  assert.equal(minutesFrom("0.5", "DAYS"), 720);
});

test("an empty, zero, negative, non-numeric or oversized amount is not a duration", () => {
  assert.equal(minutesFrom("", "MINUTES"), null);
  assert.equal(minutesFrom("   ", "HOURS"), null);
  assert.equal(minutesFrom("0", "HOURS"), null);
  assert.equal(minutesFrom("-5", "MINUTES"), null);
  assert.equal(minutesFrom("abc", "MINUTES"), null);
  assert.equal(minutesFrom("0.2", "MINUTES"), null);
  assert.equal(minutesFrom(String(MAX_DURATION_MINUTES + 1), "MINUTES"), null);
  assert.equal(minutesFrom("31", "DAYS"), null);
  assert.equal(minutesFrom("30", "DAYS"), MAX_DURATION_MINUTES);
});

test("a stored duration opens in the largest unit that shows it exactly", () => {
  assert.deepEqual(splitMinutes(null), { amount: "", unit: "MINUTES" });
  assert.deepEqual(splitMinutes(45), { amount: "45", unit: "MINUTES" });
  assert.deepEqual(splitMinutes(90), { amount: "90", unit: "MINUTES" });
  assert.deepEqual(splitMinutes(120), { amount: "2", unit: "HOURS" });
  assert.deepEqual(splitMinutes(2880), { amount: "2", unit: "DAYS" });
});

test("a duration reads as days, hours and minutes, never as a long count of minutes", () => {
  assert.equal(formatDuration(5, UNITS), "5 min");
  assert.equal(formatDuration(60, UNITS), "1 h");
  assert.equal(formatDuration(90, UNITS), "1 h 30 min");
  assert.equal(formatDuration(1440, UNITS), "1 d");
  assert.equal(formatDuration(4320, UNITS), "3 d");
  assert.equal(formatDuration(1500, UNITS), "25 h");
});

test("a service people can book needs a duration; an information-only one does not", () => {
  assert.equal(durationRuleError({ requiresBooking: true, durationMinutes: null }), "durationRequired");
  assert.equal(durationRuleError({ requiresBooking: true, durationMinutes: undefined }), "durationRequired");
  assert.equal(durationRuleError({ requiresBooking: true, durationMinutes: 0 }), "durationRequired");
  assert.equal(durationRuleError({ requiresBooking: true, durationMinutes: 30 }), null);
  assert.equal(durationRuleError({ requiresBooking: false, durationMinutes: null }), null);
});

test("the fallback for an old service with no duration is one shared constant", () => {
  assert.equal(DEFAULT_SERVICE_DURATION, 30);
});

// Wiring: one fallback constant, the API checks the rule, and the screens read durations through one formatter.
import { readFileSync } from "node:fs";
const read = (file: string) => readFileSync(file, "utf8");

test("no reader keeps its own 30-minute fallback", () => {
  const files = [
    "src/app/api/appointments/availability/route.ts",
    "src/app/api/appointments/route.ts",
    "src/app/api/appointments/services/route.ts",
    "src/app/api/calendar/events/route.ts",
    "src/app/api/internal/bot/availability/route.ts",
    "src/app/api/internal/bot/book/route.ts",
    "src/app/api/internal/bot/context/route.ts",
    "src/lib/ai/execute-tool.ts",
    "src/lib/ai/system-prompt.ts",
    "src/lib/panel-appointments-core.ts",
    "src/components/shop/BookingFlow.tsx",
  ];
  for (const file of files) {
    const src = read(file);
    assert.ok(!/durationMinutes\s*(\|\||\?\?)\s*30\b/.test(src), `${file} must use DEFAULT_SERVICE_DURATION`);
    assert.ok(src.includes("DEFAULT_SERVICE_DURATION"), `${file} must import DEFAULT_SERVICE_DURATION`);
  }
});

test("the products API refuses a bookable service with no duration, on create and on update", () => {
  assert.ok(read("src/app/api/products/route.ts").includes("durationErrorOnSave("));
  assert.ok(read("src/app/api/products/[id]/route.ts").includes("durationErrorOnSave("));
});

test("the product form types the duration with a unit and the screens show it through formatDuration", () => {
  assert.ok(read("src/app/admin/productos/page.tsx").includes("<DurationField"));
  for (const file of [
    "src/app/admin/productos/page.tsx",
    "src/components/shop/ProductCard.tsx",
    "src/components/shop/BookingFlow.tsx",
    "src/components/admin/appointments/AppointmentCard.tsx",
    "src/lib/visit-when.ts",
    "src/components/admin/appointments/AppointmentFormPanel.tsx",
    "src/components/shop/CustomerAppointmentsList.tsx",
    "src/app/(public)/producto/[slug]/page.tsx",
  ]) {
    const src = read(file);
    assert.ok(src.includes("formatDuration("), `${file} must format the duration`);
    assert.ok(!src.includes("productUi.minutesShort"), `${file} must not print a raw minute count`);
  }
});
