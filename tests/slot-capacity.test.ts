// tests/slot-capacity.test.ts
// The single rule that says whether a time is free, with shared spaces (chairs, rooms, a nursing area).
// Real cases by vertical, then the negative cases that a shared space must not break.
import test from "node:test";
import assert from "node:assert/strict";
import { slotIsFree, type BusySpan, type PoolCapacity, type PoolUse } from "../src/lib/slot-capacity";

const DAY = Date.UTC(2026, 11, 14, 0, 0, 0);
const at = (h: number, m = 0): number => DAY + (h * 60 + m) * 60000;
const date = (h: number, m = 0): Date => new Date(at(h, m));

const NURSING = "r-nursing";
const CHAIRS = "r-chairs";
const ROOM = "r-room";
const use = (resourceId: string, units = 1): PoolUse => ({ resourceId, units });
const caps = (entries: Record<string, number>): PoolCapacity => new Map(Object.entries(entries));

let seq = 0;
/** A visit already booked. No pools = the exclusive lane (a consultation, as today). */
function visit(from: [number, number], to: [number, number], pools: PoolUse[] = [], patientKey?: string): BusySpan {
  seq += 1;
  return { start: at(...from), end: at(...to), appointmentId: `a${seq}`, pools, patientKey: patientKey ?? `p${seq}` };
}
/** An event the owner wrote by hand on the connected calendar. */
function calendarEvent(from: [number, number], to: [number, number]): BusySpan {
  seq += 1;
  return { start: at(...from), end: at(...to), externalEventId: `e${seq}` };
}
const free = (
  spans: BusySpan[],
  from: [number, number],
  to: [number, number],
  pools: PoolUse[],
  capacity: PoolCapacity = caps({}),
  opts?: Parameters<typeof slotIsFree>[5]
): boolean => slotIsFree(spans, date(...from), date(...to), { pools }, capacity, opts);

// ---- Real cases by vertical -------------------------------------------------------------------------------------

test("health: a vaccine waits while an exclusive consultation holds the doctor's hour", () => {
  const spans = [visit([10, 0], [10, 30])];
  assert.equal(free(spans, [10, 0], [10, 10], [use(NURSING)], caps({ [NURSING]: 2 })), false);
  assert.equal(free(spans, [10, 30], [10, 40], [use(NURSING)], caps({ [NURSING]: 2 })), true, "after the consultation");
});

test("health: an exclusive consultation is refused by vaccines at that time, and two consultations still clash", () => {
  const vaccines = [visit([10, 0], [10, 10], [use(NURSING)]), visit([10, 0], [10, 10], [use(NURSING)])];
  assert.equal(free(vaccines, [10, 0], [10, 30], []), false, "the doctor's hour is taken by the vaccines' visit too");
  assert.equal(free([visit([10, 0], [10, 30])], [10, 15], [10, 45], []), false);
});

test("health: a consultation that uses a room is not refused by vaccines in the nursing area", () => {
  const vaccines = [visit([10, 0], [10, 10], [use(NURSING)])];
  assert.equal(free(vaccines, [10, 0], [10, 30], [use(ROOM)], caps({ [ROOM]: 2 })), true);
});

test("exclusive: a colposcopy at 9:15 is refused by a consultation at 9:00 that uses a room (the bug of 2026-12-10)", () => {
  const consult = [visit([9, 0], [9, 30], [use(ROOM)])];
  assert.equal(free(consult, [9, 15], [9, 45], [], caps({ [ROOM]: 2 })), false);
  assert.equal(free(consult, [9, 30], [10, 0], [], caps({ [ROOM]: 2 })), true, "starts when the consultation ends");
});

test("exclusive: a colposcopy that ends when a consultation starts does not overlap it", () => {
  const consult = [visit([9, 30], [10, 0], [use(ROOM)])];
  assert.equal(free(consult, [9, 0], [9, 30], [], caps({ [ROOM]: 2 })), true);
});

test("health: the nursing area takes only as many vaccines at once as it has places", () => {
  const spans = [visit([10, 0], [10, 10], [use(NURSING)]), visit([10, 0], [10, 10], [use(NURSING)])];
  const capacity = caps({ [NURSING]: 2 });
  assert.equal(free(spans, [10, 0], [10, 10], [use(NURSING)], capacity), false);
  assert.equal(free(spans, [10, 10], [10, 20], [use(NURSING)], capacity), true);
});

test("barbershop: 3 chairs are shared by haircut, beard and dye", () => {
  const spans = [
    visit([10, 0], [10, 30], [use(CHAIRS)]), // haircut
    visit([10, 0], [10, 30], [use(CHAIRS)]), // haircut
    visit([10, 0], [11, 0], [use(CHAIRS)]), // dye
  ];
  const capacity = caps({ [CHAIRS]: 3 });
  assert.equal(free(spans, [10, 0], [10, 20], [use(CHAIRS)], capacity), false, "a 4th client at 10:00");
  assert.equal(free(spans, [10, 30], [10, 50], [use(CHAIRS)], capacity), true, "two chairs free after 10:30");
});

test("classes: with one room a class and a private session clash; with two rooms they do not", () => {
  const spans = [visit([18, 0], [19, 0], [use(ROOM)])];
  assert.equal(free(spans, [18, 0], [18, 50], [use(ROOM)], caps({ [ROOM]: 1 })), false);
  assert.equal(free(spans, [18, 0], [18, 50], [use(ROOM)], caps({ [ROOM]: 2 })), true);
});

test("pet care: grooming tables at the same time, and a full day of daycare with a cap of 15", () => {
  const tables = caps({ "r-tables": 3 });
  const baths = [0, 1, 2].map(() => visit([9, 0], [10, 0], [use("r-tables")]));
  assert.equal(free(baths, [9, 30], [10, 30], [use("r-tables")], tables), false);
  const daycare = Array.from({ length: 14 }, () => visit([8, 0], [16, 0], [use("r-day")]));
  assert.equal(free(daycare, [8, 0], [16, 0], [use("r-day")], caps({ "r-day": 15 })), true);
  assert.equal(free([...daycare, visit([8, 0], [16, 0], [use("r-day")])], [8, 0], [16, 0], [use("r-day")], caps({ "r-day": 15 })), false);
});

test("a service with several uses of one space takes them all", () => {
  const capacity = caps({ [CHAIRS]: 3 });
  const spans = [visit([10, 0], [10, 30], [use(CHAIRS)]), visit([10, 0], [10, 30], [use(CHAIRS)])];
  assert.equal(free(spans, [10, 0], [10, 30], [use(CHAIRS, 2)], capacity), false);
  assert.equal(free(spans, [10, 0], [10, 30], [use(CHAIRS, 1)], capacity), true);
  assert.equal(free([visit([10, 0], [10, 30], [use(CHAIRS, 2)])], [10, 0], [10, 30], [use(CHAIRS, 1)], capacity), true);
  assert.equal(free([visit([10, 0], [10, 30], [use(CHAIRS, 2)])], [10, 0], [10, 30], [use(CHAIRS, 2)], capacity), false);
});

// ---- Negative cases ---------------------------------------------------------------------------------------------

test("the count is of people at the same instant, not of visits that touch the time", () => {
  // A 10:00-10:10 and B 10:10-10:20 never overlap each other; a visit 10:05-10:15 touches both but never meets two.
  const spans = [visit([10, 0], [10, 10], [use(NURSING)]), visit([10, 10], [10, 20], [use(NURSING)])];
  assert.equal(free(spans, [10, 5], [10, 15], [use(NURSING)], caps({ [NURSING]: 1 })), false, "one place and each touched visit holds it");
  assert.equal(free(spans, [10, 5], [10, 15], [use(NURSING)], caps({ [NURSING]: 2 })), true, "two places: never more than one at once");
});

test("a visit that ends exactly when the new one starts does not overlap", () => {
  const spans = [visit([10, 0], [10, 30], [use(CHAIRS)])];
  assert.equal(free(spans, [10, 30], [11, 0], [use(CHAIRS)], caps({ [CHAIRS]: 1 })), true);
});

test("an event the owner wrote on the calendar blocks everything, shared or not", () => {
  const spans = [calendarEvent([10, 0], [11, 0])];
  assert.equal(free(spans, [10, 15], [10, 25], [use(NURSING)], caps({ [NURSING]: 5 })), false);
  assert.equal(free(spans, [10, 15], [10, 45], []), false);
  assert.equal(free(spans, [11, 0], [11, 30], []), true);
});

test("the same person cannot hold two overlapping visits", () => {
  const capacity = caps({ [NURSING]: 3 });
  const spans = [visit([10, 0], [10, 10], [use(NURSING)], "5215512345678")];
  assert.equal(free(spans, [10, 0], [10, 10], [use(NURSING)], capacity, { patientKey: "5215512345678" }), false);
  assert.equal(free(spans, [10, 0], [10, 10], [use(NURSING)], capacity, { patientKey: "5215587654321" }), true);
  assert.equal(free(spans, [10, 10], [10, 20], [use(NURSING)], capacity, { patientKey: "5215512345678" }), true);
});

test("a visit being moved does not block its own slot, by id or by calendar event", () => {
  const own = visit([10, 0], [10, 10], [use(NURSING)]);
  assert.equal(free([own], [10, 0], [10, 10], [use(NURSING)], caps({ [NURSING]: 1 }), { self: { appointmentId: own.appointmentId } }), true);
  const mirrored: BusySpan = { start: at(10, 0), end: at(10, 30), externalEventId: "ev-9" };
  assert.equal(free([mirrored], [10, 0], [10, 30], [], caps({}), { self: { externalEventId: "ev-9" } }), true);
});

test("#245: a visit whose event was moved holds its own hour, and the event holds its new hour", () => {
  const own = visit([10, 0], [10, 30]);
  const moved: BusySpan = { start: at(15, 0), end: at(15, 30), externalEventId: "ev-moved" };
  assert.equal(free([own, moved], [10, 0], [10, 30], []), false, "the old hour is still the visit's");
  assert.equal(free([own, moved], [15, 0], [15, 30], []), false, "the new hour is busy for anyone else");
  assert.equal(free([own, moved], [11, 0], [11, 30], []), true, "nothing else is blocked");
});

test("#245: moving the visit to where its own moved event is does not clash with that event", () => {
  const own = visit([10, 0], [10, 30]);
  const moved: BusySpan = { start: at(15, 0), end: at(15, 30), externalEventId: "ev-moved" };
  const self = { appointmentId: own.appointmentId, externalEventId: "ev-moved" };
  assert.equal(free([own, moved], [15, 0], [15, 30], [], caps({}), { self }), true);
  assert.equal(free([own, moved], [15, 0], [15, 30], []), false, "another visit still cannot take it");
});

test("a space the business no longer has counts as one place, never as unlimited", () => {
  const spans = [visit([10, 0], [10, 10], [use("r-deleted")])];
  assert.equal(free(spans, [10, 0], [10, 10], [use("r-deleted")], caps({})), false);
  assert.equal(free([], [10, 0], [10, 10], [use("r-deleted")], caps({})), true);
});

test("lowering a space's places never frees anything and does not touch visits already booked", () => {
  const spans = [0, 1, 2].map(() => visit([10, 0], [10, 30], [use(CHAIRS)]));
  assert.equal(free(spans, [10, 0], [10, 30], [use(CHAIRS)], caps({ [CHAIRS]: 1 })), false);
  assert.equal(free(spans, [10, 0], [10, 30], [use(CHAIRS)], caps({ [CHAIRS]: 4 })), true);
});

test("a visit with no service data (an old row) holds the exclusive lane and refuses a service with a space too", () => {
  const old: BusySpan = { start: at(10, 0), end: at(10, 30), appointmentId: "old" };
  assert.equal(free([old], [10, 0], [10, 30], []), false);
  assert.equal(free([old], [10, 0], [10, 30], [use(NURSING)], caps({ [NURSING]: 2 })), false);
});

test("with no spaces anywhere the rule is the old one: any overlap blocks", () => {
  // Oracle: the rule that existed before shared spaces.
  const oldRule = (spans: BusySpan[], s: number, e: number): boolean => !spans.some((p) => s < p.end && e > p.start);
  const cases: Array<[number, number][]> = [
    [],
    [[600, 630]],
    [[600, 630], [630, 660]],
    [[570, 600], [660, 690]],
    [[600, 720]],
  ];
  const windows: Array<[number, number]> = [[600, 630], [590, 610], [630, 660], [540, 570], [700, 760], [610, 620]];
  for (const set of cases) {
    const spans = set.map(([a, b]) => ({ start: DAY + a * 60000, end: DAY + b * 60000, appointmentId: `x${a}` }));
    for (const [s, e] of windows) {
      assert.equal(
        slotIsFree(spans, new Date(DAY + s * 60000), new Date(DAY + e * 60000), { pools: [] }, caps({})),
        oldRule(spans, DAY + s * 60000, DAY + e * 60000),
        `${JSON.stringify(set)} vs ${s}-${e}`
      );
    }
  }
});
