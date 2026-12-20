// Ticket #225: FullCalendar v6 without a time zone plugin treats a named zone as UTC, so the calendar runs in "UTC"
// and every time it shows is the business's wall clock written without an offset. These helpers are the only bridge
// between that wall clock and the stored instants (through src/lib/clinic-time.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calendarBusinessHours,
  durationMinutesOf,
  instantOfWall,
  rangeOfView,
  wallEndOf,
  wallOf,
} from "../src/lib/agenda-wall-time";
import { DEFAULT_BUSINESS_HOURS, type BusinessHours } from "../src/lib/business-hours";

const CANCUN = "America/Cancun"; // UTC-5 all year
const NEW_YORK = "America/New_York"; // UTC-5 in winter, UTC-4 in summer

test("an instant shows at the business's own hour, never the browser's", () => {
  assert.equal(wallOf("2026-12-21T15:00:00.000Z", CANCUN), "2026-12-21T10:00:00");
  assert.equal(wallOf(new Date("2026-07-01T15:00:00.000Z"), NEW_YORK), "2026-07-01T11:00:00");
});

test("an evening visit stays on its own business day", () => {
  assert.equal(wallOf("2026-12-22T02:30:00.000Z", CANCUN), "2026-12-21T21:30:00");
});

test("the end is the start plus the duration, on the wall clock", () => {
  assert.equal(wallEndOf("2026-12-21T15:00:00.000Z", 45, CANCUN), "2026-12-21T10:45:00");
});

test("over a daylight saving change the end keeps the visit's length on screen and back", () => {
  // New York falls back at 02:00 on 2026-11-01: a 01:30 visit of 60 minutes ends at 02:30 on the wall clock.
  const start = "2026-11-01T05:30:00.000Z"; // 01:30 EDT
  const end = wallEndOf(start, 60, NEW_YORK);
  assert.equal(end, "2026-11-01T02:30:00");
  const onScreen = durationMinutesOf(new Date(`${wallOf(start, NEW_YORK)}Z`), new Date(`${end}Z`));
  assert.equal(onScreen, 60);
});

test("a dropped time (read with UTC getters) becomes the business instant", () => {
  // FullCalendar hands back a Date whose UTC fields are the wall clock.
  const dropped = new Date("2026-12-22T11:30:00.000Z");
  assert.equal(new Date(instantOfWall(dropped, CANCUN)).toISOString(), "2026-12-22T16:30:00.000Z");
  assert.equal(new Date(instantOfWall(dropped, NEW_YORK)).toISOString(), "2026-12-22T16:30:00.000Z");
  const summer = new Date("2026-07-22T11:30:00.000Z");
  assert.equal(new Date(instantOfWall(summer, NEW_YORK)).toISOString(), "2026-07-22T15:30:00.000Z");
});

test("wall time and instant go round trip", () => {
  const iso = "2026-12-21T23:30:00.000Z";
  const wall = wallOf(iso, CANCUN);
  assert.equal(new Date(instantOfWall(new Date(`${wall}Z`), CANCUN)).toISOString(), iso);
});

test("the visible range is the business days the view shows (its end is exclusive)", () => {
  const week = rangeOfView(new Date("2026-12-28T00:00:00Z"), new Date("2027-01-04T00:00:00Z"));
  assert.deepEqual(week, { from: "2026-12-28", to: "2027-01-03" });
  const day = rangeOfView(new Date("2026-12-21T00:00:00Z"), new Date("2026-12-22T00:00:00Z"));
  assert.deepEqual(day, { from: "2026-12-21", to: "2026-12-21" });
});

test("a resize gives whole minutes", () => {
  assert.equal(durationMinutesOf(new Date("2026-12-21T10:00:00Z"), new Date("2026-12-21T11:30:00Z")), 90);
});

test("business hours become the calendar's grey and white hours, one entry per block", () => {
  const hours: BusinessHours = {
    ...DEFAULT_BUSINESS_HOURS,
    sunday: [],
    monday: [{ start: "09:00", end: "13:00" }, { start: "15:00", end: "19:00" }],
    saturday: [{ start: "10:00", end: "14:00" }],
  };
  const blocks = calendarBusinessHours(hours);
  assert.ok(blocks.some((b) => b.daysOfWeek[0] === 1 && b.startTime === "09:00" && b.endTime === "13:00"));
  assert.ok(blocks.some((b) => b.daysOfWeek[0] === 1 && b.startTime === "15:00" && b.endTime === "19:00"));
  assert.ok(blocks.some((b) => b.daysOfWeek[0] === 6 && b.startTime === "10:00"));
  assert.ok(!blocks.some((b) => b.daysOfWeek[0] === 0), "a closed day has no block");
});
