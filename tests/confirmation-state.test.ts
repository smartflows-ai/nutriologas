// Confirmation is read from stored facts, never from `status`. Run: npx tsx --test tests/confirmation-state.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { answerDeadline, confirmationState, pickVisitsToConfirm, visitSendKey, appointmentSummary } from "../src/lib/confirmation-state";

const NOW = new Date("2026-11-02T18:00:00.000Z"); // 12:00 in Mexico City
const MIN = 60_000;
const at = (minutes: number) => new Date(NOW.getTime() + minutes * MIN);
const facts = (over: Partial<Parameters<typeof confirmationState>[0]> = {}) => ({
  customerConfirmedAt: null,
  confirmationRequestedAt: null,
  autoReleasedAt: null,
  ...over,
});

test("the state comes from the stored facts", () => {
  assert.equal(confirmationState(facts()), "not_asked");
  assert.equal(confirmationState(facts({ confirmationRequestedAt: NOW })), "waiting");
  assert.equal(confirmationState(facts({ confirmationRequestedAt: NOW, customerConfirmedAt: NOW })), "confirmed");
  assert.equal(confirmationState(facts({ confirmationRequestedAt: NOW, autoReleasedAt: NOW })), "released");
});

const window = { now: NOW, timeZone: "America/Mexico_City", quietStartMin: 21 * 60, quietEndMin: 8 * 60 };

test("a deadline is stated only when the customer has time left to answer", () => {
  assert.deepEqual(answerDeadline({ ...window, releaseAt: at(30) }), at(30));
  assert.deepEqual(answerDeadline({ ...window, releaseAt: at(15) }), at(15));
  assert.equal(answerDeadline({ ...window, releaseAt: at(14) }), null);
  assert.equal(answerDeadline({ ...window, releaseAt: at(-5) }), null, "a passed deadline is never stated");
});

test("minutes inside the quiet hours are not time to answer", () => {
  const night = new Date("2026-11-03T06:00:00.000Z"); // 00:00 local
  const beforeMorning = new Date("2026-11-03T13:00:00.000Z"); // 07:00 local
  assert.equal(answerDeadline({ ...window, now: night, releaseAt: beforeMorning }), null);
  const morning = new Date("2026-11-03T15:00:00.000Z"); // 09:00 local
  assert.deepEqual(answerDeadline({ ...window, now: night, releaseAt: morning }), morning);
});

test("each time of a visit has its own send key, also when it returns to an earlier time", () => {
  const visit = { id: "a1", appointmentDate: at(600), timeSetAt: null };
  const moved = { ...visit, appointmentDate: at(900), timeSetAt: at(1) };
  const back = { ...visit, timeSetAt: at(2) };
  const keys = [visit, moved, back].map((v) => visitSendKey("reminder", v));
  assert.equal(new Set(keys).size, 3);
  assert.equal(visitSendKey("reminder", visit), keys[0], "a retry of the same time reuses the key");
  assert.notEqual(visitSendKey("cancel", visit), keys[0]);
});

const visit = (id: string, start: number, asked: boolean) => ({
  id,
  appointmentDate: at(start),
  customerConfirmedAt: null,
  autoReleasedAt: null,
  confirmationRequestedAt: asked ? at(-60) : null,
});

test("a yes confirms every visit that is waiting, and only those", () => {
  const picked = pickVisitsToConfirm([visit("b", 200, true), visit("a", 100, true), visit("c", 300, false)], { explicit: false, answeredSomethingElse: false });
  assert.deepEqual(picked.map((v) => v.id), ["a", "b"]);
});

test("a loose yes does not confirm a visit nobody asked about", () => {
  assert.deepEqual(pickVisitsToConfirm([visit("c", 300, false)], { explicit: false, answeredSomethingElse: false }), []);
});

test("a loose yes after another message of ours is left to the assistant", () => {
  assert.deepEqual(pickVisitsToConfirm([visit("a", 100, true)], { explicit: false, answeredSomethingElse: true }), []);
});

test("an explicit request confirms the waiting visits, or else the next one", () => {
  const both = [visit("c", 300, false), visit("d", 100, false)];
  assert.deepEqual(pickVisitsToConfirm(both, { explicit: true, answeredSomethingElse: true }).map((v) => v.id), ["d"]);
  assert.deepEqual(
    pickVisitsToConfirm([...both, visit("a", 500, true)], { explicit: true, answeredSomethingElse: true }).map((v) => v.id),
    ["a"],
  );
});

test("each move has its own notice key, also back to an hour the visit already had", () => {
  const first = { id: "v1", appointmentDate: at(600), timeSetAt: at(1) };
  const again = { id: "v1", appointmentDate: at(600), timeSetAt: at(3) };
  assert.notEqual(visitSendKey("move", first), visitSendKey("move", again));
});

test("the summary counts as confirmed only real confirmations; the attendance rate does not change", () => {
  const at = new Date();
  const rows = [
    { status: "CONFIRMED", customerConfirmedAt: at },
    { status: "CONFIRMED", customerConfirmedAt: null }, // booked by the assistant, nobody answered
    { status: "PENDING", customerConfirmedAt: null },
    { status: "COMPLETED", customerConfirmedAt: null },
    { status: "CANCELLED", customerConfirmedAt: null },
    { status: "NO_SHOW", customerConfirmedAt: null },
  ];
  assert.deepEqual(appointmentSummary(rows), { total: 6, confirmed: 1, completed: 1, pending: 2, cancelled: 1, noShow: 1, attendanceRate: 60 });
});
