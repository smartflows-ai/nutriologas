// tests/minors-messages.test.ts
// Ticket #177: the reminder and the confirmation carry a line about minors. With a companion: the companion's name.
// Without age, under WITH_COMPANION: a general line. Otherwise nothing changes. Both languages.
// Run with: npx tsx --test tests/minors-messages.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { withMinorsLine } from "../src/lib/reminder-messages";
import { ownerConfirmationText, type VisitForAction } from "../src/lib/reminder-actions";
import { runReminderBatch, type ReminderVisit } from "../src/lib/reminder-run";

const read = (rel: string): string => readFileSync(path.join(__dirname, "..", rel), "utf8");

test("with a companion the line names them, in Spanish and in English", () => {
  const es = withMinorsLine("Recordatorio", { companionName: "Ana Ruiz", customerAge: 9 }, "WITH_COMPANION", "es");
  assert.match(es, /^Recordatorio\n\n/);
  assert.match(es, /Ana Ruiz/);
  assert.match(es, /menor de edad/);
  const en = withMinorsLine("Reminder", { companionName: "Ana Ruiz", customerAge: 9 }, "WITH_COMPANION", "en");
  assert.match(en, /Ana Ruiz/);
  assert.match(en, /minor/i);
});

test("the companion line shows even if the business changed its policy later (it is stored on the visit)", () => {
  assert.match(withMinorsLine("Hola", { companionName: "Ana Ruiz", customerAge: 9 }, "ALLOWED", "es"), /Ana Ruiz/);
});

test("without age, under WITH_COMPANION: the general line, in both languages", () => {
  const es = withMinorsLine("Hola", { companionName: null, customerAge: null }, "WITH_COMPANION", "es");
  assert.match(es, /^Hola\n\n/);
  assert.match(es, /si quien asiste es menor de edad/i);
  const en = withMinorsLine("Hi", { companionName: null, customerAge: null }, "WITH_COMPANION", "en");
  assert.match(en, /minor/i);
  assert.notEqual(en, "Hi");
});

test("without age, under NOT_SERVED: the general line that minors are not served, in both languages (#247)", () => {
  const es = withMinorsLine("Hola", { companionName: null, customerAge: null }, "NOT_SERVED", "es");
  assert.match(es, /^Hola\n\n/);
  assert.match(es, /no atendemos a personas menores de edad/i);
  const en = withMinorsLine("Hi", { companionName: null, customerAge: null }, "NOT_SERVED", "en");
  assert.match(en, /under 18/i);
  assert.notEqual(en, "Hi");
});

test("no line under ALLOWED, nor once the visit has an age", () => {
  assert.equal(withMinorsLine("Hola", { companionName: null, customerAge: null }, "ALLOWED", "es"), "Hola");
  assert.equal(withMinorsLine("Hola", { companionName: null, customerAge: 30 }, "NOT_SERVED", "es"), "Hola");
  assert.equal(withMinorsLine("Hola", { companionName: null, customerAge: 9 }, "WITH_COMPANION", "es"), "Hola");
  assert.equal(withMinorsLine("Hola", { companionName: null, customerAge: 30 }, "WITH_COMPANION", "es"), "Hola");
  assert.equal(withMinorsLine("Hola", {}, undefined, "es"), "Hola", "older callers: nothing changes");
});

test("the lines say nothing of one vertical and carry no placeholder left over", () => {
  for (const lang of ["es", "en"]) {
    const a = withMinorsLine("", { companionName: "Ana Ruiz", customerAge: 9 }, "WITH_COMPANION", lang);
    const b = withMinorsLine("", { companionName: null, customerAge: null }, "WITH_COMPANION", lang);
    for (const text of [a, b]) {
      assert.doesNotMatch(text, /paciente|patient|consultorio|cl[ií]nica|clinic|doctor|mascota|\bpet\b/i);
      assert.doesNotMatch(text, /\{|\}|undefined|null/);
    }
  }
});

const VISIT: VisitForAction = {
  id: "v1",
  tenantId: "t1",
  customerPhone: "+525550000001",
  customerName: "Leo Ruiz",
  appointmentDate: new Date("2026-12-10T16:00:00Z"),
  externalProvider: null,
  externalEventId: null,
  productName: "Servicio",
  tenantName: "Negocio",
  messageLanguage: "es",
  timeZone: "America/Mexico_City",
  cancellationTemplate: null,
};

test("the confirmation the business sends carries the companion line", () => {
  const text = ownerConfirmationText({ ...VISIT, companionName: "Ana Ruiz", customerAge: 9, minorsPolicy: "WITH_COMPANION" });
  assert.match(text, /Ana Ruiz/);
  assert.equal(ownerConfirmationText(VISIT), ownerConfirmationText({ ...VISIT, minorsPolicy: "ALLOWED" }));
  assert.doesNotMatch(ownerConfirmationText(VISIT), /menor de edad/);
});

test("the reminder job adds the line to the text it sends", async () => {
  const sent: string[] = [];
  const now = new Date("2026-12-09T17:00:00Z");
  const visit: ReminderVisit = {
    id: "v1",
    tenantId: "t1",
    customerPhone: "+525550000001",
    customerName: "Leo Ruiz",
    appointmentDate: new Date("2026-12-10T16:00:00Z"),
    createdAt: new Date("2026-12-01T16:00:00Z"),
    reminderSentAt: null,
    confirmationRequestedAt: null,
    confirmationDeadlineAt: null,
    timeSetAt: null,
    reminderAttempts: 0,
    customerConfirmedAt: null,
    autoReleasedAt: null,
    externalProvider: null,
    externalEventId: null,
    productName: "Servicio",
    companionName: null,
    customerAge: null,
    whatsappConsentAt: new Date("2026-12-01T16:00:00Z"),
    tenant: {
      name: "Negocio",
      messageLanguage: "es",
      timeZone: "America/Mexico_City",
      reminderLeadMinutes: 1440,
      confirmationRequired: false,
      confirmationDeadlineMinutes: 120,
      reminderTemplate: null,
      confirmationTemplate: null,
      cancellationTemplate: null,
      minorsPolicy: "WITH_COMPANION",
      quietHoursStartMin: 0,
      quietHoursEndMin: 0,
    },
  };
  await runReminderBatch([visit], now, {
    send: async (_v, text) => {
      sent.push(text);
      return { success: true };
    },
    markSent: async () => {},
    recordFailure: async () => {},
    charge: async () => {},
    release: async () => ({ customerNotified: true }),
  }, { dryRun: false });
  assert.equal(sent.length, 1);
  assert.match(sent[0], /si quien asiste es menor de edad/i);
});

test("the loaders read the companion, the age and the policy", () => {
  assert.match(read("src/lib/reminder-data.ts"), /companionName: true/);
  assert.match(read("src/lib/reminder-data.ts"), /minorsPolicy: true/);
  const actions = read("src/lib/reminder-actions.ts");
  assert.match(actions, /companionName: true/);
  assert.match(actions, /minorsPolicy: true/);
  const confirmations = read("src/app/api/apps/whatsapp/confirmations/[id]/route.ts");
  assert.match(confirmations, /companionName: visit\.companionName/);
  assert.match(confirmations, /minorsPolicy: visit\.tenant\.minorsPolicy/);
  const visitRoute = read("src/app/api/appointments/[id]/route.ts");
  assert.match(visitRoute, /companionName: updated\.companionName/);
  assert.match(visitRoute, /minorsPolicy: tenant\.minorsPolicy/);
});
