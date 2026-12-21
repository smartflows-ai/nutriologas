// tests/panel-appointments-core.test.ts
// Ticket #103: behavior of creating, editing and reopening visits from /admin/citas, with the database and the
// calendar replaced by fakes (I/O injected, like reminder-run). Covers roles, business hours, conflicts, the
// free times offered, the calendar warning, the email rule and the reopen rule.
// Run with: npx tsx --test tests/panel-appointments-core.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  createCore,
  editCore,
  reopenCore,
  type PanelDeps,
  type PanelProduct,
  type PanelTenant,
  type VisitRow,
} from "../src/lib/panel-appointments-core";

const NOW = new Date("2026-11-16T08:00:00-06:00"); // Monday
const AT_10 = "2026-11-16T10:00:00-06:00";
const AT_20 = "2026-11-16T20:00:00-06:00"; // outside the default hours (9 to 18)
const ALTERNATIVES = [{ date: "2026-11-16", time: "10:30", iso: "2026-11-16T10:30:00-06:00" }];

const TENANT: PanelTenant = {
  id: "t1",
  vertical: "HEALTH",
  isBookingEnabled: true,
  businessHours: null,
  timeZone: "America/Mexico_City",
  serviceModes: "IN_PERSON",
  hasPhysicalLocation: true,
  address: "Calle 1",
};

const PRODUCT: PanelProduct = { id: "p1", name: "Consulta", durationMinutes: 30, itemType: "SERVICE", requiresBooking: true, visitModes: null };

function visit(overrides: Partial<VisitRow> = {}): VisitRow {
  return {
    id: "v1",
    status: "PENDING",
    appointmentDate: new Date(AT_10),
    durationMinutes: 30,
    productId: "p1",
    customerName: "Luiz",
    customerPhone: "+525500000001",
    customerEmail: null,
    customerAge: 30,
    notes: null,
    modality: "IN_PERSON",
    petId: null,
    externalProvider: "GOOGLE",
    externalEventId: "evt-1",
    bookingChannel: "PANEL",
    internalNotes: "nota clinica",
    ...overrides,
  };
}

interface Calls {
  created: Record<string, unknown>[];
  updated: { changes: Record<string, unknown>; checkConflicts: boolean }[];
  reopened: string[];
  eventsUpdated: { summary: string }[];
  eventsReplaced: number;
  freeSlots: { exclude?: unknown }[];
  guestPhones: string[];
  movedImported: { before: VisitRow; after: VisitRow }[];
}

function fakeDeps(overrides: Partial<PanelDeps> = {}): { deps: PanelDeps; calls: Calls } {
  const calls: Calls = { created: [], updated: [], reopened: [], eventsUpdated: [], eventsReplaced: 0, freeSlots: [], guestPhones: [], movedImported: [] };
  const deps: PanelDeps = {
    findProduct: async (_t, id) => (id === "p1" ? PRODUCT : null),
    guestUserId: async (_t, phone) => {
      calls.guestPhones.push(phone);
      return "guest-1";
    },
    knownPatientName: async () => "Señora Prima",
    createVisit: async (input) => {
      calls.created.push(input as unknown as Record<string, unknown>);
      return { ok: true, appointment: visit({ id: "new", status: input.status, customerConfirmedAt: input.customerConfirmedAt ?? null } as Partial<VisitRow>) };
    },
    updateVisit: async (_t, v, changes, checkConflicts) => {
      calls.updated.push({ changes: changes as Record<string, unknown>, checkConflicts });
      return { ok: true, appointment: { ...v, ...changes } as VisitRow };
    },
    reopenVisit: async (_t, v, toStatus) => {
      calls.reopened.push(toStatus);
      return { ok: true, appointment: { ...v, status: toStatus, externalEventId: null } };
    },
    hasCalendar: async () => true,
    updateEvent: async (_t, _v, _r, text) => {
      calls.eventsUpdated.push(text);
      return true;
    },
    reopenEvent: async () => "none",
    moveImportedEvent: async (_t, before, after) => {
      calls.movedImported.push({ before, after });
      return { synced: true };
    },
    replaceEvent: async (_t, v) => {
      calls.eventsReplaced++;
      return { ...v, externalEventId: "evt-2" } as VisitRow;
    },
    reloadVisit: async (_t, id) => visit({ id }),
    freeSlots: async (input) => {
      calls.freeSlots.push({ exclude: input.exclude });
      return ALTERNATIVES;
    },
    petName: async () => null,
    editTenant: async () => TENANT,
    ...overrides,
  };
  return { deps, calls };
}

const createBody = (overrides: Record<string, unknown> = {}) => ({
  productId: "p1",
  appointmentDate: AT_10,
  clientName: "Luis Pérez",
  clientPhone: "+52 55 0000 0001",
  clientAge: "30",
  ...overrides,
});

// ── Create ───────────────────────────────────────────────────────────────────

// Defect: "visible" and "customers can book" used to close the panel. The team books any service.
test("the team books a service that customers cannot book on their own", async () => {
  const { deps, calls } = fakeDeps({ findProduct: async () => ({ ...PRODUCT, requiresBooking: false }) });
  const res = await createCore({ role: "STAFF", tenant: TENANT, body: createBody(), now: NOW }, deps);
  assert.equal(res.status, 201);
  assert.equal(calls.created.length, 1);
});

test("the panel looks a service up without requiring it to be visible in the store", async () => {
  const asked: boolean[] = [];
  const { deps } = fakeDeps({ findProduct: async (_t, _id, options) => { asked.push(options.activeOnly); return PRODUCT; } });
  await createCore({ role: "STAFF", tenant: TENANT, body: createBody(), now: NOW }, deps);
  assert.deepEqual(asked, [false]);
});


test("staff books a free time: checked, pending, owned by the phone's guest account", async () => {
  const { deps, calls } = fakeDeps();
  const res = await createCore({ role: "STAFF", tenant: TENANT, body: createBody({ clientEmail: "luis@mail.com" }), now: NOW }, deps);
  assert.equal(res.status, 201);
  assert.equal(calls.created.length, 1);
  assert.equal(calls.created[0].checkConflicts, true);
  assert.equal(calls.created[0].status, "PENDING");
  assert.equal(calls.created[0].userId, "guest-1");
  assert.equal(calls.created[0].customerEmail, "luis@mail.com");
  assert.deepEqual(calls.guestPhones, ["+52 55 0000 0001"]);
});

test("the response to staff never carries clinical notes", async () => {
  const { deps } = fakeDeps();
  const res = await createCore({ role: "STAFF", tenant: TENANT, body: createBody(), now: NOW }, deps);
  assert.equal("internalNotes" in res.body, false);
});

test("staff cannot book outside business hours, even asking to override; the nearest free times come back", async () => {
  const { deps, calls } = fakeDeps();
  const res = await createCore({ role: "STAFF", tenant: TENANT, body: createBody({ appointmentDate: AT_20, override: true }), now: NOW }, deps);
  assert.equal(res.status, 400);
  assert.equal(res.body.error, "outside_business_hours");
  assert.deepEqual(res.body.alternatives, ALTERNATIVES);
  assert.equal(calls.created.length, 0);
});

test("the owner may book outside hours or on top of a visit only when asking to override", async () => {
  const { deps, calls } = fakeDeps();
  const res = await createCore({ role: "ADMIN", tenant: TENANT, body: createBody({ appointmentDate: AT_20, override: true }), now: NOW }, deps);
  assert.equal(res.status, 201);
  assert.equal(calls.created[0].checkConflicts, false);
});

test("a taken time answers 409 with the nearest free times", async () => {
  const { deps } = fakeDeps({ createVisit: async () => ({ ok: false }) });
  const res = await createCore({ role: "STAFF", tenant: TENANT, body: createBody(), now: NOW }, deps);
  assert.equal(res.status, 409);
  assert.equal(res.body.error, "slot_unavailable");
  assert.deepEqual(res.body.alternatives, ALTERNATIVES);
});

test("an unknown or not bookable service is refused", async () => {
  const missing = await createCore({ role: "ADMIN", tenant: TENANT, body: createBody({ productId: "nope" }), now: NOW }, fakeDeps().deps);
  assert.equal(missing.status, 404);
  const { deps } = fakeDeps({ findProduct: async () => ({ ...PRODUCT, itemType: "PHYSICAL", requiresBooking: false }) });
  const physical = await createCore({ role: "ADMIN", tenant: TENANT, body: createBody(), now: NOW }, deps);
  assert.deepEqual([physical.status, physical.body.error], [400, "not_bookable"]);
});

test("'already confirmed' creates a confirmed visit with its confirmation time", async () => {
  const { deps, calls } = fakeDeps();
  await createCore({ role: "STAFF", tenant: TENANT, body: createBody({ alreadyConfirmed: true }), now: NOW }, deps);
  assert.equal(calls.created[0].status, "CONFIRMED");
  assert.equal((calls.created[0].customerConfirmedAt as Date).getTime(), NOW.getTime());
});

test("the panel does not book for another person (ticket #113): nothing is created", async () => {
  const { deps, calls } = fakeDeps();
  const res = await createCore(
    { role: "STAFF", tenant: TENANT, body: createBody({ forOtherPerson: true, requesterPhone: "+52 55 0000 0009" }), now: NOW },
    deps
  );
  assert.deepEqual([res.status, res.body.error], [400, "field_not_allowed"]);
  assert.equal(calls.created.length, 0);
});

test("a one-word name is refused before anything is created (ticket #113)", async () => {
  const { deps, calls } = fakeDeps();
  const res = await createCore({ role: "STAFF", tenant: TENANT, body: createBody({ clientName: "Luis" }), now: NOW }, deps);
  assert.deepEqual([res.status, res.body.error], [400, "full_name_required"]);
  assert.equal(calls.created.length, 0);
});

test("a pet business needs the pet's name; a both-modes service needs the modality", async () => {
  const pets = await createCore({ role: "STAFF", tenant: { ...TENANT, vertical: "VETERINARY" }, body: createBody(), now: NOW }, fakeDeps().deps);
  assert.deepEqual([pets.status, pets.body.error], [400, "pet_required"]);
  const both = await createCore({ role: "STAFF", tenant: { ...TENANT, serviceModes: "BOTH" }, body: createBody(), now: NOW }, fakeDeps().deps);
  assert.deepEqual([both.status, both.body.error], [400, "modality_required"]);
});

test("a connected calendar that got no event is reported, so the screen can warn", async () => {
  const { deps } = fakeDeps({
    createVisit: async () => ({ ok: true, appointment: visit({ id: "new", externalEventId: null }) }),
  });
  const res = await createCore({ role: "STAFF", tenant: TENANT, body: createBody(), now: NOW }, deps);
  assert.equal(res.body.calendarSynced, false);
  const noCalendar = fakeDeps({ hasCalendar: async () => false, createVisit: async () => ({ ok: true, appointment: visit({ externalEventId: null }) }) });
  const ok = await createCore({ role: "STAFF", tenant: TENANT, body: createBody(), now: NOW }, noCalendar.deps);
  assert.equal(ok.body.calendarSynced, true);
});

// ── Edit ─────────────────────────────────────────────────────────────────────

test("a cancelled or attended visit cannot be edited", async () => {
  const res = await editCore({ role: "ADMIN", tenantId: "t1", appointment: visit({ status: "CANCELLED" }), body: { clientName: "X" }, now: NOW }, fakeDeps().deps);
  assert.deepEqual([res.status, res.body.error], [400, "appointment_not_editable"]);
});

test("staff moving a visit onto a taken time gets 409 and free times that ignore the visit's own slot", async () => {
  const { deps, calls } = fakeDeps({ updateVisit: async () => ({ ok: false, reason: "slot_unavailable" }) });
  const res = await editCore(
    { role: "STAFF", tenantId: "t1", appointment: visit(), body: { appointmentDate: "2026-11-16T11:00:00-06:00", override: true }, now: NOW },
    deps
  );
  assert.equal(res.status, 409);
  assert.deepEqual(calls.freeSlots[0].exclude, { appointmentId: "v1", externalEventId: "evt-1" });
});

test("staff cannot move a visit outside business hours", async () => {
  const { deps, calls } = fakeDeps();
  const res = await editCore({ role: "STAFF", tenantId: "t1", appointment: visit(), body: { appointmentDate: AT_20, override: true }, now: NOW }, deps);
  assert.deepEqual([res.status, res.body.error], [400, "outside_business_hours"]);
  assert.equal(calls.updated.length, 0);
});

test("a name change updates only that field and the calendar event's text", async () => {
  const { deps, calls } = fakeDeps();
  const res = await editCore({ role: "STAFF", tenantId: "t1", appointment: visit(), body: { clientName: "Luis Pérez" }, now: NOW }, deps);
  assert.equal(res.status, 200);
  assert.deepEqual(calls.updated[0].changes, { customerName: "Luis Pérez" });
  assert.equal(calls.updated[0].checkConflicts, true);
  assert.match(calls.eventsUpdated[0].summary, /Luis/);
  assert.equal(calls.eventsReplaced, 0);
  assert.equal(res.body.calendarSynced, true);
});

test("a calendar that could not be updated is reported", async () => {
  const { deps } = fakeDeps({ updateEvent: async () => false });
  const res = await editCore({ role: "STAFF", tenantId: "t1", appointment: visit(), body: { clientName: "Luis Pérez" }, now: NOW }, deps);
  assert.equal(res.body.calendarSynced, false);
});

test("a modality change replaces the calendar event; a failed replace is reported with the real stored visit", async () => {
  const both = { ...PRODUCT, visitModes: "BOTH" as const };
  const ok = fakeDeps({ findProduct: async () => both });
  const res = await editCore({ role: "STAFF", tenantId: "t1", appointment: visit(), body: { modality: "ONLINE" }, now: NOW }, ok.deps);
  assert.equal(ok.calls.eventsReplaced, 1);
  assert.equal(res.body.calendarSynced, true);
  const failed = fakeDeps({ findProduct: async () => both, replaceEvent: async () => null, reloadVisit: async () => visit({ externalEventId: null }) });
  const res2 = await editCore({ role: "STAFF", tenantId: "t1", appointment: visit(), body: { modality: "ONLINE" }, now: NOW }, failed.deps);
  assert.equal(res2.body.calendarSynced, false);
  assert.equal(res2.body.externalEventId, null);
});

test("a new single-mode service sets its own modality", async () => {
  const online = { ...PRODUCT, id: "p2", visitModes: "ONLINE" as const };
  const { deps, calls } = fakeDeps({ findProduct: async (_t, id) => (id === "p2" ? online : PRODUCT) });
  await editCore({ role: "STAFF", tenantId: "t1", appointment: visit(), body: { productId: "p2" }, now: NOW }, deps);
  assert.equal(calls.updated[0].changes.modality, "ONLINE");
  assert.equal(calls.updated[0].changes.productId, "p2");
});

test("a visit deleted while it was being edited answers 404", async () => {
  const { deps } = fakeDeps({ updateVisit: async () => ({ ok: false, reason: "not_found" }) });
  const res = await editCore({ role: "STAFF", tenantId: "t1", appointment: visit(), body: { clientName: "Luis Pérez" }, now: NOW }, deps);
  assert.deepEqual([res.status, res.body.error], [404, "appointment_not_found"]);
});

// ── Reopen (owner decision of 2026-11-14) ────────────────────────────────────

test("reopening a past cancelled visit is refused", async () => {
  const res = await reopenCore({ tenantId: "t1", appointment: visit({ status: "CANCELLED", appointmentDate: new Date("2026-11-15T10:00:00-06:00") }), toStatus: "CONFIRMED", now: NOW }, fakeDeps().deps);
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.result.body.error, "restore_window_closed");
});

test("reopening a future no-show onto a taken time is refused with free times, for every role", async () => {
  const { deps } = fakeDeps({ reopenVisit: async () => ({ ok: false, reason: "slot_unavailable" }) });
  const res = await reopenCore({ tenantId: "t1", appointment: visit({ status: "NO_SHOW" }), toStatus: "CONFIRMED", now: NOW }, deps);
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.result.status, 409);
    assert.deepEqual(res.result.body.alternatives, ALTERNATIVES);
  }
});

test("reopening a future cancelled visit into a free slot brings its calendar event back", async () => {
  const { deps, calls } = fakeDeps();
  const res = await reopenCore({ tenantId: "t1", appointment: visit({ status: "CANCELLED", externalEventId: null }), toStatus: "CONFIRMED", now: NOW }, deps);
  assert.equal(res.ok, true);
  assert.deepEqual(calls.reopened, ["CONFIRMED"]);
  assert.equal(calls.eventsReplaced, 1);
});

test("a past no-show corrected by mistake is allowed without a slot check", async () => {
  const { deps, calls } = fakeDeps();
  const res = await reopenCore({ tenantId: "t1", appointment: visit({ status: "NO_SHOW", appointmentDate: new Date("2026-11-15T10:00:00-06:00") }), toStatus: "CONFIRMED", now: NOW }, deps);
  assert.equal(res.ok, true);
  assert.equal(calls.reopened.length, 0);
});

test("a status change that is not a reopen does nothing here", async () => {
  const { deps, calls } = fakeDeps();
  const res = await reopenCore({ tenantId: "t1", appointment: visit({ status: "PENDING" }), toStatus: "CONFIRMED", now: NOW }, deps);
  assert.equal(res.ok, true);
  assert.equal(calls.reopened.length + calls.eventsReplaced, 0);
});

// ── Imported visits (ticket #189; plan importadas-mover-google part 1 v14): a move reaches the event, only its time ──

const imported = (overrides: Partial<VisitRow> = {}) => visit({ bookingChannel: "IMPORT", ...overrides });

test("moving an imported visit: saved, its event follows through the move path only (owner, 19-dic)", async () => {
  const { deps, calls } = fakeDeps();
  const before = imported();
  const res = await editCore(
    { role: "STAFF", tenantId: "t1", appointment: before, body: { appointmentDate: "2026-11-16T11:00:00-06:00" }, now: NOW },
    deps
  );
  assert.equal(res.status, 200);
  assert.equal(calls.updated.length, 1);
  assert.equal(calls.eventsUpdated.length, 0);
  assert.equal(calls.eventsReplaced, 0);
  assert.equal(calls.movedImported.length, 1);
  assert.equal(calls.movedImported[0].before.appointmentDate.getTime(), before.appointmentDate.getTime());
  assert.equal(calls.movedImported[0].after.appointmentDate.toISOString(), "2026-11-16T17:00:00.000Z");
  assert.equal(res.body.calendarSynced, true);
  assert.equal(res.body.calendarState, "imported");
  assert.equal(res.body.externalEventId, "evt-1");
  assert.equal(res.body.calendarNote, undefined);
});

test("moving an imported visit whose event was changed in the calendar: saved, and the answer says so", async () => {
  const { deps } = fakeDeps({ moveImportedEvent: async () => ({ synced: false, note: "calendar_changed" }) });
  const res = await editCore(
    { role: "STAFF", tenantId: "t1", appointment: imported(), body: { appointmentDate: "2026-11-16T11:00:00-06:00" }, now: NOW },
    deps
  );
  assert.equal(res.status, 200);
  assert.equal(res.body.calendarSynced, false);
  assert.equal(res.body.calendarNote, "calendar_changed");
});

test("moving an imported visit whose event is gone: the stored visit (link cleared) is what comes back (owner, Q29)", async () => {
  const { deps } = fakeDeps({
    moveImportedEvent: async () => ({ synced: true, linkCleared: true }),
    reloadVisit: async (_t, id) => imported({ id, externalProvider: null, externalEventId: null }),
  });
  const res = await editCore(
    { role: "STAFF", tenantId: "t1", appointment: imported(), body: { appointmentDate: "2026-11-16T11:00:00-06:00" }, now: NOW },
    deps
  );
  assert.equal(res.body.externalEventId, null);
  assert.equal(res.body.calendarSynced, true);
});

test("editing the text or the modality of an imported visit never touches its event", async () => {
  const both = { ...PRODUCT, visitModes: "BOTH" as const };
  const { deps, calls } = fakeDeps({ findProduct: async () => both });
  await editCore({ role: "ADMIN", tenantId: "t1", appointment: imported(), body: { clientName: "Ana López" }, now: NOW }, deps);
  await editCore({ role: "ADMIN", tenantId: "t1", appointment: imported(), body: { modality: "ONLINE" }, now: NOW }, deps);
  assert.equal(calls.updated.length, 2);
  assert.equal(calls.eventsUpdated.length + calls.eventsReplaced, 0);
});

test("reopening an imported visit keeps its link and creates no event", async () => {
  const { deps, calls } = fakeDeps({
    reopenVisit: async (_t, v, toStatus) => {
      calls.reopened.push(toStatus);
      return { ok: true, appointment: { ...v, status: toStatus } };
    },
  });
  const res = await reopenCore({ tenantId: "t1", appointment: imported({ status: "CANCELLED" }), toStatus: "CONFIRMED", now: NOW }, deps);
  assert.equal(res.ok, true);
  assert.deepEqual(calls.reopened, ["CONFIRMED"]);
  assert.equal(calls.eventsReplaced, 0);
  if (res.ok) {
    assert.equal(res.calendarSynced, true);
    assert.equal(res.appointment?.externalEventId, "evt-1");
  }
});

test("a visit of any other channel still updates its event (unchanged behavior)", async () => {
  const { deps, calls } = fakeDeps();
  const res = await editCore(
    { role: "STAFF", tenantId: "t1", appointment: visit({ bookingChannel: "WHATSAPP" }), body: { clientName: "Luis Pérez" }, now: NOW },
    deps
  );
  assert.equal(calls.eventsUpdated.length, 1);
  assert.equal(res.body.calendarState, "synced");
});

// ── Real catalog cases by vertical, through the real create path (assistant role, business hours, pets) ──────────

import { SCENARIOS } from "./helpers/booking-scenarios";

const AT_9 = "2026-11-16T09:00:00-06:00"; // Monday, the first time of the default hours

for (const scenario of SCENARIOS) {
  test(`[${scenario.vertical}] ${scenario.name}: the assistant ${scenario.expect.team ? "books it" : "does not get it"}`, async () => {
    const { item } = scenario;
    const product: PanelProduct = { id: "p1", name: scenario.name, durationMinutes: item.durationMinutes, itemType: item.itemType, requiresBooking: item.requiresBooking, visitModes: null };
    const tenant: PanelTenant = { ...TENANT, vertical: scenario.vertical as PanelTenant["vertical"], isBookingEnabled: scenario.tenantBooking };
    const { deps, calls } = fakeDeps({ findProduct: async () => product });
    const body = createBody({ appointmentDate: AT_9, ...(scenario.vertical === "VETERINARY" || scenario.vertical === "PET_CARE" ? { petName: "Max" } : {}) });
    const res = await createCore({ role: "STAFF", tenant, body, now: NOW }, deps);
    if (scenario.expect.team) {
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.equal(calls.created.length, 1);
      assert.equal(calls.created[0].durationMinutes, item.durationMinutes || 30, "the visit blocks the service duration, or 30 for an old service with none");
    } else {
      assert.deepEqual([res.status, res.body.error], [400, "not_bookable"]);
      assert.equal(calls.created.length, 0, "nothing is stored");
    }
  });
}

test("a service longer than the open hours is listed for the team but a session cannot fit: assistant refused, owner can override", async () => {
  const product: PanelProduct = { id: "p1", name: "Long", durationMinutes: 4320, itemType: "SERVICE", requiresBooking: true, visitModes: null };
  const staff = fakeDeps({ findProduct: async () => product });
  const refused = await createCore({ role: "STAFF", tenant: TENANT, body: createBody({ appointmentDate: AT_9 }), now: NOW }, staff.deps);
  assert.notEqual(refused.status, 201);
  assert.equal(staff.calls.created.length, 0);
  const owner = fakeDeps({ findProduct: async () => product });
  const allowed = await createCore({ role: "ADMIN", tenant: TENANT, body: createBody({ appointmentDate: AT_9, override: true }), now: NOW }, owner.deps);
  assert.equal(allowed.status, 201);
});

// Plan importadas-mover-google, P12 (owner, 2026-12-19): reopen with the cancel setting.
test("reopening a painted native visit restores its event instead of making a new one", async () => {
  const { deps, calls } = fakeDeps({ reopenEvent: async () => "restored" });
  const res = await reopenCore({ tenantId: "t1", appointment: visit({ status: "CANCELLED" }), toStatus: "CONFIRMED", now: NOW }, deps);
  assert.equal(res.ok, true);
  assert.equal(calls.eventsReplaced, 0);
});

test("reopening a native visit whose event is unpainted or gone makes a new event, as before", async () => {
  for (const outcome of ["unmarked", "gone", "none"] as const) {
    const { deps, calls } = fakeDeps({ reopenEvent: async () => outcome });
    await reopenCore({ tenantId: "t1", appointment: visit({ status: "CANCELLED" }), toStatus: "CONFIRMED", now: NOW }, deps);
    assert.equal(calls.eventsReplaced, 1, outcome);
  }
});

test("reopening an imported visit never makes a new event, even when its event is gone (Q24)", async () => {
  for (const outcome of ["gone", "restored", "none", "failed"] as const) {
    const { deps, calls } = fakeDeps({ reopenEvent: async () => outcome });
    const res = await reopenCore(
      { tenantId: "t1", appointment: visit({ status: "CANCELLED", bookingChannel: "IMPORT" } as Partial<VisitRow>), toStatus: "CONFIRMED", now: NOW },
      deps,
    );
    assert.equal(res.ok, true, outcome);
    assert.equal(calls.eventsReplaced, 0, outcome);
    if (res.ok) assert.equal(res.calendarSynced, outcome !== "failed", outcome);
  }
});

// ── #245 D7: "Usar la hora de tu calendario" reads the event before it writes ───────────────────────────────────────

test("D7: a change of the time alone asks to skip the write when the event is already there; a length alone does too", async () => {
  for (const body of [{ appointmentDate: "2026-11-16T11:00:00-06:00" }, { durationMinutes: 45 }]) {
    const seen: unknown[] = [];
    const { deps } = fakeDeps({ updateEvent: async (_t, _v, _r, _text, options) => (seen.push(options), true) });
    const res = await editCore({ role: "STAFF", tenantId: "t1", appointment: visit({ bookingChannel: "WHATSAPP" }), body, now: NOW }, deps);
    assert.equal(res.status, 200);
    assert.deepEqual(seen, [{ onlyIfMoved: true }], JSON.stringify(body));
  }
});

test("D7: any edit that also changes the text, or only the text, writes as before", async () => {
  for (const body of [{ clientName: "Luis Pérez" }, { appointmentDate: "2026-11-16T11:00:00-06:00", clientName: "Luis Pérez" }, { notes: "otra nota" }]) {
    const seen: unknown[] = [];
    const { deps } = fakeDeps({ updateEvent: async (_t, _v, _r, _text, options) => (seen.push(options), true) });
    await editCore({ role: "STAFF", tenantId: "t1", appointment: visit({ bookingChannel: "WHATSAPP" }), body, now: NOW }, deps);
    assert.deepEqual(seen, [{ onlyIfMoved: false }], JSON.stringify(body));
  }
});

// ── Age or year of birth (#247) ──────────────────────────────────────────────

test("a visit created from the panel without an age or year is saved with no age data", async () => {
  const { deps, calls } = fakeDeps();
  const res = await createCore({ role: "STAFF", tenant: TENANT, body: createBody({ clientAge: "" }), now: NOW }, deps);
  assert.equal(res.status, 201);
  assert.equal(calls.created[0].customerAge, null);
  assert.equal(calls.created[0].customerBirthYear, null);
  assert.equal(calls.created[0].customerAgeStatedOn, null);
});

test("a stated age is stored with the moment it was said; a year is stored as a year and never as an age", async () => {
  const a = fakeDeps();
  await createCore({ role: "STAFF", tenant: TENANT, body: createBody({ clientAge: "17" }), now: NOW }, a.deps);
  assert.equal(a.calls.created[0].customerAge, 17);
  assert.equal(a.calls.created[0].customerBirthYear, null);
  assert.deepEqual(a.calls.created[0].customerAgeStatedOn, NOW);
  const y = fakeDeps();
  await createCore({ role: "STAFF", tenant: TENANT, body: createBody({ clientAge: "2008" }), now: NOW }, y.deps);
  assert.equal(y.calls.created[0].customerAge, null);
  assert.equal(y.calls.created[0].customerBirthYear, 2008);
  assert.equal(y.calls.created[0].customerAgeStatedOn, null);
});

test("an age or year out of range is refused and nothing is created", async () => {
  for (const bad of ["121", "1899", "2999"]) {
    const { deps, calls } = fakeDeps();
    const res = await createCore({ role: "STAFF", tenant: TENANT, body: createBody({ clientAge: bad }), now: NOW }, deps);
    assert.equal(res.status, 400, bad);
    assert.equal((res.body as { error: string }).error, "age_invalid", bad);
    assert.equal(calls.created.length, 0, bad);
  }
});

test("a known patient with no age typed carries the data of their latest visit", async () => {
  const carried = { customerAge: 16, customerBirthYear: null, customerAgeStatedOn: new Date("2026-06-01T12:00:00Z") };
  const { deps, calls } = fakeDeps({ knownPatientAge: async () => carried });
  await createCore({ role: "STAFF", tenant: TENANT, body: createBody({ clientAge: "" }), now: NOW }, deps);
  assert.equal(calls.created[0].customerAge, 16);
  assert.deepEqual(calls.created[0].customerAgeStatedOn, carried.customerAgeStatedOn);
});

test("what is typed wins over the data of the latest visit", async () => {
  const carried = { customerAge: 16, customerBirthYear: null, customerAgeStatedOn: new Date("2026-06-01T12:00:00Z") };
  const { deps, calls } = fakeDeps({ knownPatientAge: async () => carried });
  await createCore({ role: "STAFF", tenant: TENANT, body: createBody({ clientAge: "1990" }), now: NOW }, deps);
  assert.equal(calls.created[0].customerAge, null);
  assert.equal(calls.created[0].customerBirthYear, 1990);
});

test("the minors rule reads the safe age: a birth year of 2010 is a minor, so a companion is asked under WITH_COMPANION", async () => {
  const { deps } = fakeDeps();
  const tenant = { ...TENANT, minorsPolicy: "WITH_COMPANION" } as PanelTenant;
  const res = await createCore({ role: "STAFF", tenant, body: createBody({ clientAge: "2010" }), now: NOW }, deps);
  assert.equal(res.status, 201);
  assert.ok((res.body as { minorsNotice?: unknown }).minorsNotice, "a minor without companion gets the notice");
});

test("an edit with an age says it now; with a year replaces the age; empty removes everything", async () => {
  const stated = visit({ customerAge: 30, customerAgeStatedOn: new Date("2026-01-01T12:00:00Z") } as Partial<VisitRow>);
  const y = fakeDeps();
  await editCore({ role: "STAFF", tenantId: "t1", appointment: stated, body: { clientAge: "1999" }, now: NOW }, y.deps);
  assert.deepEqual(y.calls.updated[0].changes, { customerAge: null, customerBirthYear: 1999, customerAgeStatedOn: null });
  const a = fakeDeps();
  await editCore({ role: "STAFF", tenantId: "t1", appointment: stated, body: { clientAge: "41" }, now: NOW }, a.deps);
  assert.deepEqual(a.calls.updated[0].changes, { customerAge: 41, customerBirthYear: null, customerAgeStatedOn: NOW });
  const e = fakeDeps();
  await editCore({ role: "STAFF", tenantId: "t1", appointment: stated, body: { clientAge: "" }, now: NOW }, e.deps);
  assert.deepEqual(e.calls.updated[0].changes, { customerAge: null, customerBirthYear: null, customerAgeStatedOn: null });
});

test("an edit that does not send the age leaves the age data alone", async () => {
  const { deps, calls } = fakeDeps();
  await editCore({ role: "STAFF", tenantId: "t1", appointment: visit(), body: { notes: "x" }, now: NOW }, deps);
  const changes = calls.updated[0].changes;
  assert.equal("customerAge" in changes, false);
  assert.equal("customerBirthYear" in changes, false);
  assert.equal("customerAgeStatedOn" in changes, false);
});
