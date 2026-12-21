// tests/calendar-native-recreate.test.ts
// Ticket #245, D6: "Crear el evento de nuevo" on a visit made in the app whose Google event is gone. Only a person
// presses it. The rule: read the old event first and never create when it still lives; create; change the link with a
// full condition (visit, tenant, not deleted, the old link); a press that loses a race removes the event it just made.
// Pure rule with fake Google and database calls. Run with: npx tsx --test tests/calendar-native-recreate.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { recreateNativeEventCore, type RecreateDeps, type RecreateVisit } from "../src/lib/calendar-native-recreate";

const NOW = new Date("2026-12-20T18:00:00.000Z");
const VISIT: RecreateVisit = {
  id: "v1",
  status: "CONFIRMED",
  appointmentDate: new Date("2026-12-21T22:00:00.000Z"),
  durationMinutes: 60,
  bookingChannel: "WHATSAPP",
  externalProvider: "GOOGLE",
  externalEventId: "old1",
  meetShortCode: null,
};
const DETAILS = { summary: "Consulta", description: "Notas", start: VISIT.appointmentDate, end: new Date("2026-12-21T23:00:00.000Z"), attendeeEmail: "", modality: null, location: null };

interface Opts {
  visit?: RecreateVisit | null;
  old?: unknown; // what Google answers for the old id; "throws" makes the read fail
  created?: { externalProvider: string; externalEventId: string; meetLink: string | null } | null;
  relinked?: boolean;
  noDetails?: boolean;
  provider?: string | null;
  relinkThrows?: boolean;
  removeFails?: boolean;
}

function fakes(opts: Opts = {}) {
  const calls: string[] = [];
  const deps: RecreateDeps = {
    findVisit: async (tenantId, id) => (calls.push(`find ${tenantId} ${id}`), opts.visit === undefined ? VISIT : opts.visit),
    connectedProvider: async () => (opts.provider === undefined ? "GOOGLE" : opts.provider),
    detailsOf: async () => (opts.noDetails ? null : DETAILS),
    readEvent: async (_t, id) => {
      calls.push(`read ${id}`);
      if (opts.old === "throws") throw new Error("503");
      return (opts.old === undefined ? null : opts.old) as any;
    },
    createEvent: async () => {
      calls.push("create");
      return opts.created === undefined ? { externalProvider: "GOOGLE", externalEventId: "new1", meetLink: null } : opts.created;
    },
    relink: async (_t, visit, link) => {
      calls.push(`relink ${visit.externalEventId}->${link.externalEventId}`);
      if (opts.relinkThrows) throw new Error("db down");
      return opts.relinked ?? true;
    },
    removeCreated: async (_t, link) => (calls.push(`remove ${link.externalEventId}`), !opts.removeFails),
    log: () => void calls.push("log"),
  };
  return { deps, calls };
}

test("the event is gone: a new one is created and the link changes from the old to the new", async () => {
  const { deps, calls } = fakes({ old: null });
  assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: true });
  assert.deepEqual(calls, ["find t1 v1", "read old1", "create", "relink old1->new1"]);
});

test("a cancelled event in Google also counts as gone", async () => {
  const { deps, calls } = fakes({ old: { id: "old1", status: "cancelled" } });
  assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: true });
  assert.ok(calls.includes("create"));
});

test("the event still lives: nothing is created (someone brought it back since the warning)", async () => {
  const { deps, calls } = fakes({ old: { id: "old1", status: "confirmed", start: { dateTime: "2026-12-25T21:00:00.000Z" } } });
  assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code: "calendar_event_exists", status: 409 });
  assert.deepEqual(calls, ["find t1 v1", "read old1"]);
});

test("the read fails: nothing is created, because it could be a duplicate", async () => {
  const { deps, calls } = fakes({ old: "throws" });
  assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code: "calendar_event_failed", status: 502 });
  assert.deepEqual(calls, ["find t1 v1", "read old1", "log"]);
});

test("Google refuses to create (or there is no key): the link stays as it was", async () => {
  const { deps, calls } = fakes({ old: null, created: null });
  assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code: "calendar_event_failed", status: 502 });
  assert.ok(!calls.some((c) => c.startsWith("relink")));
});

test("a press that loses the race removes the event it just created and says the visit changed", async () => {
  const { deps, calls } = fakes({ old: null, relinked: false });
  assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code: "calendar_event_exists", status: 409 });
  assert.deepEqual(calls.slice(-2), ["relink old1->new1", "remove new1"]);
});

test("refused before Google is touched: another business, attended, past, imported, no Google link", async () => {
  const cases: [RecreateVisit | null, string, number][] = [
    [null, "appointment_not_found", 404],
    [{ ...VISIT, status: "COMPLETED" }, "appointment_not_editable", 409],
    [{ ...VISIT, status: "CANCELLED" }, "appointment_not_editable", 409],
    [{ ...VISIT, appointmentDate: new Date("2026-12-20T17:00:00.000Z") }, "date_in_past", 400],
    [{ ...VISIT, bookingChannel: "IMPORT" }, "calendar_event_not_linked", 409],
    [{ ...VISIT, externalEventId: null }, "calendar_event_not_linked", 409],
    [{ ...VISIT, externalProvider: "MICROSOFT" }, "calendar_event_not_linked", 409],
  ];
  for (const [visit, code, status] of cases) {
    const { deps, calls } = fakes({ visit });
    assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code, status });
    assert.deepEqual(calls, ["find t1 v1"]);
  }
});

test("a visit whose service or business cannot be read is not found, nothing is created", async () => {
  const { deps, calls } = fakes({ noDetails: true });
  assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code: "appointment_not_found", status: 404 });
  assert.deepEqual(calls, ["find t1 v1"]);
});

test("the link write fails: the event just created is removed and the visit keeps its old link", async () => {
  const { deps, calls } = fakes({ old: null, relinkThrows: true });
  assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code: "calendar_event_failed", status: 502 });
  assert.deepEqual(calls.slice(-3), ["relink old1->new1", "log", "remove new1"]);
});

test("the connected calendar is not Google (or none): nothing is read or created", async () => {
  for (const provider of ["MICROSOFT", null]) {
    const { deps, calls } = fakes({ old: null, provider });
    assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code: "calendar_event_not_linked", status: 409 });
    assert.deepEqual(calls, ["find t1 v1"]);
  }
});

test("the extra event cannot be removed: it is logged so it can be cleaned by hand, and the answer is the same", async () => {
  const lost = fakes({ old: null, relinked: false, removeFails: true });
  assert.deepEqual(await recreateNativeEventCore(lost.deps, "t1", "v1", NOW), { ok: false, code: "calendar_event_exists", status: 409 });
  assert.deepEqual(lost.calls.slice(-2), ["remove new1", "log"]);
  const failed = fakes({ old: null, relinkThrows: true, removeFails: true });
  assert.deepEqual(await recreateNativeEventCore(failed.deps, "t1", "v1", NOW), { ok: false, code: "calendar_event_failed", status: 502 });
  assert.deepEqual(failed.calls.slice(-3), ["log", "remove new1", "log"]);
});
