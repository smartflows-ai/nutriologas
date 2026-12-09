// tests/appointment-import.test.ts
// Ticket #201: the core that saves the ticked rows of the import table. The calendar, the database and the booking
// service are fakes (I/O injected, like reminder-run). The server re-reads each event and takes its date, time and
// duration from there; a row that changed, is invalid or already there comes back with its reason; the rest enter.
// Run with: npx tsx --test tests/appointment-import.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { runImport, type ImportCoreDeps } from "../src/lib/appointment-import";
import type { CreateAppointmentInput } from "../src/lib/appointments-service";
import type { ImportRequest } from "../src/lib/import-rows";

const NOW = new Date("2026-12-01T18:00:00.000Z");
const CTX = { tenantId: "t1", now: NOW, reminderLeadMinutes: 24 * 60 };

function event(id: string, start = "2026-12-10T16:00:00.000Z", end = "2026-12-10T16:30:00.000Z") {
  return { id, status: "confirmed", updated: "2026-11-20T10:00:00.000Z", summary: `Título ${id}`, description: "nota", start: { dateTime: start }, end: { dateTime: end } };
}

function row(id: string, overrides: Record<string, unknown> = {}) {
  const e = event(id);
  return {
    eventId: id,
    seen: { updated: e.updated, start: e.start.dateTime, end: e.end.dateTime },
    name: "Ana López",
    phone: "5550001234",
    productId: "p1",
    ...overrides,
  };
}

interface Calls {
  created: CreateAppointmentInput[];
  users: string[];
}

function fakeDeps(events: Record<string, unknown>, overrides: Partial<ImportCoreDeps> = {}): { deps: ImportCoreDeps; calls: Calls } {
  const calls: Calls = { created: [], users: [] };
  const linked = new Set<string>();
  const deps: ImportCoreDeps = {
    readEvent: async (id) => (events[id] as never) ?? null,
    linkedEventIds: async (ids) => new Set(ids.filter((id) => linked.has(id))),
    serviceIds: async () => new Set(["p1"]),
    teamNumbers: async () => ["+52 555 999 0000"],
    knownPatient: async () => null,
    overlapsFor: async () => ({ app: false, calendar: false }),
    guestUserId: async (phoneKey) => {
      calls.users.push(phoneKey);
      return `user-${phoneKey}`;
    },
    create: async (input) => {
      if (linked.has(input.linkedEvent?.externalEventId ?? "")) return { ok: false, reason: "already_imported" };
      linked.add(input.linkedEvent?.externalEventId ?? "");
      calls.created.push(input);
      return { ok: true } as never;
    },
    ...overrides,
  };
  return { deps, calls };
}

const request = (mode: ImportRequest["mode"], rows: unknown[]) => ({ mode, rows }) as ImportRequest;

test("import: date, time and duration come from the event re-read, never from the screen", async () => {
  const { deps, calls } = fakeDeps({ a: event("a", "2026-12-10T16:00:00.000Z", "2026-12-10T17:15:00.000Z") });
  const seen = { updated: "2026-11-20T10:00:00.000Z", start: "2026-12-10T16:00:00.000Z", end: "2026-12-10T17:15:00.000Z" };
  const result = await runImport(request("import", [row("a", { seen })]), CTX, deps);
  assert.equal(result.rows[0].outcome, "created");
  assert.equal(calls.created[0].appointmentDate.toISOString(), "2026-12-10T16:00:00.000Z");
  assert.equal(calls.created[0].durationMinutes, 75);
});

test("import: an imported visit to come is linked, unchecked, consented by the business, pending and silent (#219)", async () => {
  const { deps, calls } = fakeDeps({ a: event("a") });
  await runImport(request("import", [row("a")]), CTX, deps);
  const input = calls.created[0];
  assert.equal(input.bookingChannel, "IMPORT");
  assert.deepEqual(input.linkedEvent, { externalProvider: "GOOGLE", externalEventId: "a" });
  assert.equal(input.checkConflicts, false);
  assert.equal(input.whatsappConsentSource, "BUSINESS_IMPORT");
  assert.equal(input.whatsappConsentAt?.getTime(), NOW.getTime());
  // #219 (D1): it waits for the patient's confirmation; nobody confirmed it yet.
  assert.equal(input.status, "PENDING");
  assert.equal(input.customerConfirmedAt, null);
  assert.equal(input.customerPhone, "+525550001234");
  assert.equal(input.customerName, "Ana López");
  assert.equal(input.userId, "user-525550001234");
  assert.equal(input.notes, "Título a\nnota");
  // The reminder (24 h before 10-dic 16:00) is still ahead on 1-dic: it goes out at its time.
  assert.equal(input.reminderSentAt, null);
});

test("import: a visit to come whose reminder moment already passed enters pending with no 'sent' mark (#219, D2)", async () => {
  // reminderSentAt means a message went out. The reminder job sends nothing to it (an imported visit created after
  // its reminder moment), so there is no burst either.
  const soon = event("a", "2026-12-02T10:00:00.000Z", "2026-12-02T10:30:00.000Z");
  const { deps, calls } = fakeDeps({ a: soon });
  const seen = { updated: soon.updated, start: soon.start.dateTime, end: soon.end.dateTime };
  await runImport(request("import", [row("a", { seen })]), CTX, deps);
  assert.equal(calls.created[0].status, "PENDING");
  assert.equal(calls.created[0].customerConfirmedAt, null);
  assert.equal(calls.created[0].reminderSentAt, null);
});

test("import: a past visit is 'attended' unless marked 'did not come', and is not confirmed", async () => {
  const past = event("a", "2026-11-10T16:00:00.000Z", "2026-11-10T16:30:00.000Z");
  const pastB = { ...event("b", "2026-11-11T16:00:00.000Z", "2026-11-11T16:30:00.000Z") };
  const { deps, calls } = fakeDeps({ a: past, b: pastB });
  const seenOf = (e: typeof past) => ({ updated: e.updated, start: e.start.dateTime, end: e.end.dateTime });
  await runImport(request("import", [row("a", { seen: seenOf(past) }), row("b", { seen: seenOf(pastB), status: "NO_SHOW" })]), CTX, deps);
  assert.deepEqual(calls.created.map((c) => c.status), ["COMPLETED", "NO_SHOW"]);
  assert.deepEqual(calls.created.map((c) => c.customerConfirmedAt ?? null), [null, null]);
});

test("changed: moved, edited, cancelled or gone in Google since it was read → that row returns, the others enter", async () => {
  const moved = event("b", "2026-12-10T18:00:00.000Z", "2026-12-10T18:30:00.000Z");
  const edited = { ...event("c"), updated: "2026-11-30T10:00:00.000Z" };
  const cancelled = { ...event("d"), status: "cancelled" };
  const { deps, calls } = fakeDeps({ a: event("a"), b: moved, c: edited, d: cancelled });
  const result = await runImport(request("import", [row("a"), row("b"), row("c"), row("d"), row("gone")]), CTX, deps);
  assert.deepEqual(result.rows.map((r) => r.outcome), ["created", "changed", "changed", "changed", "changed"]);
  assert.equal(calls.created.length, 1);
  assert.deepEqual(result.counts, { visits: 1, newPatients: 1, warnings: 0, returned: 4 });
});

test("invalid: the server checks every row again and returns only the bad one with its reasons", async () => {
  const { deps, calls } = fakeDeps({ a: event("a"), b: event("b"), c: event("c") });
  const result = await runImport(
    request("import", [row("a"), row("b", { phone: "+52 555 999 0000" }), row("c", { name: "Ana", productId: "hidden" })]),
    CTX,
    deps
  );
  assert.deepEqual(result.rows.map((r) => r.outcome), ["created", "invalid", "invalid"]);
  assert.deepEqual(result.rows[1].problems, [{ field: "phone", code: "phone_business" }]);
  assert.deepEqual(result.rows[2].problems?.map((p) => p.code), ["name_not_full", "service_unknown"]);
  assert.equal(calls.created.length, 1);
});

test("already: an event some visit already links is never imported again (also on a second run)", async () => {
  const { deps, calls } = fakeDeps({ a: event("a"), b: event("b") });
  const first = await runImport(request("import", [row("a"), row("b")]), CTX, deps);
  const second = await runImport(request("import", [row("a"), row("b")]), CTX, deps);
  assert.deepEqual(first.rows.map((r) => r.outcome), ["created", "created"]);
  assert.deepEqual(second.rows.map((r) => r.outcome), ["already", "already"]);
  assert.equal(calls.created.length, 2);
});

test("already: two imports of the same event at once end with one visit (the service refuses the second)", async () => {
  const { deps, calls } = fakeDeps({ a: event("a") }, { linkedEventIds: async () => new Set() });
  const [one, two] = await Promise.all([
    runImport(request("import", [row("a")]), CTX, deps),
    runImport(request("import", [row("a")]), CTX, deps),
  ]);
  assert.deepEqual([one.rows[0].outcome, two.rows[0].outcome].sort(), ["already", "created"]);
  assert.equal(calls.created.length, 1);
});

test("same number twice in one batch: one person, both visits, the person is resolved once", async () => {
  const { deps, calls } = fakeDeps({ a: event("a"), b: event("b", "2026-12-17T16:00:00.000Z", "2026-12-17T16:30:00.000Z") });
  const b = event("b", "2026-12-17T16:00:00.000Z", "2026-12-17T16:30:00.000Z");
  const result = await runImport(
    request("import", [row("a"), row("b", { phone: "+52 555 000 1234", seen: { updated: b.updated, start: b.start.dateTime, end: b.end.dateTime } })]),
    CTX,
    deps
  );
  assert.deepEqual(result.rows.map((r) => r.outcome), ["created", "created"]);
  assert.deepEqual(calls.users, ["525550001234"]);
  assert.deepEqual(calls.created.map((c) => c.userId), ["user-525550001234", "user-525550001234"]);
  assert.equal(result.counts.newPatients, 1);
});

test("a patient with 5 upcoming visits enters complete: the import has no visit limit", async () => {
  const days = [10, 11, 12, 13, 14];
  const events = Object.fromEntries(days.map((d) => [`v${d}`, event(`v${d}`, `2026-12-${d}T16:00:00.000Z`, `2026-12-${d}T16:30:00.000Z`)]));
  const { deps, calls } = fakeDeps(events);
  const rows = days.map((d) => {
    const e = events[`v${d}`];
    return row(`v${d}`, { seen: { updated: e.updated, start: e.start.dateTime, end: e.end.dateTime } });
  });
  const result = await runImport(request("import", rows), CTX, deps);
  assert.equal(result.rows.every((r) => r.outcome === "created"), true);
  assert.equal(calls.created.length, 5);
});

test("preview: counts without writing anything; new patients count once per number", async () => {
  const known = "525550009876";
  const { deps, calls } = fakeDeps(
    { a: event("a"), b: event("b"), c: event("c") },
    { knownPatient: async (key) => (key === known ? { name: "Rosa Pérez" } : null), overlapsFor: async (_s, _e, id) => ({ app: id === "c", calendar: false }) }
  );
  const result = await runImport(request("preview", [row("a"), row("b"), row("c", { phone: "5550009876", name: "Rosa Pérez" })]), CTX, deps);
  assert.deepEqual(result.rows.map((r) => r.outcome), ["ready", "ready", "ready"]);
  assert.deepEqual(result.rows[2].warnings, ["overlap_app"]);
  assert.deepEqual(result.counts, { visits: 3, newPatients: 1, warnings: 1, returned: 0 });
  assert.equal(calls.created.length + calls.users.length, 0);
});

test("warnings never block: an overlap or the same number with another name still enters", async () => {
  const { deps, calls } = fakeDeps({ a: event("a"), b: event("b") }, { overlapsFor: async () => ({ app: true, calendar: true }) });
  const result = await runImport(request("import", [row("a"), row("b", { name: "Rosa Pérez" })]), CTX, deps);
  assert.deepEqual(result.rows.map((r) => r.outcome), ["created", "created"]);
  assert.deepEqual(result.rows[0].warnings, ["overlap_app", "overlap_calendar", "same_phone_other_name"]);
  assert.equal(calls.created.length, 2);
});

test("a save that fails returns that row; the others still enter", async () => {
  let n = 0;
  const { deps, calls } = fakeDeps({ a: event("a"), b: event("b") });
  const failing: ImportCoreDeps = {
    ...deps,
    create: async (input) => {
      n++;
      if (n === 1) throw new Error("db down");
      return deps.create(input);
    },
  };
  const result = await runImport(request("import", [row("a"), row("b")]), CTX, failing);
  assert.deepEqual(result.rows.map((r) => r.outcome), ["failed", "created"]);
  assert.equal(calls.created.length, 1);
});

test("an all-day event is never imported (it has no hour)", async () => {
  const allDay = { ...event("a"), start: { date: "2026-12-10" }, end: { date: "2026-12-11" } };
  const { deps, calls } = fakeDeps({ a: allDay });
  const result = await runImport(request("import", [row("a", { seen: { updated: allDay.updated, start: "2026-12-10", end: "2026-12-11" } })]), CTX, deps);
  assert.equal(result.rows[0].outcome, "changed");
  assert.equal(calls.created.length, 0);
});

test("a calendar read that fails (network) returns that row as failed, not as changed; the others enter", async () => {
  const { deps, calls } = fakeDeps({ b: event("b") });
  const flaky: ImportCoreDeps = {
    ...deps,
    readEvent: async (id) => {
      if (id === "a") throw new Error("timeout");
      return deps.readEvent(id);
    },
  };
  const result = await runImport(request("import", [row("a"), row("b")]), CTX, flaky);
  assert.deepEqual(result.rows.map((r) => r.outcome), ["failed", "created"]);
  assert.equal(calls.created.length, 1);
});

// The phone may already belong to a person saved in Citas: the screen says so, with the saved name (arch, 30-nov).
const savedAs = (name: string | null) => async (key: string) => (key === "525550001234" ? { name } : null);

test("known phone, same name (spaces and case aside): no warning", async () => {
  const { deps } = fakeDeps({ a: event("a") }, { knownPatient: savedAs("  ana   LÓPEZ ") });
  const result = await runImport(request("preview", [row("a")]), CTX, deps);
  assert.equal(result.rows[0].warnings, undefined);
  assert.equal(result.rows[0].storedName, undefined);
});

test("known phone, another name: a warning with the saved name; the row still enters", async () => {
  const { deps } = fakeDeps({ a: event("a") }, { knownPatient: savedAs("Rosa Pérez") });
  const preview = await runImport(request("preview", [row("a")]), CTX, deps);
  assert.deepEqual(preview.rows[0], { eventId: "a", outcome: "ready", warnings: ["known_other_name"], storedName: "Rosa Pérez" });
  assert.equal(preview.counts.warnings, 1);
  const imported = await runImport(request("import", [row("a")]), CTX, deps);
  assert.equal(imported.rows[0].outcome, "created");
  assert.deepEqual(imported.rows[0].warnings, ["known_other_name"]);
});

test("new phone: no warning; a saved name that is not a full name never warns", async () => {
  const fresh = fakeDeps({ a: event("a") });
  assert.equal((await runImport(request("preview", [row("a")]), CTX, fresh.deps)).rows[0].warnings, undefined);
  const filler = fakeDeps({ a: event("a") }, { knownPatient: savedAs("Paciente") });
  assert.equal((await runImport(request("preview", [row("a")]), CTX, filler.deps)).rows[0].warnings, undefined);
});
