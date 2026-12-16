// What the WhatsApp agent asks about a day: one exact time, the first or last free time, or the next free times.
import test from "node:test";
import assert from "node:assert/strict";
import { slotQuery, weekdayNameEs, SLOTS_OFFERED_PER_REPLY } from "../src/lib/slot-query";

// A clinic open 09:00 to 20:00 every 30 minutes (grid); the free times are a subset.
const GRID = ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "16:00", "16:30", "17:00", "17:30", "18:00", "18:30", "19:00", "19:30"];

test("an exact free time is reported as free, with the nearest other free times", () => {
  const free = ["09:00", "10:00", "10:30", "11:00", "12:00", "18:00"];
  const result = slotQuery({ grid: GRID, free, time: "10:00" });
  assert.deepEqual(result.requested, { time: "10:00", status: "free" });
  assert.deepEqual(result.availableSlots, ["09:00", "10:30", "11:00"]);
  assert.equal(result.hasMore, false);
});

test("an exact taken time is reported as taken, with the three nearest free times", () => {
  const free = ["09:00", "10:30", "11:00", "12:00", "18:00", "18:30"];
  const result = slotQuery({ grid: GRID, free, time: "10:00" });
  assert.deepEqual(result.requested, { time: "10:00", status: "taken" });
  assert.deepEqual(result.availableSlots, ["09:00", "10:30", "11:00"]);
});

test("a time the business does not open at is reported as closed", () => {
  const free = ["09:00", "18:00"];
  const result = slotQuery({ grid: GRID, free, time: "20:00" });
  assert.deepEqual(result.requested, { time: "20:00", status: "closed" });
  assert.deepEqual(result.availableSlots, ["18:00", "09:00"].sort());
});

test("an 18:00 request is answered for 18:00 itself, not for the hours after it", () => {
  const free = ["16:00", "18:00", "18:30", "19:30"];
  const result = slotQuery({ grid: GRID, free, time: "18:00" });
  assert.equal(result.requested?.status, "free");
  assert.ok(result.availableSlots.includes("18:00") === false, "the requested time is not repeated as an alternative");
  assert.deepEqual(result.availableSlots, ["16:00", "18:30", "19:30"]);
});

test("edge first returns the earliest free time of the day", () => {
  const result = slotQuery({ grid: GRID, free: ["11:00", "16:00", "19:30"], edge: "first" });
  assert.equal(result.edgeTime, "11:00");
  assert.deepEqual(result.availableSlots, ["11:00"]);
  assert.equal(result.requested, null);
});

test("edge last returns the latest free time, so 'lo mas tarde' is 19:30 when 19:30 is free", () => {
  const result = slotQuery({ grid: GRID, free: ["11:00", "18:30", "19:30"], edge: "last" });
  assert.equal(result.edgeTime, "19:30");
  assert.deepEqual(result.availableSlots, ["19:30"]);
});

test("edge with no free time returns null and nothing to offer", () => {
  const result = slotQuery({ grid: GRID, free: [], edge: "last" });
  assert.equal(result.edgeTime, null);
  assert.deepEqual(result.availableSlots, []);
});

test("after is exclusive and pages the next free times", () => {
  const free = ["09:00", "10:00", "10:30", "11:00", "11:30", "12:00"];
  const first = slotQuery({ grid: GRID, free });
  assert.deepEqual(first.availableSlots, ["09:00", "10:00", "10:30"]);
  assert.equal(first.hasMore, true);
  const next = slotQuery({ grid: GRID, free, after: "10:30" });
  assert.deepEqual(next.availableSlots, ["11:00", "11:30", "12:00"]);
  assert.equal(next.hasMore, false);
});

test("after equal to a free time does not return that time", () => {
  const result = slotQuery({ grid: GRID, free: ["18:00", "18:30"], after: "18:00" });
  assert.deepEqual(result.availableSlots, ["18:30"]);
});

test("the default limit is the number of hours offered per reply", () => {
  assert.equal(SLOTS_OFFERED_PER_REPLY, 3);
  const free = ["09:00", "09:30", "10:00", "10:30"];
  assert.equal(slotQuery({ grid: GRID, free }).availableSlots.length, 3);
});

test("the input is not changed", () => {
  const free = ["10:30", "09:00"];
  const grid = [...GRID];
  slotQuery({ grid, free, time: "10:00" });
  assert.deepEqual(free, ["10:30", "09:00"]);
  assert.deepEqual(grid, GRID);
});

test("weekdayNameEs names the day of a real date and rejects a date that does not exist", () => {
  // 2026-11-17 is a Tuesday (martes); 2026-11-15 is a Sunday.
  assert.equal(weekdayNameEs("2026-11-17"), "martes");
  assert.equal(weekdayNameEs("2026-11-15"), "domingo");
  assert.equal(weekdayNameEs("2026-11-14"), "sábado");
  assert.equal(weekdayNameEs("2026-02-30"), null);
  assert.equal(weekdayNameEs("17/11/2026"), null);
});

// Plan bot-libres-primero (owner, 16-dic): when a service can share its time (a space with places), the bot offers
// first the times with no other visit at all ("clear"); shared times only fill the list. Fictitious data.
import { readFileSync } from "node:fs";
import { overlapsSameSpace } from "../src/lib/slot-capacity";

test("free first: three clear times are offered before any shared time", () => {
  const free = ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30"];
  const result = slotQuery({ grid: GRID, free, clear: ["09:30", "11:00", "11:30"] });
  assert.deepEqual(result.availableSlots, ["09:30", "11:00", "11:30"]);
  // Nothing after 11:30: the next page (after = 11:30, as the agent asks) would be empty, so there is no "more".
  assert.equal(result.hasMore, false);
});

test("free first: shared times only fill the list when the clear ones run short, shown in time order", () => {
  const free = ["09:00", "10:00", "10:30", "11:00"];
  const result = slotQuery({ grid: GRID, free, clear: ["09:00", "11:00"] });
  assert.deepEqual(result.availableSlots, ["09:00", "10:00", "11:00"]);
  assert.equal(result.hasMore, false);
});

test("free first: with no clear time left, the shared times are offered as before", () => {
  const free = ["10:00", "10:30", "11:00"];
  assert.deepEqual(slotQuery({ grid: GRID, free, clear: [] }).availableSlots, ["10:00", "10:30", "11:00"]);
});

test("free first: the first and last time of the day are clear ones when there are any", () => {
  const free = ["09:00", "10:00", "17:00", "18:00"];
  const clear = ["10:00", "17:00"];
  assert.equal(slotQuery({ grid: GRID, free, clear, edge: "first" }).edgeTime, "10:00");
  assert.equal(slotQuery({ grid: GRID, free, clear, edge: "last" }).edgeTime, "17:00");
  assert.equal(slotQuery({ grid: GRID, free, clear: [], edge: "first" }).edgeTime, "09:00");
});

test("free first: an exact time that is only free shared is accepted; its alternatives are clear ones first", () => {
  const free = ["09:00", "09:30", "10:00", "10:30", "11:00", "12:00"];
  const result = slotQuery({ grid: GRID, free, clear: ["09:00", "12:00"], time: "10:00" });
  assert.deepEqual(result.requested, { time: "10:00", status: "free" });
  assert.deepEqual(result.availableSlots, ["09:00", "09:30", "12:00"]);
});

test("free first: 'more times' keeps the order, clear before shared, never repeating the ones offered", () => {
  const free = ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30"];
  const result = slotQuery({ grid: GRID, free, clear: ["09:00", "09:30", "10:00", "11:30"], after: "09:30" });
  assert.deepEqual(result.availableSlots, ["10:00", "10:30", "11:30"]);
  assert.equal(result.hasMore, false);
});

test("free first: hasMore is true only when the next page (after = the last time offered) has something", () => {
  // Review of 16-dic: shared 09:00 and 10:00, clear 09:30, 15:00 and 16:00.
  const free = ["09:00", "09:30", "10:00", "16:00", "16:30"];
  const first = slotQuery({ grid: GRID, free: ["09:00", "09:30", "10:00", "16:00", "16:30"], clear: ["09:30", "16:00", "16:30"] });
  assert.deepEqual(first.availableSlots, ["09:30", "16:00", "16:30"]);
  assert.equal(first.hasMore, false);
  assert.deepEqual(slotQuery({ grid: GRID, free, clear: ["09:30", "16:00", "16:30"], after: "16:30" }).availableSlots, []);
  // With clear times later in the day, the next page is never empty when hasMore says true.
  const day = ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00"];
  const clear = ["09:30", "10:30", "11:00", "11:30", "12:00"];
  const page1 = slotQuery({ grid: GRID, free: day, clear });
  assert.deepEqual(page1.availableSlots, ["09:30", "10:30", "11:00"]);
  assert.equal(page1.hasMore, true);
  const page2 = slotQuery({ grid: GRID, free: day, clear, after: page1.availableSlots[2] });
  assert.deepEqual(page2.availableSlots, ["11:30", "12:00"]);
  assert.equal(page2.hasMore, false);
});

test("overlapsSameSpace: only a visit of the same space makes the time shared; other spaces, touching, events and itself do not", () => {
  const at = (hhmm: string) => new Date(`2026-12-19T${hhmm}:00Z`).getTime();
  const roomA = { pools: [{ resourceId: "room-a", units: 1 }] };
  const visitA = { start: at("10:00"), end: at("10:30"), appointmentId: "a1", ...roomA };
  const visitB = { start: at("11:00"), end: at("11:30"), appointmentId: "b1", pools: [{ resourceId: "room-b", units: 1 }] };
  const event = { start: at("12:00"), end: at("13:00"), externalEventId: "e1" };
  const window = (from: string, to: string) => [new Date(at(from)), new Date(at(to))] as const;
  const spans = [visitA, visitB, event];
  assert.equal(overlapsSameSpace(spans, ...window("10:05", "10:10"), roomA), true);
  assert.equal(overlapsSameSpace(spans, ...window("11:05", "11:10"), roomA), false, "another room shares nothing");
  assert.equal(overlapsSameSpace(spans, ...window("10:30", "10:35"), roomA), false, "touching is not crossing");
  assert.equal(overlapsSameSpace(spans, ...window("12:00", "12:05"), roomA), false, "events already make it not free");
  assert.equal(overlapsSameSpace([visitA], ...window("10:00", "10:30"), roomA, { appointmentId: "a1" }), false);
  // A service with no space: any free time is clear already.
  assert.equal(overlapsSameSpace(spans, ...window("10:05", "10:10"), { pools: [] }), false);
});

test("wiring: the bot route passes the clear times to slotQuery", () => {
  const route = readFileSync("src/app/api/internal/bot/availability/route.ts", "utf8");
  assert.match(route, /sharesSpace\(busy, slot\.start, slot\.end\)/);
  assert.match(route, /slotQuery\(\{[^}]*\bclear,/);
});
