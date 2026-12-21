// tests/minors-panel.test.ts
// Ticket #177: the minors policy in /admin/citas. The panel warns and never blocks; the companion is optional and is
// kept only for a minor under WITH_COMPANION. A companion that is kept must be a first name and a surname, not a
// phrase about who comes (owner, 8-dic). Database and calendar replaced by fakes (I/O injected).
// Run with: npx tsx --test tests/minors-panel.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createCore, editCore, type PanelDeps, type PanelTenant, type VisitRow } from "../src/lib/panel-appointments-core";
import { parsePanelCreate, parsePanelEdit } from "../src/lib/appointment-admin-rules";
import { isPlausibleCompanionName, storedCompanionName, type MinorsPolicy } from "../src/lib/minors-policy";

const NOW = new Date("2026-11-16T08:00:00-06:00");
const AT_10 = "2026-11-16T10:00:00-06:00";

const tenant = (minorsPolicy: PanelTenant["minorsPolicy"]): PanelTenant => ({
  id: "t1",
  vertical: "HEALTH",
  isBookingEnabled: true,
  businessHours: null,
  timeZone: "America/Mexico_City",
  serviceModes: "IN_PERSON",
  minorsPolicy,
  hasPhysicalLocation: false,
  address: null,
});

function visit(overrides: Partial<VisitRow> = {}): VisitRow {
  return {
    id: "v1",
    status: "PENDING",
    appointmentDate: new Date(AT_10),
    durationMinutes: 30,
    productId: "p1",
    customerName: "Leo Ruiz",
    customerPhone: "+525550000001",
    customerEmail: null,
    customerAge: 30,
    companionName: null,
    notes: null,
    modality: "IN_PERSON",
    petId: null,
    externalProvider: null,
    externalEventId: null,
    bookingChannel: "PANEL",
    ...overrides,
  };
}

function fakeDeps(policy: PanelTenant["minorsPolicy"], current: VisitRow = visit()) {
  const created: Record<string, unknown>[] = [];
  const updated: Record<string, unknown>[] = [];
  const deps: PanelDeps = {
    findProduct: async () => ({ id: "p1", name: "Servicio", durationMinutes: 30, itemType: "SERVICE", requiresBooking: true, visitModes: null }),
    guestUserId: async () => "guest-1",
    knownPatientName: async () => null,
    createVisit: async (input) => {
      created.push(input as unknown as Record<string, unknown>);
      return { ok: true, appointment: visit({ id: "new", customerAge: input.customerAge, companionName: input.companionName }) };
    },
    updateVisit: async (_t, v, changes) => {
      updated.push(changes as Record<string, unknown>);
      return { ok: true, appointment: { ...v, ...changes } as VisitRow };
    },
    reopenVisit: async (_t, v) => ({ ok: true, appointment: v }),
    hasCalendar: async () => false,
    updateEvent: async () => true,
    reopenEvent: async () => "none",
    moveImportedEvent: async () => ({ synced: true }),
    replaceEvent: async (_t, v) => v,
    reloadVisit: async () => current,
    freeSlots: async () => [],
    petName: async () => null,
    editTenant: async () => tenant(policy),
  };
  return { deps, created, updated };
}

const body = (overrides: Record<string, unknown> = {}) => ({
  productId: "p1",
  appointmentDate: AT_10,
  clientName: "Leo Ruiz",
  clientPhone: "+52 555 000 0001",
  clientAge: "9",
  ...overrides,
});

test("WITH_COMPANION: a minor without companion is saved and the answer carries the notice", async () => {
  const { deps, created } = fakeDeps("WITH_COMPANION");
  const res = await createCore({ role: "STAFF", tenant: tenant("WITH_COMPANION"), body: body(), now: NOW }, deps);
  assert.equal(res.status, 201);
  assert.equal(created.length, 1);
  assert.equal(created[0].companionName, null);
  assert.equal(res.body.minorsNotice, "companion_missing");
});

test("WITH_COMPANION: the companion is kept with its spaces collapsed", async () => {
  const { deps, created } = fakeDeps("WITH_COMPANION");
  const res = await createCore({ role: "STAFF", tenant: tenant("WITH_COMPANION"), body: body({ companionName: "  Ana  Ruiz " }), now: NOW }, deps);
  assert.equal(res.status, 201);
  assert.equal(created[0].companionName, "Ana Ruiz");
  assert.equal(res.body.minorsNotice, null);
});

test("NOT_SERVED: a minor is still saved, with a notice", async () => {
  const { deps, created } = fakeDeps("NOT_SERVED");
  const res = await createCore({ role: "STAFF", tenant: tenant("NOT_SERVED"), body: body({ companionName: "Ana Ruiz" }), now: NOW }, deps);
  assert.equal(res.status, 201);
  assert.equal(created[0].companionName, null, "no companion kept under NOT_SERVED");
  assert.equal(res.body.minorsNotice, "minor_not_served");
});

test("ALLOWED (default): nothing changes, no notice and no companion", async () => {
  const { deps, created } = fakeDeps("ALLOWED");
  const res = await createCore({ role: "STAFF", tenant: tenant("ALLOWED"), body: body({ companionName: "Ana Ruiz" }), now: NOW }, deps);
  assert.equal(res.status, 201);
  assert.equal(created[0].companionName, null);
  assert.equal(res.body.minorsNotice, null);
});

test("a business without the setting read yet behaves as ALLOWED", async () => {
  const { deps, created } = fakeDeps(undefined);
  const res = await createCore({ role: "STAFF", tenant: tenant(undefined), body: body({ companionName: "Ana Ruiz" }), now: NOW }, deps);
  assert.equal(created[0].companionName, null);
  assert.equal(res.body.minorsNotice, null);
});

test("an adult under WITH_COMPANION keeps no companion", async () => {
  const { deps, created } = fakeDeps("WITH_COMPANION");
  await createCore({ role: "STAFF", tenant: tenant("WITH_COMPANION"), body: body({ clientAge: "18", companionName: "Ana Ruiz" }), now: NOW }, deps);
  assert.equal(created[0].companionName, null);
});

test("the companion field is optional and capped like a name", () => {
  const ok = parsePanelCreate(body(), NOW);
  assert.ok(ok.ok);
  if (ok.ok) assert.equal(ok.data.companionName, null);
  const tooLong = parsePanelCreate(body({ companionName: "A".repeat(121) }), NOW);
  assert.deepEqual(tooLong, { ok: false, error: "validation_failed" });
  const edit = parsePanelEdit({ companionName: "Ana Ruiz" }, NOW);
  assert.ok(edit.ok);
  if (edit.ok) assert.equal(edit.data.companionName, "Ana Ruiz");
  const cleared = parsePanelEdit({ companionName: "" }, NOW);
  assert.ok(cleared.ok);
  if (cleared.ok) assert.equal(cleared.data.companionName, null);
});

test("edit: writing the age and the companion of an imported visit stores both and removes the label", async () => {
  const current = visit({ customerAge: null, bookingChannel: "IMPORT" });
  const { deps, updated } = fakeDeps("WITH_COMPANION", current);
  const res = await editCore(
    { role: "STAFF", tenantId: "t1", appointment: current, body: { clientAge: "9", companionName: "Ana Ruiz" }, now: NOW },
    deps,
  );
  assert.equal(res.status, 200);
  assert.equal(updated[0].customerAge, 9);
  assert.equal(updated[0].companionName, "Ana Ruiz");
  assert.equal(res.body.minorsNotice, null);
});

test("edit: a visit whose age becomes adult loses its companion", async () => {
  const current = visit({ customerAge: 9, companionName: "Ana Ruiz" });
  const { deps, updated } = fakeDeps("WITH_COMPANION", current);
  await editCore({ role: "STAFF", tenantId: "t1", appointment: current, body: { clientAge: "19" }, now: NOW }, deps);
  assert.equal(updated[0].companionName, null);
});

test("edit after the business left WITH_COMPANION: correcting the age of a minor keeps the stored companion", async () => {
  for (const policy of ["NOT_SERVED", "ALLOWED"] as const) {
    const current = visit({ customerAge: 9, companionName: "Ana Ruiz" });
    const { deps, updated } = fakeDeps(policy, current);
    const res = await editCore({ role: "STAFF", tenantId: "t1", appointment: current, body: { clientAge: "10" }, now: NOW }, deps);
    assert.equal(res.status, 200, policy);
    assert.equal(updated[0].customerAge, 10, policy);
    assert.equal("companionName" in updated[0], false, `${policy}: the companion is not touched`);
  }
});

test("edit after the business left WITH_COMPANION: an age of 18 or more removes the companion", async () => {
  for (const policy of ["NOT_SERVED", "ALLOWED"] as const) {
    const current = visit({ customerAge: 9, companionName: "Ana Ruiz" });
    const { deps, updated } = fakeDeps(policy, current);
    await editCore({ role: "STAFF", tenantId: "t1", appointment: current, body: { clientAge: "18" }, now: NOW }, deps);
    assert.equal(updated[0].companionName, null, policy);
  }
});

test("edit after the business left WITH_COMPANION: the stored companion is neither cleared nor replaced", async () => {
  const current = visit({ customerAge: 9, companionName: "Ana Ruiz" });
  const cleared = fakeDeps("NOT_SERVED", current);
  await editCore({ role: "STAFF", tenantId: "t1", appointment: current, body: { companionName: "", notes: "x" }, now: NOW }, cleared.deps);
  assert.equal("companionName" in cleared.updated[0], false, "the screen offers no way to clear it, so the server keeps it too");
  const other = fakeDeps("NOT_SERVED", current);
  await editCore({ role: "STAFF", tenantId: "t1", appointment: current, body: { companionName: "Luis Paz" }, now: NOW }, other.deps);
  assert.equal("companionName" in (other.updated[0] ?? {}), false, "no new companion under a policy that does not keep one");
  const none = fakeDeps("NOT_SERVED", visit({ customerAge: 9 }));
  await editCore({ role: "STAFF", tenantId: "t1", appointment: visit({ customerAge: 9 }), body: { companionName: "Luis Paz", notes: "x" }, now: NOW }, none.deps);
  assert.equal("companionName" in none.updated[0], false, "a visit without companion does not get one under NOT_SERVED");
});

test("edit: changing only the notes leaves the companion and the age untouched", async () => {
  const current = visit({ customerAge: 9, companionName: "Ana Ruiz" });
  const { deps, updated } = fakeDeps("WITH_COMPANION", current);
  await editCore({ role: "STAFF", tenantId: "t1", appointment: current, body: { notes: "Trae estudios" }, now: NOW }, deps);
  assert.equal("companionName" in updated[0], false);
});

test("the adapter reads the policy for create and for edit", () => {
  const read = (rel: string): string => readFileSync(path.join(__dirname, "..", rel), "utf8");
  assert.match(read("src/lib/panel-appointments.ts"), /minorsPolicy: true/);
  assert.match(read("src/app/api/appointments/route.ts"), /minorsPolicy: true/);
});

test("the agenda marks a visit without age when the business has a policy, and the card shows it with the companion", () => {
  const read = (rel: string): string => readFileSync(path.join(__dirname, "..", rel), "utf8");
  const route = read("src/app/api/appointments/route.ts");
  assert.match(route, /ageUnknown: showsAgeUnknown\(minorsPolicy, safeAgeOfRow\(a, agendaNow, agendaZone\)\)/);
  // #225: the patient piece is shared by the list card and the calendar's panel.
  const card = read("src/components/admin/appointments/VisitParts.tsx");
  assert.match(read("src/components/admin/appointments/AppointmentCard.tsx"), /<VisitPeople appt=\{appt\} \/>/);
  assert.match(read("src/components/admin/appointments/calendar/VisitDetail.tsx"), /<VisitPeople appt=\{appt\} roomy \/>/);
  assert.match(card, /appt\.ageUnknown/);
  assert.match(card, /t\.agenda\.ageUnknown/);
  assert.match(card, /t\.agenda\.companion/);
  const types = read("src/components/admin/appointments/types.ts");
  assert.match(types, /companionName\?: string \| null;/);
  assert.match(types, /ageUnknown\?: boolean;/);
});

test("the form reads the policy from the services list, asks the companion of a minor and shows the notice", () => {
  const read = (rel: string): string => readFileSync(path.join(__dirname, "..", rel), "utf8");
  assert.match(read("src/app/api/appointments/services/route.ts"), /minorsPolicy: minorsPolicyOf\(tenant\.minorsPolicy\)/);
  const hook = read("src/components/admin/appointments/useAppointmentForm.ts");
  assert.match(hook, /panelMinorsNotice\(/);
  assert.match(hook, /companionName: asksCompanion \? companion : undefined/);
  assert.match(hook, /body\.companionName = companion/);
  const panel = read("src/components/admin/appointments/AppointmentFormPanel.tsx");
  assert.match(panel, /t\.agenda\.form\.minorsNotice\[/);
  assert.match(panel, /id="appt-companion"/);
});

test("the panel texts exist in both languages and say nothing of one vertical", () => {
  const read = (rel: string): string => readFileSync(path.join(__dirname, "..", rel), "utf8");
  for (const file of ["es", "en", "types"]) {
    const text = read(`src/i18n/${file}.ts`);
    for (const key of ["ageUnknown", "companion", "companionName", "minorsNotice", "age_unknown", "companion_missing", "minor_not_served"]) {
      assert.match(text, new RegExp(`\\b${key}:`), `${file}: ${key}`);
    }
  }
});

test("an edit that only changes the companion is a panel edit", async () => {
  const { isPanelEdit } = await import("../src/lib/panel-appointments");
  assert.equal(isPanelEdit({ companionName: "Ana Ruiz" }), true);
  assert.equal(isPanelEdit({ companionName: "" }), true, "clearing it is an edit too");
});

// ── The companion must be a name (owner, 8-dic): the same list as the bot and the web, no exception ─────────────

test("create: a phrase or a family word as the companion of a minor is refused and nothing is saved", async () => {
  for (const companionName of ["su mamá", "yo lo acompaño", "Laura Papa", "Ana"]) {
    const { deps, created } = fakeDeps("WITH_COMPANION");
    const res = await createCore({ role: "STAFF", tenant: tenant("WITH_COMPANION"), body: body({ companionName }), now: NOW }, deps);
    assert.equal(res.status, 400, companionName);
    assert.equal(res.body.error, "companion_full_name_required", companionName);
    assert.equal(created.length, 0, `${companionName}: no visit`);
  }
});

test("create: an empty companion is still optional; the visit is saved with the notice", async () => {
  for (const companionName of ["", "   "]) {
    const { deps, created } = fakeDeps("WITH_COMPANION");
    const res = await createCore({ role: "STAFF", tenant: tenant("WITH_COMPANION"), body: body({ companionName }), now: NOW }, deps);
    assert.equal(res.status, 201, JSON.stringify(companionName));
    assert.equal(created[0].companionName, null);
    assert.equal(res.body.minorsNotice, "companion_missing");
  }
});

test("create: a companion that would not be kept is ignored without an error, as before", async () => {
  for (const policy of ["ALLOWED", "NOT_SERVED", undefined] as const) {
    const { deps, created } = fakeDeps(policy);
    const res = await createCore({ role: "STAFF", tenant: tenant(policy), body: body({ companionName: "su mamá" }), now: NOW }, deps);
    assert.equal(res.status, 201, String(policy));
    assert.equal(created[0].companionName, null, String(policy));
  }
  const adult = fakeDeps("WITH_COMPANION");
  const res = await createCore({ role: "STAFF", tenant: tenant("WITH_COMPANION"), body: body({ clientAge: "18", companionName: "su mamá" }), now: NOW }, adult.deps);
  assert.equal(res.status, 201, "an adult keeps no companion, so it is not checked");
});

test("create: whatever the panel keeps passes the companion rule, and only what it would keep is refused", async () => {
  const texts = ["su mamá", "Laura Papa", "Ana", "Ana Ruiz", "María de la Luz Pérez", "", "yo lo acompaño"];
  const policies: (MinorsPolicy | undefined)[] = ["ALLOWED", "WITH_COMPANION", "NOT_SERVED", undefined];
  for (const policy of policies) {
    for (const age of ["9", "18"]) {
      for (const companionName of texts) {
        const { deps, created } = fakeDeps(policy);
        const res = await createCore({ role: "STAFF", tenant: tenant(policy), body: body({ clientAge: age, companionName }), now: NOW }, deps);
        const kept = storedCompanionName({ policy: policy ?? "ALLOWED", age: Number(age), companionName });
        const label = `${policy}/${age}/${companionName}`;
        assert.equal(res.status, kept !== null && !isPlausibleCompanionName(kept) ? 400 : 201, label);
        if (res.status === 201) {
          const saved = created[0].companionName as string | null;
          assert.ok(saved === null || isPlausibleCompanionName(saved), label);
        }
      }
    }
  }
});

test("edit: a companion changed to a phrase or a family word is refused and nothing is written", async () => {
  for (const companionName of ["su mamá", "Laura Papa"]) {
    const current = visit({ customerAge: 9, companionName: "Ana Ruiz" });
    const { deps, updated } = fakeDeps("WITH_COMPANION", current);
    const res = await editCore({ role: "STAFF", tenantId: "t1", appointment: current, body: { companionName }, now: NOW }, deps);
    assert.equal(res.status, 400, companionName);
    assert.equal(res.body.error, "companion_full_name_required", companionName);
    assert.equal(updated.length, 0, `${companionName}: nothing written`);
  }
  const added = visit({ customerAge: null, bookingChannel: "IMPORT" });
  const imported = fakeDeps("WITH_COMPANION", added);
  const res = await editCore({ role: "STAFF", tenantId: "t1", appointment: added, body: { clientAge: "9", companionName: "su mamá" }, now: NOW }, imported.deps);
  assert.equal(res.status, 400, "writing the age and a phrase at once is refused too");
});

test("edit: a companion stored before this rule is not checked again, so the old visit can still be edited", async () => {
  const current = visit({ customerAge: 9, companionName: "su mamá" });
  const notes = fakeDeps("WITH_COMPANION", current);
  const r1 = await editCore({ role: "STAFF", tenantId: "t1", appointment: current, body: { notes: "Trae estudios" }, now: NOW }, notes.deps);
  assert.equal(r1.status, 200);
  assert.equal("companionName" in notes.updated[0], false);
  const age = fakeDeps("WITH_COMPANION", current);
  const r2 = await editCore({ role: "STAFF", tenantId: "t1", appointment: current, body: { clientAge: "10" }, now: NOW }, age.deps);
  assert.equal(r2.status, 200, "correcting the age keeps the stored companion without checking it");
  assert.equal("companionName" in age.updated[0], false);
  const same = fakeDeps("WITH_COMPANION", current);
  const r3 = await editCore({ role: "STAFF", tenantId: "t1", appointment: current, body: { companionName: " su  mamá ", notes: "x" }, now: NOW }, same.deps);
  assert.equal(r3.status, 200, "the same text sent again is not a change");
});

test("edit: clearing the companion or writing a real name is accepted", async () => {
  const current = visit({ customerAge: 9, companionName: "su mamá" });
  const cleared = fakeDeps("WITH_COMPANION", current);
  const r1 = await editCore({ role: "STAFF", tenantId: "t1", appointment: current, body: { companionName: "" }, now: NOW }, cleared.deps);
  assert.equal(r1.status, 200);
  assert.equal(cleared.updated[0].companionName, null);
  const named = fakeDeps("WITH_COMPANION", current);
  const r2 = await editCore({ role: "STAFF", tenantId: "t1", appointment: current, body: { companionName: "Ana Ruiz" }, now: NOW }, named.deps);
  assert.equal(r2.status, 200);
  assert.equal(named.updated[0].companionName, "Ana Ruiz");
});

test("edit: under another policy a phrase is ignored without an error, as before", async () => {
  const current = visit({ customerAge: 9, companionName: "Ana Ruiz" });
  const { deps, updated } = fakeDeps("NOT_SERVED", current);
  const res = await editCore({ role: "STAFF", tenantId: "t1", appointment: current, body: { companionName: "su mamá", notes: "x" }, now: NOW }, deps);
  assert.equal(res.status, 200);
  assert.equal("companionName" in updated[0], false);
});

test("the agenda form checks the companion before sending and shows the problem under the field", () => {
  const read = (rel: string): string => readFileSync(path.join(__dirname, "..", rel), "utf8");
  const hook = read("src/components/admin/appointments/useAppointmentForm.ts");
  assert.match(hook, /isPlausibleCompanionName\(/);
  assert.match(hook, /companionIssue/);
  assert.match(hook, /setError\(t\.apiErrors\.companion_full_name_required\)/);
  const panel = read("src/components/admin/appointments/AppointmentFormPanel.tsx");
  assert.match(panel, /id="appt-companion-issue"/);
  assert.match(panel, /aria-invalid=\{v\.companionIssue\}/);
  assert.match(panel, /t\.apiErrors\.companion_full_name_required/);
});
