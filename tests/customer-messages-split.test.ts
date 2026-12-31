// tests/customer-messages-split.test.ts
// The confirmation request and the notice of the release are two texts the business can write on its own. Joined, the
// defaults are exactly the old default text, so a business that wrote nothing sends what it always sent. A saved text
// that already carries the deadline is a whole message and is never cut or repeated. Run:
//   npx tsx --test tests/customer-messages-split.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { es } from "../src/i18n/es";
import { en } from "../src/i18n/en";
import { confirmationSource, softConfirmRequest, renderTemplate, clinicTime } from "../src/lib/reminder-messages";
import { templateIssues, validateConfirmationTemplate, validateDeadlineNotice, validateKindTags } from "../src/lib/reminder-template-rules";
import { runReminderBatch, type ReminderDeps, type ReminderTenant, type ReminderVisit } from "../src/lib/reminder-run";

const HOUR = 60 * 60 * 1000;
const NOW = new Date("2026-12-10T18:00:00.000Z");

test("request plus notice are exactly the old default confirmation text, in both languages", () => {
  for (const c of [es.customerMessages, en.customerMessages]) {
    assert.equal(`${c.confirmationRequestTemplate} ${c.deadlineNoticeTemplate}`, c.confirmationTemplate);
  }
  assert.equal(confirmationSource(null, null, "es").source, es.customerMessages.confirmationTemplate);
  assert.equal(confirmationSource("  ", "", "en").source, en.customerMessages.confirmationTemplate);
});

test("an own request keeps the default notice, and an own notice keeps the default request", () => {
  const own = confirmationSource("Responde SI para confirmar tu cita.", null, "es").source;
  assert.equal(own, `Responde SI para confirmar tu cita. ${es.customerMessages.deadlineNoticeTemplate}`);
  const notice = confirmationSource(null, "Si no confirmas antes de las [Hora límite] liberamos tu lugar.", "es").source;
  assert.equal(notice, `${es.customerMessages.confirmationRequestTemplate} Si no confirmas antes de las [Hora límite] liberamos tu lugar.`);
});

test("a saved confirmation text that has the deadline is a whole message: no second notice is added", () => {
  const legacy = "Hola [Nombre], responde SI antes de las [Hora límite] o liberamos tu cita de [Servicio].";
  const out = confirmationSource(legacy, "Otro aviso con [Hora límite]", "es");
  assert.equal(out.source, legacy);
  assert.equal(out.namesVisit, true);
});

test("a notice that cannot be used (no deadline tag, unknown tag) falls back to the default notice", () => {
  const warned: string[] = [];
  const out = confirmationSource(null, "Se cancelará pronto", "es", (kind) => warned.push(kind));
  assert.equal(out.source, es.customerMessages.confirmationTemplate);
  assert.deepEqual(warned, ["deadlineNotice"]);
  assert.equal(confirmationSource(null, "Antes de [Algo raro] [Hora límite]", "es").source, es.customerMessages.confirmationTemplate);
});

test("the soft request: own text without a deadline, otherwise the default short request", () => {
  assert.equal(softConfirmRequest(null, "es"), es.customerMessages.importConfirmRequest);
  assert.equal(softConfirmRequest("Responde SI para confirmar.", "es"), "Responde SI para confirmar.");
  assert.equal(softConfirmRequest("Responde SI antes de las [Hora límite].", "es"), es.customerMessages.importConfirmRequest);
  assert.equal(softConfirmRequest("Te esperamos", "en"), en.customerMessages.importConfirmRequest);
});

test("rules: request needs SI only; notice needs the deadline; the other kinds refuse it", () => {
  assert.equal(validateConfirmationTemplate("Responde SI para confirmar."), null);
  assert.equal(validateDeadlineNotice("Se cancelará a las [Hora límite]"), null);
  assert.equal(validateDeadlineNotice("Se cancelará pronto"), "deadline_notice_missing_deadline");
  for (const kind of ["reminder", "cancellation", "confirmed", "moved", "cancelled", "completion"] as const) {
    assert.deepEqual(templateIssues("Hasta las [Hora límite]", kind).map((i) => i.code), ["template_deadline_not_allowed"], kind);
  }
});

test("rules: the booking link is only for the thanks text, the pet tag is valid everywhere but the greeting", () => {
  for (const kind of ["reminder", "confirmation", "deadlineNotice", "confirmed", "moved", "cancelled", "cancellation"] as const) {
    assert.equal(validateKindTags("Entra a [Enlace para agendar]", kind), "template_booking_link_completion_only", kind);
  }
  assert.equal(validateKindTags("Entra a [Enlace para agendar]", "completion"), null);
  assert.equal(validateKindTags("Cita de [Mascota]", "moved"), null);
  assert.equal(validateKindTags("Cita de [Mascota]", "greeting"), "template_tag_not_in_greeting");
  assert.deepEqual(templateIssues("Chao [Ubicación]", "cancelled").map((i) => i.code), ["template_location_not_allowed"]);
  assert.deepEqual(templateIssues("Gracias, ven a [Ubicación]", "completion").map((i) => i.code), ["template_location_not_allowed"]);
  assert.deepEqual(templateIssues("Te esperamos en [Ubicación]", "confirmed"), []);
});

test("the pet tag fills with the pet and closes the gap when the visit has none", () => {
  assert.equal(renderTemplate("Cita de [Mascota] el [Fecha].", { servicio: "x", fecha: "lunes", hora: "9", negocio: "N", mascota: "Firulais" }), "Cita de Firulais el lunes.");
  assert.equal(renderTemplate("Cita de [Mascota] el [Fecha].", { servicio: "x", fecha: "lunes", hora: "9", negocio: "N", mascota: null }), "Cita de el lunes.");
  assert.equal(renderTemplate("Cita [Mascota].", { servicio: "x", fecha: "lunes", hora: "9", negocio: "N" }), "Cita.");
});

function tenant(over: Partial<ReminderTenant> = {}): ReminderTenant {
  return { name: "Clinica", messageLanguage: "es", timeZone: "America/Mexico_City", reminderLeadMinutes: 24 * 60, confirmationRequired: true, confirmationDeadlineMinutes: 120, reminderTemplate: null, confirmationTemplate: null, cancellationTemplate: null, ...over };
}
function visit(over: Partial<ReminderVisit> = {}): ReminderVisit {
  return {
    id: "v1", tenantId: "t1", customerPhone: "525550001234", customerName: "Ana Lopez",
    appointmentDate: new Date(NOW.getTime() + 23 * HOUR), createdAt: new Date(NOW.getTime() - 48 * HOUR),
    reminderSentAt: null, reminderAttempts: 0, customerConfirmedAt: null, confirmationRequestedAt: null, confirmationDeadlineAt: null,
    timeSetAt: null, autoReleasedAt: null, externalProvider: null, externalEventId: null, bookingChannel: "WHATSAPP",
    productName: "Consulta", tenant: tenant(), ...over,
  };
}
async function sentText(v: ReminderVisit): Promise<string> {
  const texts: string[] = [];
  const deps: ReminderDeps = {
    send: async (_v, text) => { texts.push(text); return { success: true }; },
    markSent: async () => undefined, recordFailure: async () => undefined, charge: async () => undefined,
    release: async () => ({ customerNotified: true }),
  };
  await runReminderBatch([v], NOW, deps, { dryRun: false });
  assert.equal(texts.length, 1);
  return texts[0];
}

test("the reminder of a business that wrote nothing is the old text: reminder, then the default confirmation with its deadline", async () => {
  const v = visit();
  const text = await sentText(v);
  const release = new Date(v.appointmentDate.getTime() - 120 * 60 * 1000);
  const deadline = clinicTime(release, "es", "America/Mexico_City");
  const expectedTail = renderTemplate(es.customerMessages.confirmationTemplate, { servicio: "", fecha: "", hora: "", negocio: "", hora_limite: deadline });
  assert.ok(text.endsWith(expectedTail), text);
  assert.ok(expectedTail.includes(deadline));
});

test("an own request is followed by the default notice, with the deadline filled in", async () => {
  const v = visit({ tenant: tenant({ confirmationTemplate: "Responde SI para confirmar tu cita." }) });
  const text = await sentText(v);
  assert.match(text, /Responde SI para confirmar tu cita\. Si no la confirmas antes de las \d{1,2}:\d{2} [ap]\.m\.,/);
  assert.doesNotMatch(text, /\[|\]/);
  assert.ok(!text.includes(es.customerMessages.importConfirmRequest));
});

test("an own notice replaces only the sentence of the release", async () => {
  const v = visit({ tenant: tenant({ deadlineNoticeTemplate: "A las [Hora límite] liberamos el lugar si no contestas." }) });
  const text = await sentText(v);
  assert.match(text, /¿Confirmas tu cita\? Responde \*SI\* para confirmarla\. A las \d{1,2}:\d{2} [ap]\.m\. liberamos el lugar/);
});

test("a saved text that has the deadline is still sent whole, without a second notice", async () => {
  const legacy = "Responde SI antes de las [Hora límite] o se cancela.";
  const v = visit({ tenant: tenant({ confirmationTemplate: legacy, deadlineNoticeTemplate: "OTRO AVISO [Hora límite]" }) });
  const text = await sentText(v);
  assert.ok(!text.includes("OTRO AVISO"));
  assert.equal(text.split("o se cancela").length - 1, 1);
});

test("the pet name reaches the reminder through [Mascota], and a visit without a pet closes the gap", async () => {
  const own = "Recordatorio: [Servicio] de [Mascota] el [Fecha].";
  const withPet = await sentText(visit({ petName: "Firulais", tenant: tenant({ reminderTemplate: own, confirmationRequired: false }) }));
  assert.match(withPet, /Consulta de Firulais el/);
  const withoutPet = await sentText(visit({ petName: null, tenant: tenant({ reminderTemplate: own, confirmationRequired: false }) }));
  assert.match(withoutPet, /Consulta de el/);
  assert.doesNotMatch(withoutPet, /\[|\]/);
});
