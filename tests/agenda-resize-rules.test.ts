// Ticket #225 part 3: stretching a visit on the agenda calendar sends only its new length. The server checks it like
// any edit (hours for staff, conflicts, a minimum and a maximum, the same day), and a new length alone keeps the
// patient's confirmation and reminder (arch). Database and calendar are fakes.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isValidVisitMinutes, parsePanelEdit, resetsConfirmation } from "../src/lib/appointment-admin-rules";
import { editCore, endsSameDay, type PanelDeps, type PanelTenant, type VisitRow } from "../src/lib/panel-appointments-core";

const NOW = new Date("2026-11-16T08:00:00-06:00"); // Monday
const TENANT: PanelTenant = {
  id: "t1",
  vertical: "HEALTH",
  isBookingEnabled: true,
  businessHours: null, // default hours: 9 to 18
  timeZone: "America/Monterrey",
  serviceModes: "IN_PERSON",
  hasPhysicalLocation: true,
  address: "Calle 1",
};

function visit(overrides: Partial<VisitRow> = {}): VisitRow {
  return {
    id: "v1",
    status: "CONFIRMED",
    appointmentDate: new Date("2026-11-16T10:00:00-06:00"),
    durationMinutes: 30,
    productId: "p1",
    customerName: "Prueba Uno",
    customerPhone: "+525550000001",
    customerEmail: null,
    customerAge: 30,
    notes: null,
    modality: "IN_PERSON",
    petId: null,
    externalProvider: null,
    externalEventId: null,
    bookingChannel: "PANEL",
    internalNotes: null,
    ...overrides,
  } as VisitRow;
}

function fakeDeps(): { deps: PanelDeps; updated: Record<string, unknown>[]; events: number[] } {
  const updated: Record<string, unknown>[] = [];
  const events: number[] = [];
  const deps = {
    findProduct: async () => ({ id: "p1", name: "Consulta", durationMinutes: 30, itemType: "SERVICE", requiresBooking: true, visitModes: null }),
    updateVisit: async (_t: string, v: VisitRow, changes: Record<string, unknown>) => {
      updated.push(changes);
      return { ok: true, appointment: { ...v, ...changes } as VisitRow };
    },
    updateEvent: async (_t: string, _v: VisitRow, range: { start: Date; end: Date }) => {
      events.push(range.end.getTime() - range.start.getTime());
      return true;
    },
    hasCalendar: async () => true,
    reloadVisit: async () => null,
    freeSlots: async () => [],
    petName: async () => null,
    editTenant: async () => TENANT,
  } as unknown as PanelDeps;
  return { deps, updated, events };
}

test("a length is whole minutes in steps of 5, from 15 minutes to 12 hours", () => {
  for (const ok of [15, 45, 60, 720]) assert.equal(isValidVisitMinutes(ok), true, String(ok));
  for (const bad of [0, 10, 13, 725, 45.5, "45", null]) assert.equal(isValidVisitMinutes(bad), false, String(bad));
  assert.deepEqual(parsePanelEdit({ durationMinutes: 10 }, NOW), { ok: false, error: "duration_invalid" });
  const parsed = parsePanelEdit({ durationMinutes: 45 }, NOW);
  assert.equal(parsed.ok && parsed.data.durationMinutes, 45);
});

test("confirmation and reminder: main's rule, except a new length alone keeps them (arch's four cases)", () => {
  const before = { appointmentDate: new Date("2026-11-16T16:00:00Z"), durationMinutes: 30, productId: "p1" };
  // A new time: starts over.
  assert.equal(resetsConfirmation(before, { appointmentDate: new Date("2026-11-16T17:00:00Z") }), true);
  // Only the length (stretched): keeps.
  assert.equal(resetsConfirmation(before, { durationMinutes: 60 }), false);
  // Another service with the same length, same time: keeps (as in main).
  assert.equal(resetsConfirmation(before, { productId: "p2", durationMinutes: 30 }), false);
  // Another service with another length: starts over (as in main).
  assert.equal(resetsConfirmation(before, { productId: "p2", durationMinutes: 60 }), true);
  // Nothing about the time: keeps.
  assert.equal(resetsConfirmation(before, {}), false);
  assert.equal(resetsConfirmation(before, { appointmentDate: new Date("2026-11-16T16:00:00Z") }), false);
});

test("a visit ends on its own day; ending at midnight sharp still counts as that day", () => {
  const at23 = new Date("2026-11-16T23:00:00-06:00");
  assert.equal(endsSameDay(at23, 60, "America/Monterrey"), true);
  assert.equal(endsSameDay(at23, 75, "America/Monterrey"), false);
});

test("stretching sends only the length; the visit stays confirmed and its event gets the new end", async () => {
  const { deps, updated, events } = fakeDeps();
  const res = await editCore({ role: "STAFF", tenantId: "t1", appointment: visit(), body: { durationMinutes: 60 }, now: NOW }, deps);
  assert.equal(res.status, 200);
  assert.deepEqual(updated, [{ durationMinutes: 60 }]);
  assert.deepEqual(events, [60 * 60_000]);
});

test("staff cannot stretch past closing time; the owner can when asking to override", async () => {
  const late = visit({ appointmentDate: new Date("2026-11-16T17:30:00-06:00") });
  const staff = await editCore({ role: "STAFF", tenantId: "t1", appointment: late, body: { durationMinutes: 60, override: true }, now: NOW }, fakeDeps().deps);
  assert.deepEqual([staff.status, staff.body.error], [400, "outside_business_hours"]);
  const owner = await editCore({ role: "ADMIN", tenantId: "t1", appointment: late, body: { durationMinutes: 60, override: true }, now: NOW }, fakeDeps().deps);
  assert.equal(owner.status, 200);
});

test("no one stretches a visit past midnight, override or not", async () => {
  const night = visit({ appointmentDate: new Date("2026-11-16T23:30:00-06:00") });
  const owner = await editCore({ role: "ADMIN", tenantId: "t1", appointment: night, body: { durationMinutes: 60, override: true }, now: NOW }, fakeDeps().deps);
  assert.deepEqual([owner.status, owner.body.error], [400, "duration_crosses_day"]);
});

test("a visit that already started keeps its length, like its time (Editar's rule)", async () => {
  const started = visit({ appointmentDate: new Date("2026-11-16T07:30:00-06:00") });
  const res = await editCore({ role: "ADMIN", tenantId: "t1", appointment: started, body: { durationMinutes: 60 }, now: NOW }, fakeDeps().deps);
  assert.deepEqual([res.status, res.body.error], [400, "date_in_past"]);
});

test("the owner still moves a visit of two days with override: the same-day rule is only for a stretch", async () => {
  const tour = visit({ durationMinutes: 2880, appointmentDate: new Date("2026-11-17T09:00:00-06:00") });
  const res = await editCore(
    { role: "ADMIN", tenantId: "t1", appointment: tour, body: { appointmentDate: "2026-11-18T09:00:00-06:00", override: true }, now: NOW },
    fakeDeps().deps
  );
  assert.equal(res.status, 200);
});

test("wiring: the save resets confirmation only through the rule, and only a new time tells the patient", () => {
  const service = readFileSync(join(process.cwd(), "src/lib/appointments-panel-service.ts"), "utf8");
  const route = readFileSync(join(process.cwd(), "src/app/api/appointments/[id]/route.ts"), "utf8");
  const adapter = readFileSync(join(process.cwd(), "src/lib/panel-appointments.ts"), "utf8");
  assert.match(service, /resetsConfirmation\(visit, changes\) \? rescheduleResetState\(\) : \{\}/);
  // A new time tells the patient unless the person unchecked it (#225): without the field, it still tells (move-notice-choice).
  assert.match(route, /response\.status === 200 && body\.appointmentDate !== undefined && wantsMoveNotice\(body\)\) \{\s*await notifyMovedFromPanel/);
  assert.match(adapter, /const EDIT_KEYS = \[[^\]]*"durationMinutes"/);
  const list = readFileSync(join(process.cwd(), "src/app/api/appointments/route.ts"), "utf8");
  assert.match(list, /const movedNoticeOn = noticeEnabled\(policyRow, "moved"\);/);
  assert.match(list, /dragNotices: dragNoticesOf\(a, whatsappPermissionOf\(a, patientKeyOf\(a\.customerPhone\), optedOutKeys\), movedNoticeOn\)/);
});
