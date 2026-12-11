// tests/visit-feedback.test.ts
// Agenda part of plan .claude/plans/confirmaciones-ui.plan.md (group A, decisions D6, D7 and D11).
// Every agenda action that sends the patient a WhatsApp asks first; a visit without a phone sends nothing, so it
// does not ask. Each action ends in one notice. The rules are pure; the wiring checks read the source.
// Run with: npx tsx --test tests/visit-feedback.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { es } from "../src/i18n/es";
import { en } from "../src/i18n/en";
import {
  noticeActionOfStatus,
  visitQuestion,
  statusNotice,
  savedNotice,
  visitWhen,
} from "../src/components/admin/appointments/visit-feedback";

const ROOT = path.join(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

// ---------- which status change sends a WhatsApp ----------

test("confirming (also reopening to confirmed) and cancelling send a WhatsApp; the rest do not", () => {
  assert.equal(noticeActionOfStatus("CONFIRMED"), "confirm");
  assert.equal(noticeActionOfStatus("CANCELLED"), "cancel");
  for (const status of ["COMPLETED", "NO_SHOW", "PENDING", ""]) assert.equal(noticeActionOfStatus(status), null);
});

test("the day and time come from the business clock, not the browser's", () => {
  // 16:30 UTC is 10:30 in a UTC-6 zone and 17:30 in a UTC+1 zone, on the same day.
  const at = new Date("2026-12-15T16:30:00Z");
  const mx = visitWhen(at, "es-MX", "America/Mexico_City");
  assert.equal(mx.dayKey, "2026-12-15");
  assert.match(mx.time, /10:30/);
  assert.match(visitWhen(at, "es-ES", "Europe/Madrid").time, /05:30|5:30/);
  // Late at night in the business zone is still that business day.
  assert.equal(visitWhen(new Date("2026-12-16T05:00:00Z"), "es-MX", "America/Mexico_City").dayKey, "2026-12-15");
});

// ---------- does it ask, and with which words ----------

test("no phone, no message, no question", () => {
  for (const action of ["confirm", "cancel", "move"] as const) {
    assert.equal(visitQuestion(es, { action, hasPhone: false, time: "10:30" }), null);
  }
});

test("confirm asks in a neutral tone with the time (D6)", () => {
  const q = visitQuestion(es, { action: "confirm", hasPhone: true, time: "10:30" });
  assert.deepEqual(q, {
    title: "¿Confirmar la cita de las 10:30?",
    description: es.agenda.confirmVisitMessage,
    confirmLabel: es.agenda.confirmVisitAction,
    tone: "neutral",
  });
});

test("cancel asks in a danger tone, and its way out says Back, not Cancel (D11)", () => {
  const q = visitQuestion(es, { action: "cancel", hasPhone: true, time: "10:30" });
  assert.equal(q?.title, "¿Cancelar la cita de las 10:30?");
  assert.equal(q?.description, es.agenda.cancelVisitMessage);
  assert.equal(q?.confirmLabel, es.agenda.cancelVisitAction);
  assert.equal(q?.cancelLabel, es.feedback.back);
  assert.equal(q?.tone, "danger");
});

test("cancel and move name the day when one is given", () => {
  assert.equal(
    visitQuestion(es, { action: "cancel", hasPhone: true, time: "10:30", date: "lunes 15 de diciembre" })?.title,
    "¿Cancelar la cita del lunes 15 de diciembre a las 10:30?"
  );
  assert.equal(visitQuestion(es, { action: "move", hasPhone: true, time: "12:00" })?.title, "¿Mover la cita a las 12:00?");
  assert.equal(
    visitQuestion(es, { action: "move", hasPhone: true, time: "12:00", date: "martes 16 de diciembre" })?.title,
    "¿Mover la cita al martes 16 de diciembre a las 12:00?"
  );
});

test("move asks in a neutral tone with its own words (D7)", () => {
  const q = visitQuestion(en, { action: "move", hasPhone: true, time: "12:00" });
  assert.equal(q?.description, en.agenda.moveVisitMessage);
  assert.equal(q?.confirmLabel, en.agenda.moveVisitAction);
  assert.equal(q?.tone, "neutral");
});

test("the cancel texts exist in both languages and keep their placeholders", () => {
  for (const dict of [es, en]) {
    assert.match(dict.agenda.cancelVisitTitle, /\{time\}/);
    assert.match(dict.agenda.cancelVisitTitleDate, /\{date\}[\s\S]*\{time\}/);
    assert.ok(dict.agenda.cancelVisitMessage.trim());
    assert.ok(dict.agenda.cancelVisitAction.trim());
    // The words are for any business: no "paciente" / "patient".
    for (const text of [dict.agenda.cancelVisitTitle, dict.agenda.cancelVisitTitleDate, dict.agenda.cancelVisitMessage]) {
      assert.doesNotMatch(text, /paciente|patient/i);
    }
  }
});

// ---------- one notice per action ----------

test("a status change ends in one success notice", () => {
  assert.deepEqual(statusNotice(es, "COMPLETED", {}), { kind: "success", message: es.agenda.toastCompleted });
  assert.deepEqual(statusNotice(es, "CANCELLED", {}), { kind: "success", message: es.agenda.toastCancelled });
  assert.deepEqual(statusNotice(es, "NO_SHOW", {}), { kind: "success", message: es.agenda.toastNoShow });
  assert.deepEqual(statusNotice(es, "CONFIRMED", { whatsappSent: true }), { kind: "success", message: es.agenda.toastConfirmedWa });
  assert.deepEqual(statusNotice(es, "CONFIRMED", {}), { kind: "success", message: es.agenda.toastConfirmed });
});

test("a confirmation whose WhatsApp did not go out says why", () => {
  assert.deepEqual(statusNotice(es, "CONFIRMED", { whatsappSent: false, whatsappReason: "Sin permiso" }), {
    kind: "info",
    message: "Cita confirmada. Sin permiso.",
  });
});

test("a calendar that was not updated is one warning, not a success plus a warning", () => {
  assert.deepEqual(statusNotice(es, "CANCELLED", { calendarSynced: false }), {
    kind: "warning",
    message: es.agenda.toastCalendarNotUpdated,
  });
  // Both problems at once: still one notice, one line each.
  assert.deepEqual(statusNotice(es, "CONFIRMED", { calendarSynced: false, whatsappReason: "Sin permiso" }), {
    kind: "warning",
    message: `Cita confirmada. Sin permiso.\n${es.agenda.toastCalendarNotUpdated}`,
  });
});

test("an unknown status gives no notice", () => {
  assert.equal(statusNotice(es, "PENDING", {}), null);
});

test("a saved visit is a success, or one warning when the calendar was not updated", () => {
  assert.deepEqual(savedNotice(es, es.agenda.toastRestored, true), { kind: "success", message: es.agenda.toastRestored });
  assert.deepEqual(savedNotice(es, es.agenda.toastRestored, false), { kind: "warning", message: es.agenda.toastCalendarNotUpdated });
});

// ---------- wiring ----------

const PAGE = read("src/app/admin/citas/page.tsx");
const FORM = read("src/components/admin/appointments/useAppointmentForm.ts");
const PANEL = read("src/components/admin/appointments/AppointmentFormPanel.tsx");
const NOTE = read("src/components/admin/VisitNoteDialog.tsx");
const IMPORT = read("src/components/admin/import/ImportScreen.tsx");

test("the agenda asks before a status change that sends a WhatsApp", () => {
  assert.match(PAGE, /useConfirm\(\)/);
  assert.match(PAGE, /noticeActionOfStatus\(/);
  assert.match(PAGE, /visitQuestion\(/);
  assert.match(PAGE, /onStatus=\{requestStatus\}/);
  assert.match(PAGE, /\{confirmDialog\}/);
});

test("the agenda reports through notify, never a raw server text", () => {
  assert.match(PAGE, /statusNotice\(/);
  assert.doesNotMatch(PAGE, /from ["']sonner["']/);
  assert.doesNotMatch(PAGE, /translateApiError/);
  assert.match(PAGE, /feedbackErrorText\(/);
});

test("an edit asks before moving the time, and only then (D7)", () => {
  const submit = FORM.slice(FORM.indexOf("const submit"));
  const ask = submit.indexOf("visitQuestion(");
  assert.ok(ask > 0, "submit asks with visitQuestion");
  assert.ok(ask < submit.indexOf("fetch("), "the question comes before the request");
  assert.match(submit, /"appointmentDate" in body/);
  assert.doesNotMatch(FORM, /translateApiError/);
  assert.match(PANEL, /\{f\.confirmDialog\}/);
});

test("the clinical note opens in the shared dialog and keeps its error inside", () => {
  assert.match(NOTE, /<Dialog\b/);
  assert.match(NOTE, /role="alert"/);
  assert.doesNotMatch(NOTE, /from ["']sonner["']/);
});

test("the import summary stays open and busy while it imports", () => {
  assert.match(IMPORT, /isBusy=\{table\.phase === "importing"\}/);
  assert.doesNotMatch(IMPORT, /translateApiError/);
});

test("the unused calendar view with unsanitised HTML is gone", () => {
  assert.equal(existsSync(path.join(ROOT, "src/components/crm/CalendarView.tsx")), false);
});
