// The dashboard's date ranges, on the business calendar (never the server's clock or UTC).
import test from "node:test";
import assert from "node:assert/strict";
import { bucketOf, buildPeriod, parseRange } from "../src/lib/dashboard/period";

const MX = "America/Mexico_City";
// 2026-12-28 23:30 in Mexico City is already 29 December in UTC.
const LATE = new Date("2026-12-29T05:30:00.000Z");

test("an unknown range is the last 7 days", () => {
  assert.equal(parseRange("nope"), "7d");
  assert.equal(parseRange(undefined), "7d");
  assert.equal(parseRange("thisMonth"), "thisMonth");
});

test("today is the business's day, not the UTC day", () => {
  const p = buildPeriod("7d", MX, LATE, null);
  assert.equal(p.toKey, "2026-12-28");
  assert.equal(p.fromKey, "2026-12-22");
  assert.equal(p.start.toISOString(), "2026-12-22T06:00:00.000Z");
  assert.equal(p.end.toISOString(), "2026-12-29T06:00:00.000Z");
  assert.equal(p.bucketKeys.length, 7);
  assert.equal(p.granularity, "day");
});

test("the previous period has the same length and ends where this one starts", () => {
  const p = buildPeriod("30d", MX, LATE, null);
  assert.equal(p.previous?.toKey, "2026-11-28");
  assert.equal(p.previous?.fromKey, "2026-10-30");
  assert.equal(p.previous?.end.getTime(), p.start.getTime());
});

test("this month compares against the same days of the month before, clamped to its length", () => {
  const p = buildPeriod("thisMonth", MX, new Date("2026-03-30T18:00:00.000Z"), null);
  assert.equal(p.fromKey, "2026-03-01");
  assert.equal(p.previous?.fromKey, "2026-02-01");
  assert.equal(p.previous?.toKey, "2026-02-28");
});

test("all time starts at the first record, has no previous period and groups by month when long", () => {
  const p = buildPeriod("allTime", MX, LATE, "2025-03-10");
  assert.equal(p.fromKey, "2025-03-10");
  assert.equal(p.previous, null);
  assert.equal(p.granularity, "month");
  assert.equal(p.bucketKeys[0], "2025-03-01");
  assert.equal(p.bucketKeys.at(-1), "2026-12-01");
});

test("all time with no record is the last 7 days", () => {
  assert.equal(buildPeriod("allTime", MX, LATE, null).fromKey, "2026-12-22");
});

test("a few months group by week, starting on Monday", () => {
  const p = buildPeriod("allTime", MX, LATE, "2026-10-01");
  assert.equal(p.granularity, "week");
  assert.equal(p.bucketKeys[0], "2026-09-28");
  assert.equal(bucketOf("2026-10-04", p), "2026-09-28");
  assert.equal(bucketOf("2026-10-05", p), "2026-10-05");
});

test("a day outside the period has no bucket", () => {
  const p = buildPeriod("7d", MX, LATE, null);
  assert.equal(bucketOf("2026-12-21", p), null);
  assert.equal(bucketOf("2026-12-29", p), null);
});
