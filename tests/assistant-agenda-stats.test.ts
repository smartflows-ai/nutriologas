// Date ranges and agenda figures of the assistant, on the business calendar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { agendaRange, busiestSlots, cancellationsByWeekday, pastRange } from "@/lib/ai/agenda-stats";

const ZONE = "America/Monterrey";

test("this week and this month look forward from today", () => {
  assert.deepEqual(agendaRange("week", "2026-12-30"), { fromKey: "2026-12-30", toKey: "2027-01-05" });
  assert.deepEqual(agendaRange("month", "2026-12-30"), { fromKey: "2026-12-30", toKey: "2027-01-28" });
  assert.deepEqual(agendaRange("today", "2026-12-30"), { fromKey: "2026-12-30", toKey: "2026-12-30" });
  assert.deepEqual(agendaRange("tomorrow", "2026-12-31"), { fromKey: "2027-01-01", toKey: "2027-01-01" });
});

test("past periods end yesterday", () => {
  assert.deepEqual(agendaRange("past_week", "2026-12-30"), { fromKey: "2026-12-23", toKey: "2026-12-29" });
  assert.deepEqual(agendaRange("past_month", "2026-12-30"), { fromKey: "2026-11-30", toKey: "2026-12-29" });
});

test("all or an unknown period has no range", () => {
  assert.equal(agendaRange("all", "2026-12-30"), null);
  assert.equal(agendaRange(undefined, "2026-12-30"), null);
});

test("summaries count the days that already happened, today included", () => {
  assert.deepEqual(pastRange("day", "2026-12-30"), { fromKey: "2026-12-30", toKey: "2026-12-30" });
  assert.deepEqual(pastRange("week", "2026-12-30"), { fromKey: "2026-12-24", toKey: "2026-12-30" });
});

// 01:00 UTC on Thursday 31 is 19:00 on Wednesday 30 in Monterrey.
const visit = (iso: string, status = "CONFIRMED") => ({ appointmentDate: new Date(iso), status });

test("busiest days and hours are read on the business clock and skip cancelled visits", () => {
  const result = busiestSlots(
    [visit("2026-12-31T01:00:00Z"), visit("2026-12-24T01:00:00Z"), visit("2026-12-28T16:00:00Z"), visit("2026-12-31T01:00:00Z", "CANCELLED")],
    ZONE,
  );
  assert.equal(result.total, 3);
  assert.deepEqual(result.byWeekday[0], { weekday: "miércoles", visits: 2 });
  assert.deepEqual(result.byHour[0], { hour: "19:00", visits: 2 });
});

test("cancellations and no-shows are grouped by weekday, worst first", () => {
  const result = cancellationsByWeekday(
    [visit("2026-12-31T01:00:00Z", "CANCELLED"), visit("2026-12-31T01:00:00Z"), visit("2026-12-28T16:00:00Z", "NO_SHOW")],
    ZONE,
  );
  assert.equal(result.total, 3);
  assert.equal(result.cancelled, 1);
  assert.equal(result.noShow, 1);
  assert.deepEqual(result.byWeekday.find((d) => d.weekday === "miércoles"), { weekday: "miércoles", visits: 2, cancelled: 1, noShow: 0 });
});

test("no visits gives empty lists", () => {
  assert.deepEqual(busiestSlots([], ZONE), { total: 0, byWeekday: [], byHour: [] });
});
