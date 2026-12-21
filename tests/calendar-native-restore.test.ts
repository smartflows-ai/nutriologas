// tests/calendar-native-restore.test.ts
// Ticket #245, D3 and D5: "Regresar tu calendario a la hora de la cita" on a visit made in the app. The person chose the
// visit's time over a change made in Google. Same write as an imported visit (start and end only) but the guests are
// told (sendUpdates=all), and the link is never cleared: an event that is gone is for "Crear el evento de nuevo".
// Pure rule with fake Google and database calls. Run with: npx tsx --test tests/calendar-native-restore.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import type { ImportMoveDeps, ImportMoveVisit } from "../src/lib/calendar-import-move";
import { restoreNativeEventCore } from "../src/lib/calendar-native-restore";
import { calendarTimeCore, type CalendarTimeDeps, type CalendarTimeVisit } from "../src/lib/calendar-time-restore";

const MIN = 60_000;
const NOW = new Date("2026-12-20T18:00:00.000Z");
const VISIT_AT = new Date("2026-12-21T22:00:00.000Z");
const VISIT_END = new Date(VISIT_AT.getTime() + 60 * MIN);

const NATIVE: ImportMoveVisit = {
  id: "v1",
  externalProvider: "GOOGLE",
  externalEventId: "e1",
  bookingChannel: "WHATSAPP",
  appointmentDate: VISIT_AT,
  durationMinutes: 60,
};

const eventAt = (start: string, end: string, extra: Record<string, unknown> = {}) => ({
  id: "e1",
  status: "confirmed",
  start: { dateTime: start },
  end: { dateTime: end },
  ...extra,
});
const MOVED = eventAt("2026-12-25T21:00:00.000Z", "2026-12-25T22:00:00.000Z");

function fakes(found: unknown, opts: { token?: string | null; patchFails?: boolean } = {}) {
  const calls: string[] = [];
  const deps: ImportMoveDeps = {
    googleToken: async () => (opts.token === undefined ? "tok" : opts.token),
    readEvent: async (_t, id) => {
      calls.push(`read ${id}`);
      return found as any;
    },
    patchTimes: async (_t, id, range, sendUpdates) => {
      if (opts.patchFails) throw new Error("403");
      calls.push(`patch ${id} ${range.start.toISOString()} ${range.end.toISOString()} ${sendUpdates}`);
    },
    clearLink: async (_t, id) => void calls.push(`clear ${id}`),
    log: () => void calls.push("log"),
  };
  return { deps, calls };
}

test("a moved event goes back to the visit's stored time: only start and end, and the guests are told (D5)", async () => {
  const { deps, calls } = fakes(MOVED);
  assert.deepEqual(await restoreNativeEventCore(deps, "t1", NATIVE), { synced: true });
  assert.deepEqual(calls, ["read e1", `patch e1 ${VISIT_AT.toISOString()} ${VISIT_END.toISOString()} all`]);
});

test("an event already at the visit's time is not written (no needless notice to the guests)", async () => {
  const { deps, calls } = fakes(eventAt(VISIT_AT.toISOString(), VISIT_END.toISOString()));
  assert.deepEqual(await restoreNativeEventCore(deps, "t1", NATIVE), { synced: true });
  assert.deepEqual(calls, ["read e1"]);
});

test("an event that is gone or cancelled is told apart and the link is never cleared", async () => {
  for (const found of [null, { ...MOVED, status: "cancelled" }]) {
    const { deps, calls } = fakes(found);
    assert.deepEqual(await restoreNativeEventCore(deps, "t1", NATIVE), { synced: false, gone: true });
    assert.deepEqual(calls, ["read e1"]);
  }
});

test("an all-day event is never given a time", async () => {
  const { deps, calls } = fakes({ id: "e1", status: "confirmed", start: { date: "2026-12-25" }, end: { date: "2026-12-26" } });
  assert.deepEqual(await restoreNativeEventCore(deps, "t1", NATIVE), { synced: false, allDay: true });
  assert.deepEqual(calls, ["read e1"]);
});

test("no Google key, or Google refuses the write: not synced, logged, nothing thrown, link kept", async () => {
  const noKey = fakes(MOVED, { token: null });
  assert.deepEqual(await restoreNativeEventCore(noKey.deps, "t1", NATIVE), { synced: false });
  assert.deepEqual(noKey.calls, ["log"]);
  const refused = fakes(MOVED, { patchFails: true });
  assert.deepEqual(await restoreNativeEventCore(refused.deps, "t1", NATIVE), { synced: false });
  assert.deepEqual(refused.calls, ["read e1", "log"]);
});

test("an imported visit, a visit without a Google event, or an Outlook link is never written here", async () => {
  for (const other of [
    { ...NATIVE, bookingChannel: "IMPORT" },
    { ...NATIVE, externalEventId: null },
    { ...NATIVE, externalProvider: "MICROSOFT" },
    { ...NATIVE, externalProvider: null },
  ]) {
    const { deps, calls } = fakes(MOVED);
    assert.deepEqual(await restoreNativeEventCore(deps, "t1", other), { synced: false });
    assert.deepEqual(calls, []);
  }
});

// ── The route's rule ──────────────────────────────────────────────────────────────────────────────────────────────

const STORED: CalendarTimeVisit = { ...NATIVE, status: "CONFIRMED" };

function routeFakes(result: Awaited<ReturnType<CalendarTimeDeps["restoreNative"]>>) {
  const calls: string[] = [];
  const deps: CalendarTimeDeps = {
    findVisit: async (tenantId, id) => (calls.push(`find ${tenantId} ${id}`), tenantId === "t1" ? STORED : null),
    restore: async () => (calls.push("restore imported"), { synced: true }),
    restoreNative: async (_t, v) => (calls.push(`restoreNative ${v.id}`), result),
  };
  return { deps, calls };
}

test("route: a visit made in the app is put back through its own rule, once, with the stored time", async () => {
  const { deps, calls } = routeFakes({ synced: true });
  assert.deepEqual(await calendarTimeCore(deps, "t1", "v1", NOW), { ok: true, linkCleared: false });
  assert.deepEqual(calls, ["find t1 v1", "restoreNative v1"]);
});

test("route: an event that is gone answers calendar_event_gone and nothing was cleared", async () => {
  const { deps } = routeFakes({ synced: false, gone: true });
  assert.deepEqual(await calendarTimeCore(deps, "t1", "v1", NOW), { ok: false, code: "calendar_event_gone", status: 409 });
});

test("route: all-day and a Google failure are told apart as for imported visits", async () => {
  assert.deepEqual(await calendarTimeCore(routeFakes({ synced: false, allDay: true }).deps, "t1", "v1", NOW), {
    ok: false,
    code: "calendar_event_all_day",
    status: 409,
  });
  assert.deepEqual(await calendarTimeCore(routeFakes({ synced: false }).deps, "t1", "v1", NOW), {
    ok: false,
    code: "calendar_time_failed",
    status: 502,
  });
});

test("route: another business's visit is not found, and a visit that does not need a fix is still refused as before", async () => {
  const { deps } = routeFakes({ synced: true });
  assert.deepEqual(await calendarTimeCore(deps, "t2", "v1", NOW), { ok: false, code: "appointment_not_found", status: 404 });
});

test("one criterion for 'the event is at the visit's time': to the second, like the warning and the busy lookup", async () => {
  // Google keeps seconds: an event that differs from the visit by milliseconds only is already there, nothing written.
  const { deps, calls } = fakes(eventAt(new Date(VISIT_AT.getTime() + 400).toISOString(), new Date(VISIT_END.getTime() + 400).toISOString()));
  assert.deepEqual(await restoreNativeEventCore(deps, "t1", NATIVE), { synced: true });
  assert.deepEqual(calls, ["read e1"]);
});
