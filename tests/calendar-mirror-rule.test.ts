// tests/calendar-mirror-rule.test.ts
// A visit made in the app (bot, panel, web) is already a busy stretch of the agenda. Its own calendar event must not be
// counted again as a second busy stretch with no visit (it blocked both lanes of shared spaces, ticket of 2026-12-10).
// Imported visits keep their own rule (calendar-import-rule.ts): this rule never touches them.
// Run with: npx tsx --test tests/calendar-mirror-rule.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { exactMirroredEventIds, mirroredEventIds, withoutMirroredEvents } from "../src/lib/calendar-mirror-rule";

test("the event of a visit made in the app is a mirror of that visit", () => {
  const owned = mirroredEventIds([{ externalEventId: "evt-bot", bookingChannel: "BOT" }]);
  assert.deepEqual(Array.from(owned), ["evt-bot"]);
});

test("a visit made in the panel or the web is a mirror too", () => {
  const owned = mirroredEventIds([
    { externalEventId: "evt-panel", bookingChannel: "PANEL" },
    { externalEventId: "evt-web", bookingChannel: null },
  ]);
  assert.deepEqual(Array.from(owned).sort(), ["evt-panel", "evt-web"]);
});

test("an imported visit is not a mirror: its drift and double rules keep deciding (calendar-import-rule)", () => {
  const owned = mirroredEventIds([{ externalEventId: "evt-imp", bookingChannel: "IMPORT" }]);
  assert.equal(owned.size, 0);
});

test("a visit with no event link mirrors nothing", () => {
  const owned = mirroredEventIds([{ externalEventId: null, bookingChannel: "BOT" }]);
  assert.equal(owned.size, 0);
});

test("withoutMirroredEvents drops the mirrors and keeps every other event, in order", () => {
  const events = [{ id: "evt-bot" }, { id: "evt-personal" }, { id: "evt-panel" }];
  const kept = withoutMirroredEvents(events, new Set(["evt-bot", "evt-panel"]));
  assert.deepEqual(kept, [{ id: "evt-personal" }]);
});

test("an event the owner wrote by hand is never dropped", () => {
  const kept = withoutMirroredEvents([{ id: "evt-hand" }], new Set(["evt-bot"]));
  assert.deepEqual(kept, [{ id: "evt-hand" }]);
});

// ── Ticket #245: only an event that still is its visit is a mirror ───────────────────────────────────────────────────

const START = new Date("2026-12-21T22:00:00.000Z");
const link = (externalEventId: string | null, bookingChannel: string | null = "WHATSAPP") => ({
  externalEventId,
  bookingChannel,
  appointmentDate: START,
  durationMinutes: 60,
});
const eventAt = (id: string, start: string, end: string) => ({
  id,
  status: "confirmed",
  start: { dateTime: start },
  end: { dateTime: end },
});
const SAME = ["2026-12-21T16:00:00-06:00", "2026-12-21T17:00:00-06:00"] as const;

test("#245: an event at its visit's exact start and end is a mirror, so it is not counted twice (the 10-dic rule)", () => {
  const ids = exactMirroredEventIds([link("ev-a")], [eventAt("ev-a", ...SAME)]);
  assert.deepEqual(Array.from(ids), ["ev-a"]);
});

test("#245: a moved event is not a mirror: it stays in the busy lookup with its new hour", () => {
  const moved = eventAt("ev-a", "2026-12-25T15:00:00-06:00", "2026-12-25T16:00:00-06:00");
  assert.equal(exactMirroredEventIds([link("ev-a")], [moved]).size, 0);
  assert.deepEqual(withoutMirroredEvents([moved], exactMirroredEventIds([link("ev-a")], [moved])), [moved]);
});

test("#245: only another end, or an all-day event, is not a mirror either", () => {
  const longer = eventAt("ev-a", "2026-12-21T16:00:00-06:00", "2026-12-21T18:00:00-06:00");
  const allDay = { id: "ev-a", status: "confirmed", start: { date: "2026-12-21" }, end: { date: "2026-12-22" } };
  assert.equal(exactMirroredEventIds([link("ev-a")], [longer]).size, 0);
  assert.equal(exactMirroredEventIds([link("ev-a")], [allDay]).size, 0);
});

test("#245: the exact event of one visit is dropped while the moved event of another stays", () => {
  const ids = exactMirroredEventIds(
    [link("ev-a"), link("ev-b")],
    [eventAt("ev-a", ...SAME), eventAt("ev-b", "2026-12-22T09:00:00-06:00", "2026-12-22T10:00:00-06:00")]
  );
  assert.deepEqual(Array.from(ids), ["ev-a"]);
});

test("#245: an imported visit and a visit with no link are never mirrors here", () => {
  const ids = exactMirroredEventIds([link("ev-a", "IMPORT"), link(null)], [eventAt("ev-a", ...SAME)]);
  assert.equal(ids.size, 0);
});

test("#245: an event nobody links is never a mirror", () => {
  assert.equal(exactMirroredEventIds([link("ev-a")], [eventAt("ev-other", ...SAME)]).size, 0);
});

test("#245: a move whose Google write failed leaves the event at the old hour: it counts that hour, the visit holds the new one", () => {
  const movedInApp = { ...link("ev-a"), appointmentDate: new Date("2026-12-23T16:00:00.000Z") };
  const staleEvent = eventAt("ev-a", ...SAME);
  const ids = exactMirroredEventIds([movedInApp], [staleEvent]);
  assert.equal(ids.size, 0, "the stale event is not a mirror of the visit's new hour");
  assert.deepEqual(withoutMirroredEvents([staleEvent], ids), [staleEvent], "so it stays busy at its old hour");
});
