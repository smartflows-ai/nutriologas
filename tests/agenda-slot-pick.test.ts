// Ticket #225 (owner, 2026-12-20): a tap on the agenda calendar marks the spot and a card confirms it first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { slotPickFacts } from "../src/lib/agenda-slot-pick";
import { DEFAULT_BUSINESS_HOURS, type BusinessHours } from "../src/lib/business-hours";

const ZONE = "America/Monterrey";
// Thursday 17 December 2026, 10:00 on the business clock.
const NOW = new Date("2026-12-17T16:00:00Z");
const SPLIT: BusinessHours = { ...DEFAULT_BUSINESS_HOURS, thursday: [{ start: "09:00", end: "13:00" }, { start: "15:00", end: "19:00" }] };

test("a time to come inside the opening hours offers a new visit", () => {
  assert.deepEqual(slotPickFacts({ day: "2026-12-17", time: "10:30" }, SPLIT, NOW, ZONE, true), { isPast: false, outsideHours: false, canCreate: true });
});

test("a time already gone offers none, today or before", () => {
  assert.equal(slotPickFacts({ day: "2026-12-17", time: "09:30" }, SPLIT, NOW, ZONE, true).canCreate, false);
  assert.equal(slotPickFacts({ day: "2026-12-16", time: "12:00" }, SPLIT, NOW, ZONE, true).isPast, true);
  assert.equal(slotPickFacts({ day: "2026-12-16", time: null }, SPLIT, NOW, ZONE, true).canCreate, false);
});

test("today as a whole day has not passed", () => {
  assert.equal(slotPickFacts({ day: "2026-12-17", time: null }, SPLIT, NOW, ZONE, true).isPast, false);
});

test("the lunch break, the evening and a closed day are outside the hours; the end of a block is outside", () => {
  assert.equal(slotPickFacts({ day: "2026-12-17", time: "13:30" }, SPLIT, NOW, ZONE, true).outsideHours, true);
  assert.equal(slotPickFacts({ day: "2026-12-17", time: "19:00" }, SPLIT, NOW, ZONE, true).outsideHours, true);
  assert.equal(slotPickFacts({ day: "2026-12-17", time: "15:00" }, SPLIT, NOW, ZONE, true).outsideHours, false);
  assert.equal(slotPickFacts({ day: "2026-12-20", time: null }, SPLIT, NOW, ZONE, true).outsideHours, true);
  assert.equal(slotPickFacts({ day: "2026-12-20", time: "10:00" }, SPLIT, NOW, ZONE, true).outsideHours, true);
});

test("outside the hours still offers a new visit: the form decides who may book there", () => {
  assert.equal(slotPickFacts({ day: "2026-12-17", time: "20:00" }, SPLIT, NOW, ZONE, true).canCreate, true);
});

test("without hours read yet nothing is called outside; without permission nothing is offered", () => {
  assert.equal(slotPickFacts({ day: "2026-12-20", time: "10:00" }, null, NOW, ZONE, true).outsideHours, false);
  assert.equal(slotPickFacts({ day: "2026-12-18", time: "10:00" }, SPLIT, NOW, ZONE, false).canCreate, false);
});

test("wiring: a tap marks the spot and opens the card; the form opens only from the card", () => {
  const calendar = readFileSync(join(process.cwd(), "src/components/admin/appointments/calendar/AgendaCalendar.tsx"), "utf8");
  assert.match(calendar, /setPick\(/);
  assert.match(calendar, /display: "background"/);
  assert.match(calendar, /<SlotPickCard/);
  assert.doesNotMatch(calendar, /onDateClick[\s\S]{0,200}onCreateAt\(\{/);
  assert.match(calendar, /paused: paused \|\| openId !== null \|\| pick !== null/);
});
