// tests/native-calendar-mismatch-marks.test.ts
// Ticket #245, D2: which visits of the agenda carry the warning, and how an event missing from the range read is looked
// up by id (with a cap per request). Pure: the lookup is injected, so no Google and no database are needed.
// Run with: npx tsx --test tests/native-calendar-mismatch-marks.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { nativeMismatchMarks, NATIVE_MISMATCH_READ_CAP } from "../src/lib/native-calendar-mismatch-marks";

const NOW = new Date("2026-12-20T18:00:00.000Z");
const DAY = 86_400_000;
let seq = 0;
function visit(offsetDays: number, extra: Record<string, unknown> = {}) {
  seq += 1;
  return {
    id: `v${seq}`,
    appointmentDate: new Date(NOW.getTime() + offsetDays * DAY),
    durationMinutes: 60,
    status: "CONFIRMED",
    deletedAt: null,
    bookingChannel: "WHATSAPP",
    externalProvider: "GOOGLE",
    externalEventId: `ev-${seq}`,
    ...extra,
  };
}
const eventOf = (v: { appointmentDate: Date; durationMinutes: number }, extra: Record<string, unknown> = {}) => ({
  status: "confirmed",
  start: { dateTime: v.appointmentDate.toISOString() },
  end: { dateTime: new Date(v.appointmentDate.getTime() + v.durationMinutes * 60_000).toISOString() },
  ...extra,
});
const noRead = async (): Promise<any> => {
  throw new Error("must not read");
};

test("Google was not read at all: no warning and no lookup", async () => {
  const marks = await nativeMismatchMarks({ visits: [visit(1)], facts: null, now: NOW, readEvent: noRead });
  assert.equal(marks.size, 0);
});

test("an event in the range read that still matches says nothing and costs no lookup", async () => {
  const v = visit(1);
  const marks = await nativeMismatchMarks({ visits: [v], facts: new Map([[v.externalEventId, eventOf(v)]]), now: NOW, readEvent: noRead });
  assert.equal(marks.size, 0);
});

test("an event in the range read at another hour warns 'time' without a lookup", async () => {
  const v = visit(1);
  const moved = { ...eventOf(v), start: { dateTime: "2026-12-25T21:00:00.000Z" }, end: { dateTime: "2026-12-25T22:00:00.000Z" } };
  const marks = await nativeMismatchMarks({ visits: [v], facts: new Map([[v.externalEventId, moved]]), now: NOW, readEvent: noRead });
  assert.equal(marks.get(v.id)?.kind, "time");
});

test("a cancelled event in the range read warns 'absent' without a lookup", async () => {
  const v = visit(1);
  const marks = await nativeMismatchMarks({ visits: [v], facts: new Map([[v.externalEventId, eventOf(v, { status: "cancelled" })]]), now: NOW, readEvent: noRead });
  assert.equal(marks.get(v.id)?.kind, "absent");
});

test("an event missing from the range read is looked up by id: gone means 'absent'", async () => {
  const v = visit(1);
  const asked: string[] = [];
  const marks = await nativeMismatchMarks({
    visits: [v],
    facts: new Map(),
    now: NOW,
    readEvent: async (id) => (asked.push(id), null),
  });
  assert.deepEqual(asked, [v.externalEventId]);
  assert.equal(marks.get(v.id)?.kind, "absent");
});

test("a missing event found by id at another month still warns 'time'; found at its hour says nothing", async () => {
  const moved = visit(1);
  const fine = visit(2);
  const far = { ...eventOf(moved), start: { dateTime: "2027-03-01T15:00:00.000Z" }, end: { dateTime: "2027-03-01T16:00:00.000Z" } };
  const marks = await nativeMismatchMarks({
    visits: [moved, fine],
    facts: new Map(),
    now: NOW,
    readEvent: async (id) => (id === moved.externalEventId ? far : eventOf(fine)),
  });
  assert.equal(marks.get(moved.id)?.kind, "time");
  assert.equal(marks.has(fine.id), false);
});

test("a lookup that fails marks nothing for that visit and never throws", async () => {
  const v = visit(1);
  const marks = await nativeMismatchMarks({ visits: [v], facts: new Map(), now: NOW, readEvent: async () => { throw new Error("google down"); } });
  assert.equal(marks.size, 0);
});

test("visits that are not watched are skipped without a lookup: cancelled, past, deleted, imported, unlinked", async () => {
  const rows = [
    visit(1, { status: "CANCELLED" }),
    visit(-1),
    visit(1, { deletedAt: new Date() }),
    visit(1, { bookingChannel: "IMPORT" }),
    visit(1, { externalEventId: null }),
  ];
  const marks = await nativeMismatchMarks({ visits: rows, facts: new Map(), now: NOW, readEvent: noRead });
  assert.equal(marks.size, 0);
});

test("a business that changed Google account: every visit warns 'absent', reads stop at the cap, nearest visits first, nothing is created", async () => {
  const total = NATIVE_MISMATCH_READ_CAP + 10;
  const rows = Array.from({ length: total }, (_, i) => visit(total - i)); // farthest first on purpose
  let reads = 0;
  const marks = await nativeMismatchMarks({ visits: rows, facts: new Map(), now: NOW, readEvent: async () => (reads++, null) });
  assert.equal(reads, NATIVE_MISMATCH_READ_CAP);
  assert.equal(marks.size, NATIVE_MISMATCH_READ_CAP);
  const nearest = [...rows].sort((a, b) => a.appointmentDate.getTime() - b.appointmentDate.getTime()).slice(0, NATIVE_MISMATCH_READ_CAP);
  for (const v of nearest) assert.equal(marks.get(v.id)?.kind, "absent");
});

test("the cap counts lookups, not visits already answered by the range read", async () => {
  const answered = Array.from({ length: NATIVE_MISMATCH_READ_CAP + 5 }, (_, i) => visit(i + 1));
  const facts = new Map(answered.map((v) => [v.externalEventId, eventOf(v, { status: "cancelled" })] as const));
  const lone = visit(500);
  const marks = await nativeMismatchMarks({ visits: [...answered, lone], facts, now: NOW, readEvent: async () => null });
  assert.equal(marks.size, answered.length + 1);
});

test("a visit whose Google write failed on a move (event left at the old hour) warns 'time' with that old hour", async () => {
  const v = visit(3);
  const oldHour = { ...eventOf(v), start: { dateTime: "2026-12-21T22:00:00.000Z" }, end: { dateTime: "2026-12-21T23:00:00.000Z" } };
  const marks = await nativeMismatchMarks({ visits: [v], facts: new Map([[v.externalEventId, oldHour]]), now: NOW, readEvent: noRead });
  assert.deepEqual(marks.get(v.id), { kind: "time", eventStart: "2026-12-21T22:00:00.000Z", eventEnd: "2026-12-21T23:00:00.000Z" });
});
