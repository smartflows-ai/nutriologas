// tests/calendar-native-recreate.test.ts
// Ticket #245, D6: "Crear el evento de nuevo" on a visit made in the app whose Google event is gone. Only a person
// presses it. The rule: read the old event first and never create when it still lives; create; change the link with a
// full condition (visit, tenant, not deleted, the old link); a press that loses a race removes the event it just made.
// Pure rule with fake Google and database calls. Run with: npx tsx --test tests/calendar-native-recreate.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { hiddenImportEvents, linkedImportEvents } from "../src/lib/calendar-import-rule";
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
// relink calls print the old link as "null" when there was none (D8).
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
  // What the visit looks like when it is read again after a write that changed nothing (null: gone).
  afterwards?: RecreateVisit | null;
}

function fakes(opts: Opts = {}) {
  const calls: string[] = [];
  const deps: RecreateDeps = {
    findVisit: async (tenantId, id) => {
      const reads = calls.filter((c) => c.startsWith("find ")).length;
      calls.push(`find ${tenantId} ${id}`);
      if (reads > 0 && opts.afterwards !== undefined) return opts.afterwards;
      return opts.visit === undefined ? VISIT : opts.visit;
    },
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
      calls.push(`relink ${visit.externalEventId ?? "null"}->${link.externalEventId}`);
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
  // The visit is read once more after the lost write, to say why (#245): the writes are what this pins.
  assert.deepEqual(calls.filter((c) => !c.startsWith("find ")).slice(-2), ["relink old1->new1", "remove new1"]);
});

test("refused before Google is touched: another business, attended, past, imported with a link, no Google link", async () => {
  const cases: [RecreateVisit | null, string, number][] = [
    [null, "appointment_not_found", 404],
    [{ ...VISIT, status: "COMPLETED" }, "appointment_not_editable", 409],
    [{ ...VISIT, status: "CANCELLED" }, "appointment_not_editable", 409],
    [{ ...VISIT, appointmentDate: new Date("2026-12-20T17:00:00.000Z") }, "date_in_past", 400],
    // An imported visit WITH a link is not this button's case any more (D8 answers "already has its event").
    [{ ...VISIT, bookingChannel: "IMPORT" }, "calendar_event_exists", 409],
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
    assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code: "calendar_google_required", status: 409 });
    assert.deepEqual(calls, ["find t1 v1"]);
  }
});

test("the extra event cannot be removed: it is logged so it can be cleaned by hand, and the answer is the same", async () => {
  const lost = fakes({ old: null, relinked: false, removeFails: true });
  assert.deepEqual(await recreateNativeEventCore(lost.deps, "t1", "v1", NOW), { ok: false, code: "calendar_event_exists", status: 409 });
  assert.deepEqual(lost.calls.filter((c) => !c.startsWith("find ")).slice(-2), ["remove new1", "log"]);
  const failed = fakes({ old: null, relinkThrows: true, removeFails: true });
  assert.deepEqual(await recreateNativeEventCore(failed.deps, "t1", "v1", NOW), { ok: false, code: "calendar_event_failed", status: 502 });
  assert.deepEqual(failed.calls.slice(-3), ["log", "remove new1", "log"]);
});

// ── D8: an imported visit that is alive and has no event ──────────────────────────────────────────────────────────────

const IMPORTED_NO_EVENT: RecreateVisit = { ...VISIT, bookingChannel: "IMPORT", externalProvider: null, externalEventId: null };

test("D8: an imported visit without an event gets one; no old event is read, and the link is written only if still empty", async () => {
  const { deps, calls } = fakes({ visit: IMPORTED_NO_EVENT });
  assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: true });
  assert.deepEqual(calls, ["find t1 v1", "create", "relink null->new1"]);
});

test("D8: two presses at once leave one event: the one that finds the link taken removes its own", async () => {
  const { deps, calls } = fakes({ visit: IMPORTED_NO_EVENT, relinked: false });
  assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code: "calendar_event_exists", status: 409 });
  assert.deepEqual(calls.filter((c) => !c.startsWith("find ")).slice(-2), ["relink null->new1", "remove new1"]);
});

test("D8: an imported visit that has a link is refused (its case is the 'No coincide' warning)", async () => {
  const { deps, calls } = fakes({ visit: { ...IMPORTED_NO_EVENT, externalProvider: "GOOGLE", externalEventId: "ev1" } });
  assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code: "calendar_event_exists", status: 409 });
  assert.deepEqual(calls, ["find t1 v1"]);
});

test("D8: cancelled, attended, past or deleted: refused before Google; Outlook or no calendar: refused too", async () => {
  const cases: [Partial<Opts>, string, number][] = [
    [{ visit: { ...IMPORTED_NO_EVENT, status: "CANCELLED" } }, "appointment_not_editable", 409],
    [{ visit: { ...IMPORTED_NO_EVENT, status: "NO_SHOW" } }, "appointment_not_editable", 409],
    [{ visit: { ...IMPORTED_NO_EVENT, appointmentDate: new Date("2026-12-20T17:00:00.000Z") } }, "date_in_past", 400],
    [{ visit: null }, "appointment_not_found", 404],
    [{ visit: IMPORTED_NO_EVENT, provider: "MICROSOFT" }, "calendar_google_required", 409],
    [{ visit: IMPORTED_NO_EVENT, provider: null }, "calendar_google_required", 409],
  ];
  for (const [opts, code, status] of cases) {
    const { deps, calls } = fakes(opts);
    assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code, status });
    assert.ok(!calls.includes("create"));
  }
});

test("D8: a visit made in the app without a link stays out of scope", async () => {
  const { deps, calls } = fakes({ visit: { ...VISIT, externalProvider: null, externalEventId: null } });
  assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code: "calendar_event_not_linked", status: 409 });
  assert.deepEqual(calls, ["find t1 v1"]);
});

test("D8: the new event of an imported visit is its exact double: hidden from the busy hours and the import list, not counted twice", () => {
  const link = {
    id: "v1",
    externalProvider: "GOOGLE" as const,
    externalEventId: "new1",
    status: "CONFIRMED",
    deletedAt: null,
    createdAt: new Date("2026-12-01T12:00:00.000Z"),
    appointmentDate: VISIT.appointmentDate,
    durationMinutes: 60,
  };
  const exact = { id: "new1", status: "confirmed", start: { dateTime: "2026-12-21T22:00:00.000Z" }, end: { dateTime: "2026-12-21T23:00:00.000Z" } };
  assert.deepEqual(Array.from(hiddenImportEvents("GOOGLE", [exact], [link])), ["GOOGLE:new1"]);
  // A linked event is never offered for import again, even when it was moved afterwards.
  const moved = { ...exact, start: { dateTime: "2026-12-25T21:00:00.000Z" }, end: { dateTime: "2026-12-25T22:00:00.000Z" } };
  assert.deepEqual(Array.from(linkedImportEvents("GOOGLE", [moved], [link])), ["GOOGLE:new1"]);
  assert.deepEqual(Array.from(hiddenImportEvents("GOOGLE", [moved], [link])), []);
});

test("a visit cancelled while the event was being made: the new event is removed and the answer says it can no longer be edited", async () => {
  for (const status of ["CANCELLED", "COMPLETED", "NO_SHOW"]) {
    const { deps, calls } = fakes({ old: null, relinked: false, afterwards: { ...VISIT, status } });
    assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code: "appointment_not_editable", status: 409 });
    assert.deepEqual(calls.filter((c) => c === "create" || c.startsWith("remove") || c.startsWith("relink")), ["create", "relink old1->new1", "remove new1"]);
  }
});

test("a visit deleted while the event was being made: the new event is removed and the visit is reported as gone", async () => {
  const { deps, calls } = fakes({ old: null, relinked: false, afterwards: null });
  assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code: "appointment_not_found", status: 404 });
  assert.ok(calls.includes("remove new1"));
});

test("the same lost write on a visit that is still open keeps saying the event exists", async () => {
  const { deps } = fakes({ old: null, relinked: false, afterwards: { ...VISIT, status: "PENDING" } });
  assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code: "calendar_event_exists", status: 409 });
});

test("the event removal failing does not hide why the write was lost", async () => {
  const { deps } = fakes({ old: null, relinked: false, removeFails: true, afterwards: { ...VISIT, status: "CANCELLED" } });
  assert.deepEqual(await recreateNativeEventCore(deps, "t1", "v1", NOW), { ok: false, code: "appointment_not_editable", status: 409 });
});
