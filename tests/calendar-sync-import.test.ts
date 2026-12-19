// tests/calendar-sync-import.test.ts
// Ticket #189 part 1: the calendar helpers are the last door before Google. For an imported visit they return before
// any token lookup or HTTP call, whatever path called them. `fetch` is replaced to count calls: it must stay at zero.
// Run with: npx tsx --test tests/calendar-sync-import.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { syncCalendarCreate, syncCalendarDelete, syncCalendarUpdate } from "../src/lib/calendar-sync";

const IMPORTED = { externalProvider: "GOOGLE" as const, externalEventId: "evt-1", bookingChannel: "IMPORT" };
const RANGE = { start: new Date("2026-12-10T16:00:00.000Z"), end: new Date("2026-12-10T16:30:00.000Z") };

function countFetch(): { calls: () => number; restore: () => void } {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    throw new Error("Google must not be called for an imported visit");
  }) as typeof fetch;
  return { calls: () => calls, restore: () => { globalThis.fetch = original; } };
}

// Plan v14 (owner, 19-dic): a move of an imported visit goes through calendar-import-move.ts, never this helper,
// which rewrites the title and the description. This helper still refuses an imported visit.
test("the native update helper refuses an imported visit: nothing is sent to Google and the step counts as done", async () => {
  const probe = countFetch();
  try {
    assert.equal(await syncCalendarUpdate("t1", IMPORTED, RANGE, { summary: "x", description: "y" }), true);
    assert.equal(probe.calls(), 0);
  } finally {
    probe.restore();
  }
});

test("cancel, no-show or delete an imported visit: the original event is never deleted", async () => {
  const probe = countFetch();
  try {
    assert.equal(await syncCalendarDelete("t1", IMPORTED), true);
    assert.equal(probe.calls(), 0);
  } finally {
    probe.restore();
  }
});

test("restore, reopen or replace an imported visit: no new event is created", async () => {
  const probe = countFetch();
  try {
    const created = await syncCalendarCreate("t1", {
      summary: "x",
      description: "y",
      start: RANGE.start,
      end: RANGE.end,
      bookingChannel: "IMPORT",
    });
    assert.equal(created, null);
    assert.equal(probe.calls(), 0);
  } finally {
    probe.restore();
  }
});
