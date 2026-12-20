// tests/calendar-import-move.test.ts
// Moving an imported visit also moves its Google event (plan importadas-mover-google, part 1, v14; owner, 2026-12-19).
// The rule is pure; the move runs against fake Google and database calls, so no network and no database.
// Run with: npx tsx --test tests/calendar-import-move.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  calendarNoticeOf,
  importMoveDecision,
  moveImportedEventCore,
  type ImportMoveDeps,
  type ImportMoveVisit,
} from "../src/lib/calendar-import-move";
import { hiddenImportEvents } from "../src/lib/calendar-import-rule";

const MIN = 60_000;
const IMPORTED_AT = new Date("2026-12-01T10:00:00.000Z");
const T21 = new Date("2026-12-21T18:30:00.000Z");
const T28 = new Date("2026-12-28T18:30:00.000Z");
const T30 = new Date("2026-12-30T16:00:00.000Z");

const BEFORE: ImportMoveVisit = {
  id: "v1",
  externalProvider: "GOOGLE",
  externalEventId: "e1",
  bookingChannel: "IMPORT",
  createdAt: IMPORTED_AT,
  appointmentDate: T21,
  durationMinutes: 30,
};
const AFTER = { appointmentDate: T28, durationMinutes: 30 };

/** A Google event at `start` for `minutes`, last changed at `updated`. */
function eventAt(start: Date, minutes: number, updated: Date, extra: Record<string, unknown> = {}) {
  return {
    id: "e1",
    status: "confirmed",
    updated: updated.toISOString(),
    start: { dateTime: start.toISOString() },
    end: { dateTime: new Date(start.getTime() + minutes * MIN).toISOString() },
    ...extra,
  };
}
const UNTOUCHED = new Date(IMPORTED_AT.getTime() - 3_600_000); // last changed before the import
const TOUCHED = new Date("2026-12-10T09:00:00.000Z"); // changed after the import

// ── The rule ──────────────────────────────────────────────────────────────────

test("same time and duration: nothing to do", () => {
  assert.equal(importMoveDecision(BEFORE, { appointmentDate: T21, durationMinutes: 30 }, eventAt(T21, 30, UNTOUCHED)), "skip");
});

test("first move, the event as imported: move", () => {
  assert.equal(importMoveDecision(BEFORE, AFTER, eventAt(T21, 30, UNTOUCHED)), "move");
});

test("only the duration changes: move (a new end)", () => {
  assert.equal(importMoveDecision(BEFORE, { appointmentDate: T21, durationMinutes: 45 }, eventAt(T21, 30, UNTOUCHED)), "move");
});

test("second move of the same visit: the event is where the app left it, though Google marks it changed after the import", () => {
  const moved: ImportMoveVisit = { ...BEFORE, appointmentDate: T28 };
  assert.equal(importMoveDecision(moved, { appointmentDate: T30, durationMinutes: 30 }, eventAt(T28, 30, TOUCHED)), "move");
});

test("moved back to the original time: move", () => {
  const moved: ImportMoveVisit = { ...BEFORE, appointmentDate: T28 };
  assert.equal(importMoveDecision(moved, { appointmentDate: T21, durationMinutes: 30 }, eventAt(T28, 30, TOUCHED)), "move");
});

test("the event was moved in Google to a third time: never written over", () => {
  assert.equal(importMoveDecision(BEFORE, AFTER, eventAt(T30, 30, TOUCHED)), "changed_there");
});

test("an older out-of-step visit (event still at the import time, untouched in Google), moved again: move (signal b)", () => {
  const stale: ImportMoveVisit = { ...BEFORE, appointmentDate: T28 };
  assert.equal(importMoveDecision(stale, { appointmentDate: T30, durationMinutes: 30 }, eventAt(T21, 30, UNTOUCHED)), "move");
});

test("an older out-of-step visit whose event was touched in Google after the import: not written", () => {
  const stale: ImportMoveVisit = { ...BEFORE, appointmentDate: T28 };
  assert.equal(importMoveDecision(stale, { appointmentDate: T30, durationMinutes: 30 }, eventAt(T21, 30, TOUCHED)), "changed_there");
});

test("no usable `updated` is not a safe signal: only the time before counts", () => {
  const stale: ImportMoveVisit = { ...BEFORE, appointmentDate: T28 };
  const noUpdated = { ...eventAt(T21, 30, UNTOUCHED), updated: undefined };
  assert.equal(importMoveDecision(stale, { appointmentDate: T30, durationMinutes: 30 }, noUpdated), "changed_there");
  assert.equal(importMoveDecision(BEFORE, AFTER, { ...eventAt(T21, 30, UNTOUCHED), updated: undefined }), "move");
});

test("the event is already at the new time (fixed by hand): nothing to write", () => {
  assert.equal(importMoveDecision(BEFORE, AFTER, eventAt(T28, 30, TOUCHED)), "already_there");
});

test("the event is gone or cancelled in Google: gone", () => {
  assert.equal(importMoveDecision(BEFORE, AFTER, null), "gone");
  assert.equal(importMoveDecision(BEFORE, AFTER, eventAt(T21, 30, TOUCHED, { status: "cancelled" })), "gone");
});

test("the visit with no import date (older caller): only the time before counts", () => {
  const { createdAt: _drop, ...rest } = BEFORE;
  assert.equal(importMoveDecision(rest, AFTER, eventAt(T21, 30, UNTOUCHED)), "move");
  assert.equal(importMoveDecision({ ...rest, appointmentDate: T28 }, { appointmentDate: T30, durationMinutes: 30 }, eventAt(T21, 30, UNTOUCHED)), "changed_there");
});

// ── The move, with fake calls ──────────────────────────────────────────────────

function fakes(event: any | null, opts: { token?: string | null; readFails?: boolean; patchFails?: boolean } = {}) {
  const calls: string[] = [];
  const deps: ImportMoveDeps = {
    googleToken: async () => (opts.token === undefined ? "tok" : opts.token),
    readEvent: async (_t, id) => {
      calls.push(`read ${id}`);
      if (opts.readFails) throw new Error("503");
      return event;
    },
    patchTimes: async (_t, id, range) => {
      if (opts.patchFails) throw new Error("403");
      calls.push(`patch ${id} ${range.start.toISOString()} ${range.end.toISOString()}`);
    },
    clearLink: async (_t, id) => void calls.push(`clear ${id}`),
    log: () => void calls.push("log"),
  };
  return { deps, calls };
}

test("move: only the new start and end are written", async () => {
  const { deps, calls } = fakes(eventAt(T21, 30, UNTOUCHED));
  const result = await moveImportedEventCore(deps, "t1", BEFORE, AFTER);
  assert.deepEqual(result, { synced: true });
  assert.deepEqual(calls, ["read e1", `patch e1 ${T28.toISOString()} ${new Date(T28.getTime() + 30 * MIN).toISOString()}`]);
});

test("same time: Google is not even read", async () => {
  const { deps, calls } = fakes(eventAt(T21, 30, UNTOUCHED));
  assert.deepEqual(await moveImportedEventCore(deps, "t1", BEFORE, { appointmentDate: T21, durationMinutes: 30 }), { synced: true });
  assert.deepEqual(calls, []);
});

test("changed in Google: not written, logged, and the panel is told", async () => {
  const { deps, calls } = fakes(eventAt(T30, 30, TOUCHED));
  assert.deepEqual(await moveImportedEventCore(deps, "t1", BEFORE, AFTER), { synced: false, note: "calendar_changed" });
  assert.deepEqual(calls, ["read e1", "log"]);
});

test("gone in Google: the link is cleared, like reopen (owner, Q29)", async () => {
  const { deps, calls } = fakes(null);
  assert.deepEqual(await moveImportedEventCore(deps, "t1", BEFORE, AFTER), { synced: true, linkCleared: true });
  assert.deepEqual(calls, ["read e1", "clear v1"]);
});

test("already at the new time: nothing written", async () => {
  const { deps, calls } = fakes(eventAt(T28, 30, TOUCHED));
  assert.deepEqual(await moveImportedEventCore(deps, "t1", BEFORE, AFTER), { synced: true });
  assert.deepEqual(calls, ["read e1"]);
});

test("no Google key: nothing written, the link stays, logged", async () => {
  const { deps, calls } = fakes(eventAt(T21, 30, UNTOUCHED), { token: null });
  assert.deepEqual(await moveImportedEventCore(deps, "t1", BEFORE, AFTER), { synced: false });
  assert.deepEqual(calls, ["log"]);
});

test("the event cannot be read: nothing written, the link stays, logged", async () => {
  const { deps, calls } = fakes(null, { readFails: true });
  assert.deepEqual(await moveImportedEventCore(deps, "t1", BEFORE, AFTER), { synced: false });
  assert.deepEqual(calls, ["read e1", "log"]);
});

test("the write fails: the link stays, logged", async () => {
  const { deps, calls } = fakes(eventAt(T21, 30, UNTOUCHED), { patchFails: true });
  assert.deepEqual(await moveImportedEventCore(deps, "t1", BEFORE, AFTER), { synced: false });
  assert.deepEqual(calls, ["read e1", "log"]);
});

test("Outlook link or no event: nothing to move (an Outlook link is logged)", async () => {
  const outlook = fakes(eventAt(T21, 30, UNTOUCHED));
  assert.deepEqual(await moveImportedEventCore(outlook.deps, "t1", { ...BEFORE, externalProvider: "MICROSOFT" }, AFTER), { synced: true });
  assert.deepEqual(outlook.calls, ["log"]);
  const none = fakes(eventAt(T21, 30, UNTOUCHED));
  assert.deepEqual(await moveImportedEventCore(none.deps, "t1", { ...BEFORE, externalProvider: null, externalEventId: null }, AFTER), { synced: true });
  assert.deepEqual(none.calls, []);
});

test("a visit that is not imported is never handled here", async () => {
  const { deps, calls } = fakes(eventAt(T21, 30, UNTOUCHED));
  assert.deepEqual(await moveImportedEventCore(deps, "t1", { ...BEFORE, bookingChannel: "WHATSAPP" }, AFTER), { synced: true });
  assert.deepEqual(calls, []);
});

test("after a move the event is the exact double again: hidden, so the old hour is free", () => {
  const link = { ...BEFORE, createdAt: IMPORTED_AT, externalProvider: "GOOGLE" as const, appointmentDate: T28, status: "PENDING", deletedAt: null };
  const moved = eventAt(T28, 30, TOUCHED);
  assert.ok(hiddenImportEvents("GOOGLE", [moved], [link]).has("GOOGLE:e1"));
  assert.equal(hiddenImportEvents("GOOGLE", [eventAt(T21, 30, UNTOUCHED)], [link]).size, 0);
});

// ── What the panel says ────────────────────────────────────────────────────────

test("panel notice: changed there wins over the generic one; synced says nothing", () => {
  assert.equal(calendarNoticeOf(false, "calendar_changed"), "changed_there");
  assert.equal(calendarNoticeOf(false, undefined), "not_updated");
  assert.equal(calendarNoticeOf(true, undefined), "none");
});
