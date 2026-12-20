// tests/visit-actions.test.ts
// Ticket #225: one rule for which buttons a visit offers (list card and calendar panel), and the level each takes in
// the panel. One case per state the panel can show (arch).
// Run with: npx tsx --test tests/visit-actions.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { panelActionsOf, panelTierOf, visitActionsOf, type VisitActionAccess, type VisitActionFacts } from "../src/lib/visit-actions";
import { cancelNoticeOf } from "../src/lib/agenda-drag-notices";

const NOW = new Date("2026-12-20T18:00:00Z");
const FUTURE = "2026-12-23T19:00:00Z";
const PAST = "2026-12-19T19:00:00Z";
const LONG_AGO = "2026-10-01T19:00:00Z";
const ALL: VisitActionAccess = { canNotes: true, canEdit: true, canDelete: true, canRestore: true, canImport: true };
const STAFF: VisitActionAccess = { canNotes: false, canEdit: false, canDelete: false, canRestore: false, canImport: false };

const visit = (over: Partial<VisitActionFacts> = {}): VisitActionFacts => ({
  source: "native",
  status: "PENDING",
  appointmentDate: FUTURE,
  customerPhone: "5215550000001",
  whatsappPermission: "YES",
  ...over,
});

test("scheduled, not asked: Confirmar, Pedir confirmación, Cancelar, Notas, Editar, Eliminar", () => {
  assert.deepEqual(visitActionsOf(visit(), ALL, NOW), ["confirm", "ask", "cancel", "notes", "edit", "delete"]);
});

test("waiting for an answer: no second request", () => {
  const keys = visitActionsOf(visit({ confirmationRequestedAt: "2026-12-20T10:00:00Z" }), ALL, NOW);
  assert.deepEqual(keys, ["confirm", "cancel", "notes", "edit", "delete"]);
});

test("no phone, or the patient asked not to receive messages: no Pedir confirmación", () => {
  assert.ok(!visitActionsOf(visit({ customerPhone: null }), ALL, NOW).includes("ask"));
  assert.ok(!visitActionsOf(visit({ whatsappPermission: "OPTED_OUT" }), ALL, NOW).includes("ask"));
});

test("CONFIRMED by the bot, nobody answered yet: the seven actions", () => {
  assert.deepEqual(visitActionsOf(visit({ status: "CONFIRMED" }), ALL, NOW), [
    "confirm", "ask", "attended", "noShow", "cancel", "notes", "edit", "delete",
  ]);
});

test("confirmed by the patient: Atendida and No vino, no Confirmar", () => {
  const keys = visitActionsOf(visit({ status: "CONFIRMED", customerConfirmedAt: "2026-12-20T11:00:00Z" }), ALL, NOW);
  assert.deepEqual(keys, ["attended", "noShow", "cancel", "notes", "edit", "delete"]);
});

test("a past scheduled visit keeps Confirmar (its way to Atendida) and never asks", () => {
  assert.deepEqual(visitActionsOf(visit({ appointmentDate: PAST }), ALL, NOW), ["confirm", "cancel", "notes", "edit", "delete"]);
});

test("a past CONFIRMED visit: Atendida and No vino, no Confirmar", () => {
  const keys = visitActionsOf(visit({ status: "CONFIRMED", appointmentDate: PAST }), ALL, NOW);
  assert.deepEqual(keys, ["attended", "noShow", "cancel", "notes", "edit", "delete"]);
});

test("attended and no-show reopen any time; a cancelled visit only before its hour; never Editar", () => {
  for (const status of ["COMPLETED", "NO_SHOW"]) {
    assert.deepEqual(visitActionsOf(visit({ status, appointmentDate: PAST }), ALL, NOW), ["reopen", "notes", "delete"], status);
  }
  assert.deepEqual(visitActionsOf(visit({ status: "CANCELLED" }), ALL, NOW), ["reopen", "notes", "delete"]);
  assert.deepEqual(visitActionsOf(visit({ status: "CANCELLED", appointmentDate: PAST }), ALL, NOW), ["notes", "delete"]);
  assert.deepEqual(visitActionsOf(visit({ status: "COMPLETED", appointmentDate: LONG_AGO }), ALL, NOW), ["reopen", "notes", "delete"]);
});

test("deleted: only Recuperar, while it may come back", () => {
  assert.deepEqual(visitActionsOf(visit({ deletedAt: "2026-12-20T12:00:00Z" }), ALL, NOW), ["restore"]);
  assert.deepEqual(visitActionsOf(visit({ deletedAt: "2026-12-20T12:00:00Z" }), STAFF, NOW), []);
  assert.deepEqual(visitActionsOf(visit({ deletedAt: "2026-12-20T12:00:00Z", appointmentDate: LONG_AGO }), ALL, NOW), []);
});

test("a calendar event: Importar where it leads somewhere, and Abrir en tu calendario with its link", () => {
  assert.deepEqual(visitActionsOf(visit({ source: "google", htmlLink: "https://calendar.example/e" }), ALL, NOW), ["import", "openCalendar"]);
  assert.deepEqual(visitActionsOf(visit({ source: "microsoft", htmlLink: null }), STAFF, NOW), []);
});

test("a role without notes, edit or delete sees only the status buttons", () => {
  assert.deepEqual(visitActionsOf(visit(), STAFF, NOW), ["confirm", "ask", "cancel"]);
});

test("panel levels: Cancelar and Eliminar apart, Editar quiet, Notas with the notes", () => {
  assert.equal(panelTierOf("cancel", visit(), NOW), "danger");
  assert.equal(panelTierOf("delete", visit(), NOW), "danger");
  assert.equal(panelTierOf("edit", visit(), NOW), "secondary");
  assert.equal(panelTierOf("openCalendar", visit(), NOW), "secondary");
  assert.equal(panelTierOf("notes", visit(), NOW), "notes");
  for (const key of ["confirm", "ask", "reopen", "restore", "import"] as const) assert.equal(panelTierOf(key, visit(), NOW), "primary", key);
});

test("Atendida and No vino wait as quiet buttons before the hour and lead once it has come", () => {
  const before = visit({ status: "CONFIRMED" });
  const keys = visitActionsOf(before, ALL, NOW);
  assert.deepEqual(panelActionsOf(keys, before, NOW), {
    primary: ["confirm", "ask"],
    secondary: ["attended", "noShow", "edit"],
    danger: ["cancel", "delete"],
    notes: ["notes"],
  });
  const after = visit({ status: "CONFIRMED", appointmentDate: PAST });
  assert.deepEqual(panelActionsOf(visitActionsOf(after, ALL, NOW), after, NOW).primary, ["attended", "noShow"]);
  assert.equal(panelTierOf("attended", visit({ appointmentDate: NOW.toISOString() }), NOW), "primary");
});

test("the cancel question promises WhatsApp only with a phone, the cancellation switch on and no opt-out", () => {
  assert.equal(cancelNoticeOf({ customerPhone: "5215550000001" }, "YES", true), true);
  assert.equal(cancelNoticeOf({ customerPhone: "5215550000001" }, "NO", true), true);
  assert.equal(cancelNoticeOf({ customerPhone: null }, "YES", true), false);
  assert.equal(cancelNoticeOf({ customerPhone: "5215550000001" }, "OPTED_OUT", true), false);
  assert.equal(cancelNoticeOf({ customerPhone: "5215550000001" }, "YES", false), false);
});
