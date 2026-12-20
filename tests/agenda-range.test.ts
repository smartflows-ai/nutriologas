// Ticket #225: the agenda reads a range of business days (a week that crosses a month, a month view of six weeks),
// with the same rules as the month read. Pure helpers, no database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_RANGE_DAYS, monthRange, parseAgendaRange, rangeBounds } from "../src/lib/agenda-range";

test("a week that crosses a month is one range", () => {
  assert.deepEqual(parseAgendaRange("2026-12-28", "2027-01-03"), { from: "2026-12-28", to: "2027-01-03" });
});

test("one day is a range", () => {
  assert.deepEqual(parseAgendaRange("2026-12-21", "2026-12-21"), { from: "2026-12-21", to: "2026-12-21" });
});

test("a month view of six weeks fits; one more day does not", () => {
  assert.ok(parseAgendaRange("2026-11-29", "2027-01-09"), "42 days");
  assert.equal(MAX_RANGE_DAYS, 42);
  assert.equal(parseAgendaRange("2026-11-29", "2027-01-10"), null, "43 days");
});

test("missing, malformed, unreal or reversed days are refused", () => {
  assert.equal(parseAgendaRange(null, "2026-12-21"), null);
  assert.equal(parseAgendaRange("2026-12-21", null), null);
  assert.equal(parseAgendaRange("2026-12-21", "2026/12/22"), null);
  assert.equal(parseAgendaRange("2026-02-30", "2026-03-02"), null);
  assert.equal(parseAgendaRange("2026-12-22", "2026-12-21"), null);
  assert.equal(parseAgendaRange("2026-12-21T00:00", "2026-12-22"), null);
});

test("the bounds are midnight to the last millisecond of the business days", () => {
  // Cancun is UTC-5 all year.
  const { start, end } = rangeBounds({ from: "2026-12-21", to: "2026-12-27" }, "America/Cancun");
  assert.equal(start.toISOString(), "2026-12-21T05:00:00.000Z");
  assert.equal(end.toISOString(), "2026-12-28T04:59:59.999Z");
});

test("the bounds follow daylight saving time on each end", () => {
  // New York changes from UTC-4 to UTC-5 on 2026-11-01.
  const { start, end } = rangeBounds({ from: "2026-10-31", to: "2026-11-01" }, "America/New_York");
  assert.equal(start.toISOString(), "2026-10-31T04:00:00.000Z");
  assert.equal(end.toISOString(), "2026-11-02T04:59:59.999Z");
});

test("a month is the range from its first to its last day", () => {
  assert.deepEqual(monthRange("2026-12"), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(monthRange("2027-02"), { from: "2027-02-01", to: "2027-02-28" });
  assert.deepEqual(monthRange("2028-02"), { from: "2028-02-01", to: "2028-02-29" });
});
