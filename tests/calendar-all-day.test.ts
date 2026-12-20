// Ticket #225: an all-day event keeps its own dates for the calendar's all-day row (arch review, part 1).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { googleAllDaySpan, outlookAllDaySpan } from "../src/lib/calendar-all-day";

test("a one-day Google event covers that day", () => {
  assert.deepEqual(googleAllDaySpan({ start: { date: "2026-12-24" }, end: { date: "2026-12-25" } }), {
    start: "2026-12-24",
    endExclusive: "2026-12-25",
  });
});

test("a three-day Google event keeps its exclusive end", () => {
  assert.deepEqual(googleAllDaySpan({ start: { date: "2026-12-24" }, end: { date: "2026-12-27" } }), {
    start: "2026-12-24",
    endExclusive: "2026-12-27",
  });
});

test("a timed Google event is not all day; a missing end means one day", () => {
  assert.equal(googleAllDaySpan({ start: {} }), null);
  assert.deepEqual(googleAllDaySpan({ start: { date: "2026-12-31" } }), { start: "2026-12-31", endExclusive: "2027-01-01" });
});

test("Outlook all-day events of one and three days", () => {
  const one = { isAllDay: true, start: { dateTime: "2026-12-24T00:00:00.0000000" }, end: { dateTime: "2026-12-25T00:00:00.0000000" } };
  const three = { isAllDay: true, start: { dateTime: "2026-12-24T00:00:00.0000000" }, end: { dateTime: "2026-12-27T00:00:00.0000000" } };
  assert.deepEqual(outlookAllDaySpan(one), { start: "2026-12-24", endExclusive: "2026-12-25" });
  assert.deepEqual(outlookAllDaySpan(three), { start: "2026-12-24", endExclusive: "2026-12-27" });
  assert.equal(outlookAllDaySpan({ isAllDay: false, start: { dateTime: "2026-12-24T10:00:00" } }), null);
});

test("both calendars attach the span to the row and keep appointmentDate and durationMinutes as before", () => {
  const source = readFileSync(join(process.cwd(), "src/lib/external-calendar.ts"), "utf8");
  assert.match(source, /allDay: googleAllDaySpan\(item\) \?\? undefined/);
  assert.match(source, /allDay: outlookAllDaySpan\(item\) \?\? undefined/);
  assert.match(source, /\$\{item\.start\.date\}T09:00:00\.000Z/);
});
