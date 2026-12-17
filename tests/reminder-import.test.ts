// tests/reminder-import.test.ts
// Ticket #219: an imported visit enters waiting for confirmation, is never released by the job, and asks the patient
// to confirm with a soft request (no deadline). One imported after its reminder moment gets no message and keeps
// reminderSentAt empty. A visit that is not imported is released exactly as before.
// Run: npx tsx --test tests/reminder-import.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { runReminderBatch, type ReminderDeps, type ReminderTenant, type ReminderVisit } from "../src/lib/reminder-run";
import { es } from "../src/i18n/es";
import { en } from "../src/i18n/en";

const HOUR = 60 * 60 * 1000;
// 12:00 in Mexico City: outside the default quiet hours.
const NOW = new Date("2026-12-10T18:00:00.000Z");

function tenant(overrides: Partial<ReminderTenant> = {}): ReminderTenant {
  return {
    name: "Clinica",
    messageLanguage: "es",
    timeZone: "America/Mexico_City",
    reminderLeadMinutes: 24 * 60,
    confirmationRequired: true,
    confirmationDeadlineMinutes: 120,
    reminderTemplate: null,
    confirmationTemplate: null,
    cancellationTemplate: null,
    ...overrides,
  };
}

/** Visit 23 h from now: its reminder (24 h before) was due 1 h ago. Imported two days ago, before that moment. */
function visit(overrides: Partial<ReminderVisit> = {}): ReminderVisit {
  return {
    id: "v1",
    tenantId: "t1",
    customerPhone: "525550001234",
    customerName: "Ana Lopez",
    appointmentDate: new Date(NOW.getTime() + 23 * HOUR),
    createdAt: new Date(NOW.getTime() - 48 * HOUR),
    reminderSentAt: null,
    reminderAttempts: 0,
    customerConfirmedAt: null,
    confirmationRequestedAt: null,
    confirmationDeadlineAt: null,
    timeSetAt: null,
    autoReleasedAt: null,
    externalProvider: "GOOGLE",
    externalEventId: "evt-1",
    bookingChannel: "IMPORT",
    productName: "Consulta",
    tenant: tenant(),
    ...overrides,
  };
}

function fakeDeps() {
  const calls = { texts: [] as string[], marked: [] as string[], released: [] as string[] };
  const deps: ReminderDeps = {
    send: async (_v, text) => {
      calls.texts.push(text);
      return { success: true };
    },
    markSent: async (v) => void calls.marked.push(v.id),
    recordFailure: async () => undefined,
    charge: async () => undefined,
    release: async (v) => {
      calls.released.push(v.id);
      return { customerNotified: true };
    },
  };
  return { deps, calls };
}

const run = (visits: ReminderVisit[], now = NOW) => {
  const { deps, calls } = fakeDeps();
  return runReminderBatch(visits, now, deps, { dryRun: false }).then((result) => ({ result, calls }));
};

test("rule 2, row 1: imported before its reminder, confirmation on → reminder plus the soft request, no deadline", async () => {
  const { result, calls } = await run([visit()]);
  assert.equal(result.sent, 1);
  assert.deepEqual(calls.marked, ["v1"]);
  const text = calls.texts[0];
  assert.ok(text.endsWith(es.customerMessages.importConfirmRequest), text);
  assert.doesNotMatch(text, /se cancelar/i);
  assert.doesNotMatch(text, /Si no la confirmas/);
  assert.doesNotMatch(text, /\bSI\b/);
});

test("rule 2, row 1: the business's own confirmation text is never used for an imported visit", async () => {
  const own = "Hola [Nombre], confirma tu cita de [Servicio] el [Fecha] a las [Hora]. Responde SI antes de las [Hora límite].";
  const { calls } = await run([visit({ tenant: tenant({ confirmationTemplate: own }) })]);
  assert.doesNotMatch(calls.texts[0], /antes de las/);
  assert.ok(calls.texts[0].endsWith(es.customerMessages.importConfirmRequest));
});

test("rule 2, row 1: under the business's own reminder text, only the soft request is added", async () => {
  const own = "Hola [Nombre], te recordamos tu cita de [Servicio] el [Fecha] a las [Hora].";
  const { calls } = await run([visit({ tenant: tenant({ reminderTemplate: own }) })]);
  const text = calls.texts[0];
  assert.match(text, /^Hola Ana, te recordamos tu cita de Consulta/);
  assert.ok(text.endsWith(`\n\n${es.customerMessages.importConfirmRequest}`), text);
  assert.ok(!text.includes(es.customerMessages.plainFooter));
});

test("rule 2, row 1: English business gets the English soft request", async () => {
  const { calls } = await run([visit({ tenant: tenant({ messageLanguage: "en" }) })]);
  assert.ok(calls.texts[0].endsWith(en.customerMessages.importConfirmRequest), calls.texts[0]);
  assert.doesNotMatch(calls.texts[0], /\bYES\b|\bSI\b/);
});

test("rule 2, row 2: imported after its reminder moment, confirmation on → no message and not marked sent", async () => {
  const late = visit({ createdAt: new Date(NOW.getTime() - 30 * 60 * 1000) });
  const { result, calls } = await run([late]);
  assert.equal(result.sent, 0);
  assert.deepEqual(calls.texts, []);
  assert.deepEqual(calls.marked, []);
  assert.deepEqual(calls.released, []);
});

test("rule 2, row 3: imported before its reminder, confirmation off → the plain reminder of today", async () => {
  const { result, calls } = await run([visit({ tenant: tenant({ confirmationRequired: false }) })]);
  assert.equal(result.sent, 1);
  assert.ok(calls.texts[0].endsWith(es.customerMessages.plainFooter), calls.texts[0]);
  assert.ok(!calls.texts[0].includes(es.customerMessages.importConfirmRequest));
});

test("rule 2, row 4: imported after its reminder moment, confirmation off → no message and not marked sent", async () => {
  const late = visit({ createdAt: new Date(NOW.getTime() - 30 * 60 * 1000), tenant: tenant({ confirmationRequired: false }) });
  const { result, calls } = await run([late]);
  assert.equal(result.sent, 0);
  assert.deepEqual(calls.marked, []);
});

test("a confirmed imported visit gets the plain reminder, without any request", async () => {
  const { calls } = await run([visit({ customerConfirmedAt: new Date(NOW.getTime() - HOUR) })]);
  assert.ok(calls.texts[0].endsWith(es.customerMessages.plainFooter));
});

test("rule 3: an imported visit asked to confirm is never released when its deadline passes", async () => {
  const overdue = visit({
    appointmentDate: new Date(NOW.getTime() + 1 * HOUR),
    reminderSentAt: new Date(NOW.getTime() - 20 * HOUR),
  });
  const { result, calls } = await run([overdue]);
  assert.equal(result.released, 0);
  assert.deepEqual(calls.released, []);
  assert.deepEqual(calls.texts, []);
});

test("rule 3: a visit that is not imported is released exactly as before", async () => {
  for (const bookingChannel of ["WHATSAPP", "WEB", null, undefined]) {
    const overdue = visit({
      bookingChannel,
      externalProvider: null,
      externalEventId: null,
      appointmentDate: new Date(NOW.getTime() + 1 * HOUR),
      reminderSentAt: new Date(NOW.getTime() - 20 * HOUR),
      confirmationRequestedAt: new Date(NOW.getTime() - 20 * HOUR),
      confirmationDeadlineAt: new Date(NOW.getTime() - HOUR),
    });
    const { result, calls } = await run([overdue]);
    assert.equal(result.released, 1, String(bookingChannel));
    assert.deepEqual(calls.released, ["v1"]);
  }
});

test("a visit that is not imported and was booked late still gets its reminder at booking, as before", async () => {
  const bookedLate = visit({ bookingChannel: "WHATSAPP", createdAt: new Date(NOW.getTime() - 30 * 60 * 1000) });
  const { result } = await run([bookedLate]);
  assert.equal(result.sent, 1);
});

test("quiet hours: the soft request has no deadline, so a night reminder waits for the morning", async () => {
  // 22:00 business time; visit at 10:00 next day; a reminder 12 h before; release 2 h before (08:00).
  const night = new Date("2026-11-21T04:00:00Z");
  const t = tenant({ reminderLeadMinutes: 720, quietHoursStartMin: 21 * 60, quietHoursEndMin: 8 * 60 });
  const base = { appointmentDate: new Date("2026-11-21T16:00:00Z"), createdAt: new Date("2026-11-10T16:00:00Z"), tenant: t };
  const imported = await run([visit(base)], night);
  assert.equal(imported.result.deferred, 1);
  assert.equal(imported.result.sent, 0);
  // A visit of the bot with the same times goes out at night, so its deadline is not missed (as before).
  const bot = await run([visit({ ...base, bookingChannel: "WHATSAPP" })], night);
  assert.equal(bot.result.sent, 1);
});

test("the soft request is written in both languages without the reply word in capitals", () => {
  assert.equal(es.customerMessages.importConfirmRequest, "¿Confirmas tu cita? Responde *sí* para confirmarla.");
  assert.match(en.customerMessages.importConfirmRequest, /\*yes\*/);
  for (const text of [es.customerMessages.importConfirmRequest, en.customerMessages.importConfirmRequest]) {
    assert.doesNotMatch(text, /\bSI\b|\bSÍ\b|\bYES\b/);
  }
});

test("an imported visit moved from the panel gets its reminder with the soft request and is never released", async () => {
  // A move clears reminderSentAt and customerConfirmedAt (rescheduleResetState); createdAt keeps the import date.
  const movedLater = visit({ createdAt: new Date(NOW.getTime() - 10 * 24 * HOUR) });
  const later = await run([movedLater]);
  assert.equal(later.result.sent, 1);
  assert.ok(later.calls.texts[0].endsWith(es.customerMessages.importConfirmRequest));
  // Moved to an hour whose reminder moment already passed: not "late" (it was imported long ago), so the reminder
  // goes out on the next run, like a moved visit of the bot.
  const movedSooner = visit({ appointmentDate: new Date(NOW.getTime() + 5 * HOUR), createdAt: new Date(NOW.getTime() - 10 * 24 * HOUR) });
  const sooner = await run([movedSooner]);
  assert.equal(sooner.result.sent, 1);
  assert.ok(sooner.calls.texts[0].endsWith(es.customerMessages.importConfirmRequest));
  const overdue = visit({
    appointmentDate: new Date(NOW.getTime() + 1 * HOUR),
    createdAt: new Date(NOW.getTime() - 10 * 24 * HOUR),
    reminderSentAt: new Date(NOW.getTime() - 4 * HOUR),
  });
  assert.equal((await run([overdue])).result.released, 0);
});

test("known limit: 'late' is measured with today's lead time, not the one at import", async () => {
  // Imported 2 h ago for a visit 23 h ahead: with a 24 h lead the reminder moment (1 h ago) came after the import.
  const imported = visit({ createdAt: new Date(NOW.getTime() - 2 * HOUR) });
  assert.equal((await run([imported])).result.sent, 1);
  // The business then raises the lead to 48 h: the same visit now counts as imported late and gets no message
  // (it shows in Confirmations as "no message sent").
  const raised = visit({ createdAt: new Date(NOW.getTime() - 2 * HOUR), tenant: tenant({ reminderLeadMinutes: 48 * 60 }) });
  const after = await run([raised]);
  assert.equal(after.result.sent, 0);
  assert.deepEqual(after.calls.marked, []);
});
