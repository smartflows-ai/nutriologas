// tests/calendar-cancel-sweeper.test.ts
// The 15-minute retry of failed event removals, with the locks of plan importadas-mover-google (P11, v5, and the
// owner's answer of 2026-12-19: imported visits are never retried; their hour is already free).
// Run with: npx tsx --test tests/calendar-cancel-sweeper.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { runStuckEventSweep, sweepFloor, type SweepDeps, type StuckVisit } from "../src/lib/calendar-cancel-sweeper";

const NOW = new Date("2026-12-20T12:00:00.000Z");
const HOURS = 3_600_000;

test("floor: 48 hours back, or later if the business connected or changed the setting since", () => {
  assert.equal(sweepFloor(null, NOW).toISOString(), "2026-12-18T12:00:00.000Z");
  const connectedAt = new Date("2026-12-19T00:00:00.000Z");
  assert.equal(sweepFloor({ connectedAt, metadata: {} }, NOW).toISOString(), connectedAt.toISOString());
  const changed = { connectedAt, metadata: { cancelEventModeAt: "2026-12-20T06:00:00.000Z" } };
  assert.equal(sweepFloor(changed, NOW).toISOString(), "2026-12-20T06:00:00.000Z");
});

const visit = (over: Partial<StuckVisit> = {}): StuckVisit => ({
  id: "v1",
  tenantId: "t1",
  externalProvider: "GOOGLE",
  externalEventId: "e1",
  bookingChannel: "WHATSAPP",
  updatedAt: new Date(NOW.getTime() - HOURS),
  ...over,
});

function fakes(opts: { visits: StuckVisit[]; keep?: string[]; event?: any | null | "throws"; connectedAt?: Date }) {
  const calls: string[] = [];
  const deps: SweepDeps = {
    connections: async () =>
      [{ tenantId: "t1", provider: "GOOGLE", connectedAt: opts.connectedAt ?? new Date("2026-01-01"), metadata: opts.keep?.includes("t1") ? { cancelEventMode: "keep", cancelColorId: "6" } : {} }],
    stuckVisits: async (excludeTenants, since) => {
      calls.push(`query exclude=${excludeTenants.join(",")} since=${since.toISOString()}`);
      return opts.visits;
    },
    googleToken: async () => "tok",
    readEvent: async () => {
      if (opts.event === "throws") throw new Error("503");
      return opts.event === undefined ? { id: "e1" } : opts.event;
    },
    deleteNative: async (v) => {
      calls.push(`delete ${v.externalEventId}`);
      return true;
    },
    clearLink: async (v) => void calls.push(`clear ${v.id}`),
  };
  return { deps, calls };
}

test("the query skips businesses that keep cancelled events and looks 48 hours back", async () => {
  const { deps, calls } = fakes({ visits: [], keep: ["t1"] });
  await runStuckEventSweep(deps, NOW);
  assert.equal(calls[0], "query exclude=t1 since=2026-12-18T12:00:00.000Z");
});

test("an unpainted event is deleted and the link cleared", async () => {
  const { deps, calls } = fakes({ visits: [visit()] });
  assert.deepEqual(await runStuckEventSweep(deps, NOW), { removed: 1, errors: [] });
  assert.deepEqual(calls.slice(1), ["delete e1", "clear v1"]);
});

test("an event the app painted is never deleted, and its link stays", async () => {
  const event = { id: "e1", colorId: "6", extendedProperties: { private: { naCancelledColor: "6" } } };
  const { deps, calls } = fakes({ visits: [visit()], event });
  assert.deepEqual(await runStuckEventSweep(deps, NOW), { removed: 0, errors: [] });
  assert.deepEqual(calls.slice(1), []);
});

test("an event already gone only clears the link; one that cannot be read is left for later", async () => {
  const gone = fakes({ visits: [visit()], event: null });
  await runStuckEventSweep(gone.deps, NOW);
  assert.deepEqual(gone.calls.slice(1), ["clear v1"]);
  const unreadable = fakes({ visits: [visit()], event: "throws" });
  const result = await runStuckEventSweep(unreadable.deps, NOW);
  assert.deepEqual(unreadable.calls.slice(1), []);
  assert.equal(result.errors.length, 1);
});

test("a visit touched before the business connected or changed the setting is left alone", async () => {
  const { deps, calls } = fakes({ visits: [visit()], connectedAt: new Date(NOW.getTime() - HOURS / 2) });
  await runStuckEventSweep(deps, NOW);
  assert.deepEqual(calls.slice(1), []);
});

test("an imported visit is never retried, even if the query returned it", async () => {
  const { deps, calls } = fakes({ visits: [visit({ bookingChannel: "IMPORT" })] });
  await runStuckEventSweep(deps, NOW);
  assert.deepEqual(calls.slice(1), []);
});

test("Outlook keeps today's retry (no setting, no paint)", async () => {
  const { deps, calls } = fakes({ visits: [visit({ externalProvider: "MICROSOFT" })] });
  await runStuckEventSweep(deps, NOW);
  assert.deepEqual(calls.slice(1), ["delete e1", "clear v1"]);
});
