// tests/calendar-mirror-rule.test.ts
// A visit made in the app (bot, panel, web) is already a busy stretch of the agenda. Its own calendar event must not be
// counted again as a second busy stretch with no visit (it blocked both lanes of shared spaces, ticket of 2026-12-10).
// Imported visits keep their own rule (calendar-import-rule.ts): this rule never touches them.
// Run with: npx tsx --test tests/calendar-mirror-rule.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { mirroredEventIds, withoutMirroredEvents } from "../src/lib/calendar-mirror-rule";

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
