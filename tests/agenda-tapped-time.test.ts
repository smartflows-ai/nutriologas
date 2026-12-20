// Ticket #225 (arch review, part 2): a tapped time is either visible as chosen in the form, or let go and said.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tappedTimeOutcome } from "../src/lib/agenda-tapped-time";

const grid = [
  { time: "10:00", available: true },
  { time: "11:00", available: false },
  { time: "12:00", available: true },
];

test("a free time of the grid shows as chosen", () => {
  assert.equal(tappedTimeOutcome("10:00", grid, false), "selected");
  assert.equal(tappedTimeOutcome("10:00", grid, true), "selected");
});

test("a time between the grid's times, or a taken one, is let go for staff", () => {
  assert.equal(tappedTimeOutcome("10:30", grid, false), "dropped");
  assert.equal(tappedTimeOutcome("11:00", grid, false), "dropped");
  assert.equal(tappedTimeOutcome("10:00", [], false), "dropped");
});

test("the owner keeps it in view as a typed time", () => {
  assert.equal(tappedTimeOutcome("10:30", grid, true), "manual");
  assert.equal(tappedTimeOutcome("11:00", grid, true), "manual");
});

test("the form applies the rule once the free times of the tapped day load, and says it", () => {
  const hook = readFileSync(join(process.cwd(), "src/components/admin/appointments/useAppointmentForm.ts"), "utf8");
  const panel = readFileSync(join(process.cwd(), "src/components/admin/appointments/AppointmentFormPanel.tsx"), "utf8");
  assert.match(hook, /tappedTimeOutcome\(slot\.time, slots, canOverbook\)/);
  assert.match(hook, /setTappedUnavailable\(slot\.time\)/);
  assert.match(panel, /f\.tappedUnavailable &&/);
});
