// tests/import-range.test.ts
// Ticket #201: the dates the import screen reads (owner, 30-nov). The person picks calendar days in the business
// zone; the end day is included whole. On entry: today and the next 30 days. A search reaches at most one year back
// and one year ahead of today, and covers at most 6 months. Instants are built on the business clock.
// Run with: npx tsx --test tests/import-range.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_RANGE_DAYS,
  MAX_RANGE_MONTHS,
  MAX_YEARS_AHEAD,
  MAX_YEARS_BACK,
  addCalendarMonths,
  resolveImportRange,
} from "../src/lib/import-range";

const ZONE = "America/Mexico_City";
const NOW = new Date("2026-11-30T18:00:00.000Z"); // 30-nov, 12:00 in Mexico City

const resolve = (from?: string | null, to?: string | null, zone = ZONE) => resolveImportRange({ from, to, now: NOW, zone });

test("the four limits are named constants", () => {
  assert.deepEqual([DEFAULT_RANGE_DAYS, MAX_RANGE_MONTHS, MAX_YEARS_BACK, MAX_YEARS_AHEAD], [30, 6, 1, 1]);
});

test("no dates: today and the next 30 days, on the business calendar", () => {
  assert.deepEqual(resolve(), {
    ok: true,
    fromDay: "2026-11-30",
    toDay: "2026-12-30",
    timeMin: "2026-11-30T00:00:00-06:00",
    timeMax: "2026-12-31T00:00:00-06:00",
  });
});

test("one day: from its first to its last minute (the end day is included whole)", () => {
  const range = resolve("2026-12-15", "2026-12-15");
  assert.equal(range.ok && range.timeMin, "2026-12-15T00:00:00-06:00");
  assert.equal(range.ok && range.timeMax, "2026-12-16T00:00:00-06:00");
});

test("span: exactly 6 months is accepted; one day more is refused", () => {
  assert.equal(resolve("2026-12-01", "2027-05-31").ok, true);
  assert.deepEqual(resolve("2026-12-01", "2027-06-01"), { ok: false, error: "import_range_too_long" });
});

test("limits: one year back and one year ahead are accepted; a day beyond is refused", () => {
  assert.equal(resolve("2025-11-30", "2026-01-15").ok, true);
  assert.deepEqual(resolve("2025-11-29", "2026-01-15"), { ok: false, error: "import_range_too_early" });
  assert.equal(resolve("2027-10-01", "2027-11-30").ok, true);
  assert.deepEqual(resolve("2027-10-01", "2027-12-01"), { ok: false, error: "import_range_too_late" });
});

test("dates the wrong way round are refused", () => {
  assert.deepEqual(resolve("2026-12-20", "2026-12-10"), { ok: false, error: "import_range_reversed" });
});

test("a date that does not exist, a malformed one, or only one of the two, is refused", () => {
  for (const [from, to] of [["2026-02-30", "2026-03-10"], ["2026-12-1", "2026-12-10"], ["mañana", "2026-12-10"], ["2026-12-01", null], [null, "2026-12-01"]]) {
    assert.deepEqual(resolve(from, to), { ok: false, error: "import_range_invalid" }, `${from} ${to}`);
  }
});

test("a day when the clock changes keeps its own day (no shift into the next one)", () => {
  // New York moves its clock forward on 14-mar-2027: that day has 23 hours.
  const range = resolve("2027-03-14", "2027-03-14", "America/New_York");
  assert.equal(range.ok && range.timeMin, "2027-03-14T00:00:00-05:00");
  assert.equal(range.ok && range.timeMax, "2027-03-15T00:00:00-04:00");
});

test("months: calendar arithmetic that stays inside short months", () => {
  assert.equal(addCalendarMonths("2026-12-01", 6), "2027-06-01");
  assert.equal(addCalendarMonths("2026-08-31", 6), "2027-02-28");
  assert.equal(addCalendarMonths("2026-11-30", -3), "2026-08-30");
  assert.equal(addCalendarMonths("2026-11-30", 12), "2027-11-30");
});
