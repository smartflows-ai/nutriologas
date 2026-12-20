// Ticket #225: the agenda's range read (the calendar view) keeps the month read's rules: the business comes from the
// session, deleted visits stay out of every tab but "Eliminadas", and the counts and markers come from the same rows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const route = readFileSync(join(process.cwd(), "src/app/api/appointments/route.ts"), "utf8");
const agenda = route.slice(route.indexOf("async function getAdminAgenda"), route.indexOf("export async function GET"));

test("the range comes from from/to and replaces the month bounds", () => {
  assert.match(agenda, /parseAgendaRange\(sp\.get\("from"\), sp\.get\("to"\)\)/);
  assert.match(agenda, /rangeBounds\(range \?\? monthRange\(month\), zone\)/);
});

test("a from or to that is not a valid range answers 400 instead of another period", () => {
  assert.match(agenda, /if \(!range && \(sp\.has\("from"\) \|\| sp\.has\("to"\)\)\) return apiError\("validation_failed", 400\);/);
  assert.ok(agenda.indexOf("validation_failed") < agenda.indexOf("rangeBounds("), "refused before any read");
});

test("a range read ignores the day filter, so its counts cover every day it shows", () => {
  assert.match(agenda, /const day = !range && DAY_RE\.test\(dayParam\)/);
});

test("both reads filter by the session's business and leave deleted visits to their own tab", () => {
  assert.match(agenda, /where: \{ tenantId, deletedAt: null, appointmentDate: \{ gte: start, lte: end \} \}/);
  assert.match(agenda, /where: \{ tenantId, deletedAt: \{ not: null \}, appointmentDate: \{ gte: start, lte: end \} \}/);
  const get = route.slice(route.indexOf("export async function GET"));
  assert.match(get, /session\?\.user as any\)\?\.tenantId/);
});

test("a range read returns every row up to the cap, with no pages, and says when it was cut", () => {
  const rangeAnswer = agenda.slice(agenda.indexOf("if (range) {"));
  assert.match(rangeAnswer, /items: filtered\.slice\(0, MAX_RANGE_ITEMS\)/);
  assert.match(rangeAnswer, /truncated: filtered\.length > MAX_RANGE_ITEMS/);
  assert.match(rangeAnswer, /counts,\s+days,/);
});
