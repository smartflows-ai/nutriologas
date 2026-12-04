// tests/agenda-calendar-rows.test.ts
// Ticket #210: a calendar event that was never imported is not a visit. It carries no clinical status, counts only in
// "Todas" and "En tu calendario", and never in the visit counters. Run: npx tsx --test tests/agenda-calendar-rows.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CANCELLED_IN_CALENDAR,
  IN_CALENDAR,
  agendaCounts,
  calendarEventStatus,
  isCalendarEvent,
  matchesAgendaFilter,
} from "../src/lib/agenda-calendar-rows";

const CLINICAL = ["PENDING", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"];

const visit = (status: string) => ({ source: "native" as const, status });
const event = (status: string = IN_CALENDAR, source: "google" | "microsoft" = "google") => ({ source, status });

test("an event gets a calendar status, never a clinical one, past or future", () => {
  assert.equal(calendarEventStatus({ cancelled: false }), IN_CALENDAR);
  assert.equal(calendarEventStatus({ cancelled: true }), CANCELLED_IN_CALENDAR);
  for (const status of [calendarEventStatus({ cancelled: false }), calendarEventStatus({ cancelled: true })]) {
    assert.ok(!CLINICAL.includes(status), `${status} is a clinical status`);
  }
});

test("google and microsoft rows are calendar events; native rows are visits", () => {
  assert.equal(isCalendarEvent({ source: "google" }), true);
  assert.equal(isCalendarEvent({ source: "microsoft" }), true);
  assert.equal(isCalendarEvent({ source: "native" }), false);
  assert.equal(isCalendarEvent({}), false);
});

test("0 visits and 5 events: Todas 5, En tu calendario 5, every visit counter 0", () => {
  const counts = agendaCounts([event(), event(), event(), event(), event(IN_CALENDAR, "microsoft")]);
  assert.deepEqual(counts, {
    ALL: 5,
    VISITS: 0,
    IN_CALENDAR: 5,
    PENDING: 0,
    CONFIRMED: 0,
    COMPLETED: 0,
    CANCELLED: 0,
    NO_SHOW: 0,
  });
});

test("visits and events mixed: clinical counters and TOTAL count visits only", () => {
  const counts = agendaCounts([visit("CONFIRMED"), visit("CONFIRMED"), visit("PENDING"), visit("NO_SHOW"), event()]);
  assert.equal(counts.ALL, 5);
  assert.equal(counts.VISITS, 4);
  assert.equal(counts.IN_CALENDAR, 1);
  assert.equal(counts.CONFIRMED, 2);
  assert.equal(counts.PENDING, 1);
  assert.equal(counts.NO_SHOW, 1);
  assert.equal(counts.COMPLETED, 0);
});

test("an event cancelled in the calendar counts in Todas and En tu calendario only", () => {
  const counts = agendaCounts([event(CANCELLED_IN_CALENDAR, "microsoft"), visit("CANCELLED")]);
  assert.equal(counts.ALL, 2);
  assert.equal(counts.IN_CALENDAR, 1);
  assert.equal(counts.CANCELLED, 1);
  assert.equal(counts.VISITS, 1);
});

test("a stray clinical status on an event never reaches a visit counter", () => {
  const counts = agendaCounts([event("CONFIRMED"), event("COMPLETED")]);
  assert.equal(counts.CONFIRMED, 0);
  assert.equal(counts.COMPLETED, 0);
  assert.equal(counts.IN_CALENDAR, 2);
});

test("empty agenda (or a business without a calendar): every counter 0", () => {
  const counts = agendaCounts([visit("CONFIRMED")]);
  assert.equal(counts.IN_CALENDAR, 0);
  assert.deepEqual(agendaCounts([]), {
    ALL: 0, VISITS: 0, IN_CALENDAR: 0, PENDING: 0, CONFIRMED: 0, COMPLETED: 0, CANCELLED: 0, NO_SHOW: 0,
  });
});

test("clinical filters never list events; the calendar filter lists only events", () => {
  for (const filter of ["PENDING", "CONFIRMED", "COMPLETED", "CANCELLED"]) {
    assert.equal(matchesAgendaFilter(event(), filter), false, filter);
    assert.equal(matchesAgendaFilter(event(CANCELLED_IN_CALENDAR), filter), false, filter);
  }
  assert.equal(matchesAgendaFilter(event(), IN_CALENDAR), true);
  assert.equal(matchesAgendaFilter(event(CANCELLED_IN_CALENDAR, "microsoft"), IN_CALENDAR), true);
  assert.equal(matchesAgendaFilter(visit("CONFIRMED"), IN_CALENDAR), false);
});

test("Todas lists everything; clinical filters list their visits as before", () => {
  assert.equal(matchesAgendaFilter(event(), "ALL"), true);
  assert.equal(matchesAgendaFilter(visit("PENDING"), "ALL"), true);
  assert.equal(matchesAgendaFilter(visit("CONFIRMED"), "CONFIRMED"), true);
  assert.equal(matchesAgendaFilter(visit("PENDING"), "CONFIRMED"), false);
  // "Canceladas" keeps listing no-shows with the cancelled visits.
  assert.equal(matchesAgendaFilter(visit("CANCELLED"), "CANCELLED"), true);
  assert.equal(matchesAgendaFilter(visit("NO_SHOW"), "CANCELLED"), true);
});

test("an unknown filter lists nothing and does not throw", () => {
  assert.equal(matchesAgendaFilter(visit("CONFIRMED"), "SOMETHING"), false);
  assert.equal(matchesAgendaFilter(event(), ""), false);
});

// Wiring: the reader and the agenda route use the rule instead of their own status logic.
const reader = readFileSync("src/lib/external-calendar.ts", "utf8");
const route = readFileSync("src/app/api/appointments/route.ts", "utf8");

test("the calendar reader no longer invents CONFIRMED, COMPLETED or CANCELLED for an event", () => {
  assert.doesNotMatch(reader, /"(CONFIRMED|COMPLETED|CANCELLED|PENDING)"/);
  const uses = reader.match(/calendarEventStatus\(/g) ?? [];
  assert.equal(uses.length, 2, "Google and Outlook both use calendarEventStatus");
});

test("the agenda route counts and filters through the rule", () => {
  assert.match(route, /agendaCounts\(/);
  assert.match(route, /matchesAgendaFilter\(/);
  assert.doesNotMatch(route, /counts\[a\.status\]/);
});
