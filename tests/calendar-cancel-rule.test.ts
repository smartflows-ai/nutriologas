// tests/calendar-cancel-rule.test.ts
// When a calendar event does not hold its hour (plan importadas-mover-google, P2 and P12):
// (a) the event is linked to a CANCELLED visit that is not deleted, native or imported (reverses the 30-nov rule for
//     imported visits: a cancelled one's event no longer holds the hour);
// (b) the business keeps cancelled events with a color, the event has exactly that color, and no active visit links it.
// Any other color, or no color of its own, holds the hour as today.
// Run with: npx tsx --test tests/calendar-cancel-rule.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { agendaCancelMarks, countCancelColorEvents, freedEventIds, isPrimaryCalendar } from "../src/lib/calendar-cancel-rule";

const KEEP_TANGERINE = { mode: "keep", colorId: "6" } as const;
const DELETE = { mode: "delete" } as const;
const ev = (id: string, colorId?: string) => ({ id, ...(colorId ? { colorId } : {}) });

test("(a) the event of a cancelled imported visit is free, in both modes", () => {
  const links = [{ externalEventId: "imp", status: "CANCELLED" }];
  assert.deepEqual(Array.from(freedEventIds(DELETE, [ev("imp")], links)), ["imp"]);
  assert.deepEqual(Array.from(freedEventIds(KEEP_TANGERINE, [ev("imp")], links)), ["imp"]);
});

test("(a) the event of a cancelled native visit whose delete failed is free too", () => {
  assert.deepEqual(Array.from(freedEventIds(DELETE, [ev("nat")], [{ externalEventId: "nat", status: "CANCELLED" }])), ["nat"]);
});

test("(a) a no-show, completed or active visit does not free its event by state", () => {
  for (const status of ["NO_SHOW", "COMPLETED", "PENDING", "CONFIRMED"]) {
    assert.equal(freedEventIds(DELETE, [ev("e")], [{ externalEventId: "e", status }]).size, 0, status);
  }
});

test("(b) keep mode: an event with exactly the chosen color and no visit is free, even painted by hand", () => {
  assert.deepEqual(Array.from(freedEventIds(KEEP_TANGERINE, [ev("hand", "6")], [])), ["hand"]);
});

test("(b) any other color holds the hour (the doctor's own colored events keep blocking)", () => {
  assert.equal(freedEventIds(KEEP_TANGERINE, [ev("son", "11"), ev("gym", "8")], []).size, 0);
});

test("(b) an event with no color of its own never matches", () => {
  assert.equal(freedEventIds(KEEP_TANGERINE, [ev("plain")], []).size, 0);
});

test("(b) the event of an active visit painted by hand with the cancel color still holds the hour", () => {
  for (const status of ["PENDING", "CONFIRMED"]) {
    assert.equal(freedEventIds(KEEP_TANGERINE, [ev("live", "6")], [{ externalEventId: "live", status }]).size, 0, status);
  }
});

test("(b) delete mode: the color does not count", () => {
  assert.equal(freedEventIds(DELETE, [ev("hand", "6")], []).size, 0);
});

test("an event linked to both a cancelled and an active visit holds the hour (the active one wins)", () => {
  const links = [
    { externalEventId: "e", status: "CANCELLED" },
    { externalEventId: "e", status: "CONFIRMED" },
  ];
  assert.equal(freedEventIds(KEEP_TANGERINE, [ev("e", "6")], links).size, 0);
});

test("the count before saving: events with that color that no active visit links", () => {
  const events = [ev("a", "6"), ev("b", "6"), ev("c", "11"), ev("d"), ev("live", "6")];
  const links = [{ externalEventId: "live", status: "CONFIRMED" }];
  assert.equal(countCancelColorEvents("6", events, links), 2);
  assert.equal(countCancelColorEvents("8", events, links), 0);
});

// The agenda (list and calendar view) reads every calendar of the account; the color rule is for the primary one only.
const onCal = (id: string, colorId: string | undefined, onPrimary: boolean) => ({ ...ev(id, colorId), onPrimary });

test("agenda: a cancelled imported visit's event is hidden behind the visit's own card", () => {
  const marks = agendaCancelMarks(DELETE, [onCal("imp", undefined, true)], [{ externalEventId: "imp", status: "CANCELLED" }]);
  assert.deepEqual(Array.from(marks.freedByState), ["imp"]);
  assert.equal(marks.paintedCancelled.size, 0);
});

test("agenda: an unlinked event in the cancel color on the primary calendar reads 'cancelled in your calendar'", () => {
  const marks = agendaCancelMarks(KEEP_TANGERINE, [onCal("hand", "6", true)], []);
  assert.deepEqual(Array.from(marks.paintedCancelled), ["hand"]);
});

test("agenda: the same color on another calendar of the account is not marked (primary only)", () => {
  assert.equal(agendaCancelMarks(KEEP_TANGERINE, [onCal("other", "6", false)], []).paintedCancelled.size, 0);
});

test("agenda: an event a visit links is never marked by its color, and delete mode marks nothing", () => {
  const linked = agendaCancelMarks(KEEP_TANGERINE, [onCal("imp", "6", true)], [{ externalEventId: "imp", status: "COMPLETED" }]);
  assert.equal(linked.paintedCancelled.size, 0);
  assert.equal(agendaCancelMarks(DELETE, [onCal("hand", "6", true)], []).paintedCancelled.size, 0);
});

test("primary calendar: 'primary' or the account's own id", () => {
  assert.equal(isPrimaryCalendar("primary", ""), true);
  assert.equal(isPrimaryCalendar("doc@clinic.test", "doc@clinic.test"), true);
  assert.equal(isPrimaryCalendar("family@group.calendar.google.com", "doc@clinic.test"), false);
  assert.equal(isPrimaryCalendar(undefined, "doc@clinic.test"), false);
});
