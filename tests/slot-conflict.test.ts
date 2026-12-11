// tests/slot-conflict.test.ts
// Why a time is refused, so the panel can say it (each reason has its own message). The reasons come from the same
// rule as slotIsFree: a time is free exactly when there is no reason.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { slotConflictOf, slotIsFree, type BusySpan, type PoolCapacity, type PoolUse } from "../src/lib/slot-capacity";

const DAY = Date.UTC(2026, 11, 14, 0, 0, 0);
const at = (h: number, m = 0): number => DAY + (h * 60 + m) * 60000;
const date = (h: number, m = 0): Date => new Date(at(h, m));
const use = (resourceId: string, units = 1): PoolUse => ({ resourceId, units });
const caps = (entries: Record<string, number>): PoolCapacity => new Map(Object.entries(entries));
const NURSING = "r-nursing";
const CHAIRS = "r-chairs";

let seq = 0;
function visit(from: [number, number], to: [number, number], pools: PoolUse[] = [], patientKey?: string): BusySpan {
  seq += 1;
  return { start: at(...from), end: at(...to), appointmentId: `a${seq}`, pools, patientKey: patientKey ?? `p${seq}` };
}
function calendarEvent(from: [number, number], to: [number, number]): BusySpan {
  seq += 1;
  return { start: at(...from), end: at(...to), externalEventId: `e${seq}` };
}

test("exclusive service: a consultation already at 10:00 is refused as exclusive_busy", () => {
  const spans = [visit([10, 0], [10, 30])];
  assert.equal(slotConflictOf(spans, date(10), date(10, 30), { pools: [] }, caps({})), "exclusive_busy");
});

test("shared service: a full nursing area is refused as space_full", () => {
  const spans = [visit([10, 0], [10, 10], [use(NURSING)]), visit([10, 0], [10, 10], [use(NURSING)])];
  assert.equal(slotConflictOf(spans, date(10), date(10, 10), { pools: [use(NURSING)] }, caps({ [NURSING]: 2 })), "space_full");
});

test("shared service: an exclusive consultation at the same hour refuses it (exclusive_busy)", () => {
  const spans = [visit([10, 0], [10, 30])];
  assert.equal(slotConflictOf(spans, date(10), date(10, 10), { pools: [use(NURSING)] }, caps({ [NURSING]: 2 })), "exclusive_busy");
});

test("a hand-written calendar event blocks both lanes as calendar_event", () => {
  const spans = [calendarEvent([10, 0], [11, 0])];
  assert.equal(slotConflictOf(spans, date(10), date(10, 10), { pools: [] }, caps({})), "calendar_event");
  assert.equal(slotConflictOf(spans, date(10), date(10, 10), { pools: [use(NURSING)] }, caps({ [NURSING]: 2 })), "calendar_event");
});

test("the same person already holding an overlapping visit is same_patient, even with free places", () => {
  const spans = [visit([10, 0], [10, 10], [use(NURSING)], "5571008042")];
  const reason = slotConflictOf(spans, date(10), date(10, 10), { pools: [use(NURSING)] }, caps({ [NURSING]: 3 }), { patientKey: "5571008042" });
  assert.equal(reason, "same_patient");
});

test("reasons follow a fixed order: calendar before the patient, the patient before the places", () => {
  const spans = [calendarEvent([10, 0], [11, 0]), visit([10, 0], [10, 10], [use(NURSING)], "5571008042")];
  assert.equal(slotConflictOf(spans, date(10), date(10, 10), { pools: [use(NURSING)] }, caps({ [NURSING]: 1 }), { patientKey: "5571008042" }), "calendar_event");
});

test("a space with unknown places counts as one place: a second visit is space_full", () => {
  const spans = [visit([10, 0], [10, 10], [use("r-gone")])];
  assert.equal(slotConflictOf(spans, date(10), date(10, 10), { pools: [use("r-gone")] }, caps({})), "space_full");
});

test("slotIsFree is exactly 'no conflict' for every case above", () => {
  const cases: [BusySpan[], { pools: PoolUse[] }, PoolCapacity][] = [
    [[visit([10, 0], [10, 30])], { pools: [] }, caps({})],
    [[visit([10, 0], [10, 10], [use(NURSING)]), visit([10, 0], [10, 10], [use(NURSING)])], { pools: [use(NURSING)] }, caps({ [NURSING]: 2 })],
    [[visit([10, 0], [10, 30])], { pools: [use(NURSING)] }, caps({ [NURSING]: 2 })],
    [[], { pools: [use(CHAIRS)] }, caps({ [CHAIRS]: 3 })],
  ];
  for (const [spans, service, capacity] of cases) {
    const reason = slotConflictOf(spans, date(10), date(10, 10), service, capacity);
    assert.equal(slotIsFree(spans, date(10), date(10, 10), service, capacity), reason === null);
  }
});

test("every reason the rule can give has a message in es and en, and the form accepts it", () => {
  const es = readFileSync("src/i18n/es.ts", "utf8");
  const en = readFileSync("src/i18n/en.ts", "utf8");
  const types = readFileSync("src/i18n/types.ts", "utf8");
  const form = readFileSync("src/components/admin/appointments/useAppointmentForm.ts", "utf8");
  const panel = readFileSync("src/lib/panel-appointments-core.ts", "utf8");
  const codes = ["slot_unavailable", "slot_calendar_busy", "slot_same_patient", "slot_space_full"];
  for (const code of codes) {
    assert.match(es, new RegExp(`\\n\\s+${code}: "`), `es ${code}`);
    assert.match(en, new RegExp(`\\n\\s+${code}: "`), `en ${code}`);
    assert.match(types, new RegExp(`${code}: string`), `types ${code}`);
    assert.ok(panel.includes(`"${code}"`), `panel emits ${code}`);
    assert.ok(form.includes(`"${code}"`), `form accepts ${code}`);
  }
});

test("the space endpoint's missing-space answer has a message too", () => {
  const es = readFileSync("src/i18n/es.ts", "utf8");
  const en = readFileSync("src/i18n/en.ts", "utf8");
  assert.match(es, /\n\s+space_not_found: "/);
  assert.match(en, /\n\s+space_not_found: "/);
});
