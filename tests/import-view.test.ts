// tests/import-view.test.ts
// Ticket #201: what the import table shows for each event of the business's main calendar. What is not an
// appointment is hidden by its shape (all-day; repeating series with no phone), never by its color. Overlap warnings
// count only what can be another person: an active visit of the app, or another event the table shows.
// Run with: npx tsx --test tests/import-view.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { buildImportView, overlapsShownEvent } from "../src/lib/import-view";

const NOW = new Date("2026-12-01T18:00:00.000Z");

let seq = 0;
function ev(overrides: Record<string, unknown> = {}) {
  seq++;
  return {
    id: `e${seq}`,
    status: "confirmed",
    summary: `Paciente ${seq}`,
    updated: "2026-11-20T10:00:00.000Z",
    start: { dateTime: "2026-12-10T16:00:00.000Z" },
    end: { dateTime: "2026-12-10T16:30:00.000Z" },
    ...overrides,
  };
}

const view = (events: unknown[], extra: Partial<Parameters<typeof buildImportView>[0]> = {}) =>
  buildImportView({ events, linkedEventIds: new Set(), appBusy: [], now: NOW, defaultDial: "52", ...extra });

test("a timed event becomes a row with its times, duration, title and what the title pre-fills", () => {
  const e = ev({ summary: "Ana López 5550001234", description: "Notas", colorId: "4" });
  const [row] = view([e]).rows;
  assert.deepEqual(row, {
    eventId: e.id,
    start: "2026-12-10T16:00:00.000Z",
    end: "2026-12-10T16:30:00.000Z",
    durationMinutes: 30,
    updated: "2026-11-20T10:00:00.000Z",
    title: "Ana López 5550001234",
    notes: "Notas",
    colorId: "4",
    seriesId: null,
    isPast: false,
    prefill: { name: "Ana López", phone: "+525550001234", phoneAmbiguous: false },
    already: false,
    hidden: null,
    importable: true,
    overlapApp: false,
    overlapCalendar: false,
  });
});

test("an event that already ended is a past row", () => {
  const [row] = view([ev({ start: { dateTime: "2026-11-10T16:00:00.000Z" }, end: { dateTime: "2026-11-10T16:30:00.000Z" } })]).rows;
  assert.equal(row.isPast, true);
});

test("cancelled events and events without a start are left out", () => {
  assert.equal(view([ev({ status: "cancelled" }), ev({ start: undefined })]).rows.length, 0);
});

test("all-day events are hidden and never importable (an appointment has an hour)", () => {
  const [row] = view([ev({ start: { date: "2026-12-10" }, end: { date: "2026-12-11" } })]).rows;
  assert.equal(row.hidden, "all_day");
  assert.equal(row.importable, false);
});

test("a repeating series with no phone is hidden and grouped with its count", () => {
  const block = (day: number) =>
    ev({
      summary: "Bloque mañana",
      recurringEventId: "serie-1",
      start: { dateTime: `2026-12-${String(day).padStart(2, "0")}T15:00:00.000Z` },
      end: { dateTime: `2026-12-${String(day).padStart(2, "0")}T20:30:00.000Z` },
    });
  const result = view([block(10), block(11), block(12)]);
  assert.deepEqual(result.rows.map((r) => r.hidden), ["series", "series", "series"]);
  assert.deepEqual(result.series, [{ seriesId: "serie-1", title: "Bloque mañana", count: 3 }]);
});

test("a repeating appointment that carries a phone is a normal row", () => {
  const [row] = view([ev({ summary: "Ana López 5550001234", recurringEventId: "serie-2" })]).rows;
  assert.equal(row.hidden, null);
  assert.equal(row.seriesId, "serie-2");
});

test("an event some visit of the app already links is 'already there' and not importable", () => {
  const e = ev();
  const [row] = view([e], { linkedEventIds: new Set([e.id]) }).rows;
  assert.equal(row.already, true);
  assert.equal(row.importable, false);
});

test("overlap: an appointment inside a hidden repeating block gets no warning", () => {
  const blockEvent = ev({ summary: "Bloque", recurringEventId: "s", start: { dateTime: "2026-12-10T15:00:00.000Z" }, end: { dateTime: "2026-12-10T20:00:00.000Z" } });
  const visit = ev({ summary: "Ana López 5550001234" });
  const row = view([blockEvent, visit]).rows.find((r) => r.eventId === visit.id);
  assert.equal(row?.overlapCalendar, false);
});

test("overlap: two shown events with a phone at the same hour warn on both", () => {
  const a = ev({ summary: "Ana López 5550001234" });
  const b = ev({ summary: "Rosa Pérez 5550009876" });
  const rows = view([a, b]).rows;
  assert.deepEqual(rows.map((r) => r.overlapCalendar), [true, true]);
});

test("overlap: an all-day, cancelled or 'free' event never warns; an event never clashes with itself", () => {
  const visit = ev({ summary: "Ana López 5550001234" });
  const rows = view([
    visit,
    ev({ start: { date: "2026-12-10" }, end: { date: "2026-12-11" } }),
    ev({ status: "cancelled" }),
    ev({ transparency: "transparent" }),
  ]).rows;
  assert.equal(rows.find((r) => r.eventId === visit.id)?.overlapCalendar, false);
});

test("overlap: touching ends are not an overlap", () => {
  const a = ev({ summary: "Ana López 5550001234" });
  const b = ev({ summary: "Rosa Pérez 5550009876", start: { dateTime: "2026-12-10T16:30:00.000Z" }, end: { dateTime: "2026-12-10T17:00:00.000Z" } });
  assert.deepEqual(view([a, b]).rows.map((r) => r.overlapCalendar), [false, false]);
});

test("overlap: an active visit of the app at that hour warns (the event's own visit does not count)", () => {
  const e = ev();
  const appBusy = [{ start: Date.parse("2026-12-10T16:15:00.000Z"), end: Date.parse("2026-12-10T16:45:00.000Z"), externalEventId: null }];
  assert.equal(view([e], { appBusy }).rows[0].overlapApp, true);
  const own = [{ ...appBusy[0], externalEventId: e.id }];
  assert.equal(view([e], { appBusy: own }).rows[0].overlapApp, false);
});

test("colors: the ones this calendar uses, with how many events carry each; no color means the calendar's", () => {
  const result = view([ev({ colorId: "3" }), ev({ colorId: "3" }), ev({ colorId: "11" }), ev()]);
  assert.deepEqual(result.colors, [
    { colorId: "3", count: 2 },
    { colorId: "11", count: 1 },
    { colorId: null, count: 1 },
  ]);
});

test("an empty calendar gives an empty view", () => {
  assert.deepEqual(view([]), { rows: [], series: [], colors: [] });
});

test("server overlap check: the same rule as the table (shown events only, never itself)", () => {
  const own = ev({ summary: "Ana López 5550001234" });
  const block = ev({ summary: "Bloque", recurringEventId: "s" });
  const other = ev({ summary: "Rosa Pérez 5550009876" });
  const range = { start: new Date("2026-12-10T16:00:00.000Z"), end: new Date("2026-12-10T16:30:00.000Z") };
  assert.equal(overlapsShownEvent([own, block], own.id, range.start, range.end), false);
  assert.equal(overlapsShownEvent([own, block, other], own.id, range.start, range.end), true);
  assert.equal(overlapsShownEvent([own, { ...other, transparency: "transparent" }], own.id, range.start, range.end), false);
});

test("prefill: a 10-digit number takes the business's dial code; one written with 52 keeps it", () => {
  const ten = view([ev({ summary: "Ana López 3005550199" })], { defaultDial: "57" }).rows[0];
  assert.equal(ten.prefill.phone, "+573005550199");
  const mx = view([ev({ summary: "Ana López +52 555 000 4321" })], { defaultDial: "57" }).rows[0];
  assert.equal(mx.prefill.phone, "+525550004321");
});
