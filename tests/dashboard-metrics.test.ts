// The dashboard's numbers: what counts as a visit, a new person, a rate and a busy hour.
import test from "node:test";
import assert from "node:assert/strict";
import { buildPeriod } from "../src/lib/dashboard/period";
import {
  channelSplit, confirmationFunnel, deltaPercent, firstVisits, heatmap, heatmapOf, leadTimeSplit, newVsReturning, salesByBucket,
  spaceOccupancy, statusTrend, topCounts, visitSummary, type VisitRow, mergeByLabel, firstVisitsFromGroups,
} from "../src/lib/dashboard/metrics";
import { DEFAULT_BUSINESS_HOURS_FOR_TEST } from "./dashboard-hours.fixture";

const MX = "America/Mexico_City";
const NOW = new Date("2026-12-28T18:00:00.000Z");
const period = buildPeriod("7d", MX, NOW, null);

let n = 0;
function visit(over: Partial<VisitRow> = {}): VisitRow {
  n += 1;
  return {
    id: `v${n}`, status: "PENDING", appointmentDate: new Date("2026-12-28T16:00:00.000Z"),
    createdAt: new Date("2026-12-27T16:00:00.000Z"), bookingChannel: "WHATSAPP", patientKey: `52${n}`, productId: "p1",
    petId: null, species: null, modality: "IN_PERSON", durationMinutes: 60, confirmationRequestedAt: null,
    customerConfirmedAt: null, autoReleasedAt: null, ...over,
  };
}

test("the status trend counts each visit in the business day of its bucket", () => {
  // 23:30 on the 27th in Mexico City: UTC already says the 28th.
  const trend = statusTrend([visit({ appointmentDate: new Date("2026-12-28T05:30:00.000Z"), status: "COMPLETED" })], period, MX);
  assert.equal(trend.find((b) => b.key === "2026-12-27")?.completed, 1);
  assert.equal(trend.find((b) => b.key === "2026-12-28")?.completed, 0);
});

test("cancelled visits are not counted as visits and rates with nothing to divide are null", () => {
  const rows = [visit({ status: "CANCELLED" })];
  const s = visitSummary(rows, firstVisits(rows, false), period, MX, false);
  assert.equal(s.total, 0);
  assert.equal(s.confirmedRate, null);
  assert.equal(s.noShowRate, null);
  assert.equal(s.newPeople, 0);
});

test("the no-show rate is over finished visits and the confirmed rate over the ones asked", () => {
  const asked = new Date("2026-12-27T12:00:00.000Z");
  const rows = [
    visit({ status: "COMPLETED", confirmationRequestedAt: asked, customerConfirmedAt: asked }),
    visit({ status: "NO_SHOW", confirmationRequestedAt: asked }),
    visit({ status: "PENDING" }),
  ];
  const s = visitSummary(rows, firstVisits(rows, false), period, MX, false);
  assert.equal(s.noShowRate, 0.5);
  assert.equal(s.confirmedRate, 0.5);
  assert.deepEqual(confirmationFunnel(rows), { asked: 2, confirmed: 1, released: 0 });
});

test("a person is new when their first visit falls in the period, imported or not", () => {
  const old = visit({ patientKey: "a", appointmentDate: new Date("2026-10-01T16:00:00.000Z"), status: "COMPLETED" });
  const back = visit({ patientKey: "a" });
  const imported = visit({ patientKey: "b", bookingChannel: "IMPORT" });
  const fresh = visit({ patientKey: "c" });
  const all = [old, back, imported, fresh];
  const firsts = firstVisits(all, false);
  const inPeriod = [back, imported, fresh];
  assert.equal(visitSummary(inPeriod, firsts, period, MX, false).newPeople, 2);
  const buckets = newVsReturning(inPeriod, firsts, period, MX, false);
  const today = buckets.find((b) => b.key === "2026-12-28")!;
  assert.equal(today.fresh, 2);
  assert.equal(today.returning, 1);
});

test("a visit with no pet does not count as a pet (an imported calendar event has none)", () => {
  const rows = [visit({ patientKey: "a", petId: "dog" }), visit({ patientKey: "a", petId: null })];
  assert.equal(visitSummary(rows, firstVisits(rows, true), period, MX, true).people, 1);
  assert.equal(visitSummary(rows, firstVisits(rows, true), period, MX, true).total, 2);
});

test("for pet businesses the person counted is the pet", () => {
  const rows = [visit({ patientKey: "a", petId: "dog" }), visit({ patientKey: "a", petId: "cat" })];
  assert.equal(visitSummary(rows, firstVisits(rows, true), period, MX, true).newPeople, 2);
});

test("the heat map reads weekday and hour on the business clock, Monday first", () => {
  const map = heatmap([visit({ appointmentDate: new Date("2026-12-28T05:30:00.000Z") })], MX);
  // 27 December 2026 is a Sunday; 23:30.
  assert.equal(map.cells[6][map.hours.indexOf(23)], 1);
  assert.equal(map.max, 1);
  assert.deepEqual(heatmap([], MX), { hours: [], cells: [[], [], [], [], [], [], []], max: 0 });
});

test("top counts keep the biggest and add the rest as one line", () => {
  const top = topCounts(["a", "a", "a", "b", "b", "c", "d"], 2);
  assert.deepEqual(top.items, [{ key: "a", count: 3 }, { key: "b", count: 2 }]);
  assert.equal(top.others, 2);
});

test("a visit with no channel is its own group", () => {
  const split = channelSplit([visit({ bookingChannel: null }), visit({ bookingChannel: "WEB" })]);
  assert.equal(split.find((s) => s.key === "UNKNOWN")?.count, 1);
  assert.equal(split.find((s) => s.key === "WEB")?.count, 1);
});

test("lead time is counted in business days and leaves imported visits out", () => {
  const split = leadTimeSplit(
    [
      visit({ createdAt: new Date("2026-12-28T12:00:00.000Z") }),
      visit({ createdAt: new Date("2026-12-20T12:00:00.000Z") }),
      visit({ bookingChannel: "IMPORT" }),
    ],
    MX,
  );
  assert.deepEqual(split, { sameDay: 1, week: 0, month: 1, more: 0 });
});

test("space occupancy is booked place-minutes over open place-minutes", () => {
  // Monday 28 December, open 09:00 to 18:00 (540 minutes), 2 places: 1080 place-minutes.
  const rows = spaceOccupancy(
    [{ id: "r1", name: "Sala", places: 2, products: [{ productId: "p1", units: 1 }] }],
    [visit({ durationMinutes: 108 }), visit({ status: "CANCELLED", durationMinutes: 108 })],
    DEFAULT_BUSINESS_HOURS_FOR_TEST,
    ["2026-12-28"],
  );
  assert.deepEqual(rows, [{ id: "r1", name: "Sala", share: 0.1 }]);
});

test("sales add up by bucket and the change against the previous period has no divide by zero", () => {
  const trend = salesByBucket([{ createdAt: new Date("2026-12-28T16:00:00.000Z"), total: 100.5 }], period, MX);
  assert.equal(trend.find((b) => b.key === "2026-12-28")?.total, 100.5);
  assert.equal(deltaPercent(10, 0), null);
  assert.equal(deltaPercent(15, 10), 50);
});

test("rows that share a word are added into one, and the biggest comes first", () => {
  const words: Record<string, string> = { a: "Waiting", b: "Person", c: "Waiting" };
  assert.deepEqual(
    mergeByLabel([{ key: "b", count: 3 }, { key: "a", count: 2 }, { key: "c", count: 2 }], (key) => words[key]),
    [{ label: "Waiting", value: 4 }, { label: "Person", value: 3 }],
  );
});

test("all time has no earlier period, so there is no share of returning people to show", () => {
  const period = buildPeriod("allTime", "America/Mexico_City", new Date("2026-12-28T18:00:00Z"), "2026-01-01");
  assert.equal(visitSummary([], new Map(), period, "America/Mexico_City", false).returningShare, null);
  const one = {
    id: "1", status: "COMPLETED", appointmentDate: new Date("2026-05-02T18:00:00Z"), createdAt: new Date("2026-05-01T18:00:00Z"),
    bookingChannel: null, patientKey: "52", productId: "p", petId: null, modality: null, durationMinutes: 30,
    confirmationRequestedAt: null, customerConfirmedAt: null, autoReleasedAt: null, species: null,
  };
  assert.equal(visitSummary([one], firstVisits([one], false), period, "America/Mexico_City", false).returningShare, null);
});

test("first visits from grouped rows are the same as from the whole history", () => {
  const at = (day: string) => new Date(`${day}T18:00:00Z`);
  const row = (patientKey: string | null, petId: string | null, day: string, bookingChannel: string | null) =>
    ({ patientKey, petId, appointmentDate: at(day), bookingChannel, status: "COMPLETED" });
  const history = [
    row("1", "a", "2026-01-05", "IMPORT"), row("1", "a", "2026-03-01", "WEB"), row("1", "b", "2026-04-01", "WEB"),
    row("2", null, "2026-02-01", "PANEL"), row("2", null, "2026-02-09", "IMPORT"), row(null, null, "2026-02-02", null),
  ];
  const group = (rows: typeof history) => {
    const min = new Map<string, (typeof history)[number]>();
    for (const r of rows) {
      const key = `${r.patientKey}|${r.petId}`;
      if (!min.has(key) || r.appointmentDate < min.get(key)!.appointmentDate) min.set(key, r);
    }
    return Array.from(min.values(), (r) => ({ patientKey: r.patientKey, petId: r.petId, first: r.appointmentDate }));
  };
  for (const usesPets of [false, true]) {
    assert.deepEqual(
      firstVisitsFromGroups(group(history), group(history.filter((r) => r.bookingChannel === "IMPORT")), usesPets),
      firstVisits(history, usesPets),
    );
  }
});

test("the heat map shows the usual 8 to 22 hours and widens for an earlier or later visit", () => {
  const usual = heatmapOf([new Date("2026-12-28T15:00:00Z")], "America/Mexico_City");
  assert.equal(usual.hours[0], 8);
  assert.equal(usual.hours[usual.hours.length - 1], 22);
  const late = heatmapOf([new Date("2026-12-29T05:30:00Z")], "America/Mexico_City");
  assert.equal(late.hours[late.hours.length - 1], 23);
});

test("the heatmap of a very long WhatsApp history does not overflow the argument limit", () => {
  // Regression: Math.min(...hours) threw "Maximum call stack size exceeded" from about 100k messages.
  const instants = Array.from({ length: 200_000 }, (_, i) => new Date(Date.UTC(2026, 0, 1) + i * 60_000));
  const map = heatmapOf(instants, "America/Mexico_City");
  assert.equal(map.cells.flat().reduce((sum, n) => sum + n, 0), 200_000);
});
