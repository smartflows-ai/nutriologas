// tests/customer-messages-own-text.test.ts
// Every message the app sends to a patient uses the business's own text when it wrote one that can be sent, and the
// language default otherwise, in every vertical's wording. Plus the wiring: schema, SQL, routes and screen agree.
// Run: npx tsx --test tests/customer-messages-own-text.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { es } from "../src/i18n/es";
import { en } from "../src/i18n/en";
import { ownerConfirmationText, requestConfirmationText, type VisitForAction } from "../src/lib/reminder-actions";
import { cancelNoticeText } from "../src/lib/cancel-notice";

const read = (rel: string): string => readFileSync(rel, "utf8");

function visit(over: Partial<VisitForAction> = {}): VisitForAction {
  return {
    id: "v1", tenantId: "t1", customerPhone: "5218112345678", customerName: "Ana Ruiz",
    appointmentDate: new Date("2026-12-20T16:00:00Z"), externalProvider: null, externalEventId: null,
    productName: "Consulta", tenantName: "Mi negocio", ownerName: "Dra. Pérez", messageLanguage: "es",
    timeZone: "America/Monterrey", cancellationTemplate: null, locationText: "Calle 1 #2. Cómo llegar: https://x.test/u",
    modality: "IN_PERSON", ...over,
  };
}
const VALUES = { servicio: "Consulta", fecha: "domingo", hora: "10:00 a.m.", negocio: "Mi negocio", zona: "hora de Monterrey", mascota: "Luna" };

test("cita confirmada: the default without an own text, the own text when it can be sent", () => {
  assert.match(ownerConfirmationText(visit()), /queda confirmada\. ¡Te esperamos!/);
  assert.equal(ownerConfirmationText(visit({ confirmedTemplate: "  " })), ownerConfirmationText(visit()));
  const own = ownerConfirmationText(visit({ confirmedTemplate: "Listo, [Nombre]: te vemos el [Fecha] a las [Hora]." }));
  assert.match(own, /^Listo, Ana: te vemos el domingo, 20 de diciembre a las 10:00 a\.m\./);
  assert.ok(!own.includes("¡Te esperamos!"));
});

test("cita confirmada: a text that cannot be sent (a deadline tag, an unknown tag) falls back to the default", () => {
  for (const bad of ["Antes de las [Hora límite]", "Hola [Algo raro]", "Gracias [Enlace para agendar]"]) {
    assert.equal(ownerConfirmationText(visit({ confirmedTemplate: bad })), ownerConfirmationText(visit()), bad);
  }
});

test("cita confirmada: the place goes where the business put it, once, and an empty body falls back", () => {
  const out = ownerConfirmationText(visit({ confirmedTemplate: "Te esperamos en [Ubicación]." }));
  assert.equal(out.split("https://x.test/u").length - 1, 1, out);
  const empty = ownerConfirmationText(visit({ confirmedTemplate: "Lugar: [Ubicación]", locationText: "" }));
  assert.equal(empty, ownerConfirmationText(visit({ locationText: "" })));
});

test("cita cancelada por el negocio o el paciente: own text, default, and never the release text", () => {
  const stored = "LIBERADA por falta de confirmación";
  const base = cancelNoticeText("panel", stored, VALUES, "es") ?? "";
  assert.match(base, /fue cancelada\./);
  assert.ok(!base.includes("LIBERADA"));
  const own = cancelNoticeText("panel", stored, VALUES, "es", undefined, "Cancelamos tu cita de [Servicio] [Mascota].") ?? "";
  assert.equal(own, "Cancelamos tu cita de Consulta Luna.");
  assert.equal(cancelNoticeText("patient", stored, VALUES, "es", undefined, "Cancelamos tu cita de [Servicio] [Mascota]."), own);
  // Invalid own text: the default neutral text goes out.
  assert.equal(cancelNoticeText("panel", stored, VALUES, "es", undefined, "Cancelada, ve a [Ubicación]"), base);
  // The release keeps reading the release text only.
  assert.equal(cancelNoticeText("auto_release", stored, VALUES, "es", undefined, "otro"), stored);
  assert.equal(cancelNoticeText("bot", null, VALUES, "es", undefined, "otro"), null);
});

test("pedir confirmación uses the own request, and the default one when the saved text carries the deadline", () => {
  const own = requestConfirmationText(visit({ confirmationTemplate: "¿Nos confirmas? Responde SI." }));
  assert.ok(own.endsWith("¿Nos confirmas? Responde SI."), own);
  const legacy = requestConfirmationText(visit({ confirmationTemplate: "Responde SI antes de las [Hora límite]." }));
  assert.ok(legacy.endsWith(es.customerMessages.importConfirmRequest), legacy);
  assert.doesNotMatch(legacy, /\[|\]/);
  const english = requestConfirmationText(visit({ messageLanguage: "en" }));
  assert.ok(english.endsWith(en.customerMessages.importConfirmRequest));
});

test("the pet tag fills in the confirmed notice and closes the gap without a pet", () => {
  assert.match(ownerConfirmationText(visit({ confirmedTemplate: "Cita de [Mascota] el [Fecha].", petName: "Luna" })), /^Cita de Luna el/);
  assert.match(ownerConfirmationText(visit({ confirmedTemplate: "Cita de [Mascota] el [Fecha].", petName: null })), /^Cita de el/);
});

test("the same rules for every vertical wording: no bracket reaches the patient", () => {
  for (const productName of ["Consulta", "Vacuna de Firulais", "Tour Tulum", "Corte de cabello", "Taller de pintura"]) {
    for (const confirmedTemplate of [null, "Gracias [Nombre], [Servicio] de [Mascota] el [Fecha] a las [Hora] ([Zona horaria]) con [Nombre del médico] en [Nombre del negocio]. [Ubicación]"]) {
      for (const modality of ["IN_PERSON", "ONLINE", null] as const) {
        const out = ownerConfirmationText(visit({ productName, confirmedTemplate, modality, petName: productName.includes("Firulais") ? "Firulais" : null, meetUrl: "https://meet.test/abc" }));
        assert.doesNotMatch(out, /\[[^\]]+\]/, out);
        assert.ok(out.trim().length > 20, out);
      }
    }
  }
});

test("schema, SQL and routes agree on the new columns", () => {
  const columns = ["deadlineNoticeTemplate", "confirmedTemplate", "movedTemplate", "cancelledTemplate", "completionTemplate", "completionMessageEnabled"];
  const schema = read("prisma/schema.prisma");
  const up = read("prisma/sql/42-customer-texts/up.sql");
  const down = read("prisma/sql/42-customer-texts/down.sql");
  const route = read("src/app/api/tenants/reminders/route.ts");
  for (const column of columns) {
    assert.ok(schema.includes(column), `schema ${column}`);
    assert.ok(up.includes(`"${column}"`), `up ${column}`);
    assert.ok(down.includes(`"${column}"`), `down ${column}`);
    assert.ok(route.includes(`${column}:`), `route ${column}`);
  }
  assert.match(up, /"completionMessageEnabled" BOOLEAN NOT NULL DEFAULT false/);
  assert.doesNotMatch(up, /DROP|DELETE|UPDATE|TRUNCATE/i);
  assert.equal((up.match(/ADD COLUMN/g) ?? []).length, 10);
  assert.equal((down.match(/DROP COLUMN/g) ?? []).length, 10);
});

test("every path that builds a notice reads the business's own text", () => {
  const actions = read("src/lib/reminder-actions.ts");
  assert.match(actions, /ownNotice\(visit, visit\.confirmedTemplate, "confirmed"/);
  assert.match(actions, /ownNotice\(visit, visit\.movedTemplate, "moved"/);
  assert.match(actions, /visit\.cancelledTemplate\) as string/);
  assert.match(actions, /confirmationTemplate: visit\.confirmationTemplate/);
  for (const rel of ["src/app/api/appointments/[id]/route.ts", "src/app/api/apps/whatsapp/confirmations/[id]/route.ts"]) {
    assert.match(read(rel), /confirmedTemplate/, rel);
  }
  assert.match(read("src/app/api/internal/bot/confirm/route.ts"), /confirmedTemplate/);
  assert.match(read("src/lib/reminder-data.ts"), /deadlineNoticeTemplate: true/);
  assert.match(read("src/app/api/appointments/[id]/route.ts"), /notifyThanksFromPanel\(params\.id, tenantId, String\(appointment\.status\), now\)/);
});

test("the thanks message goes out once per visit, as a notice of the visit", () => {
  const actions = read("src/lib/reminder-actions.ts");
  const thanks = actions.slice(actions.indexOf("export async function notifyThanksFromPanel"), actions.indexOf("export async function notifyMovedFromPanel"));
  assert.match(thanks, /idempotencyKey: `thanks:\$\{visitId\}`/);
  assert.match(thanks, /purpose: "TRANSACTIONAL"/);
  assert.doesNotMatch(thanks, /urgent/);
  assert.match(thanks, /tenantPublicUrl\(row\.tenant, "\/agendar"\)/);
  // A visit with no stored patient key still finds the patient's future visit through the phone.
  assert.match(thanks, /row\.patientKey \?\? patientKeyOf\(row\.customerPhone\)/);
});

test("the screen: a fourth tab, the old reminder card is gone from AI settings, its timing lives in the messages tab", () => {
  const page = read("src/app/admin/whatsapp/page.tsx");
  assert.match(page, /activeTab === "messages"/);
  assert.match(page, /<MessagesTab \/>/);
  assert.doesNotMatch(page, /ReminderMessagesCard/);
  // The timing block lives inside the messages tab, not in the settings tab.
  assert.doesNotMatch(page, /ReminderSettingsCard/);
  assert.match(read("src/components/admin/whatsapp/messages/MessagesTab.tsx"), /<ReminderTimingBlock/);
  assert.equal(es.crm.whatsapp.tabMessages, "Mensajes personalizados");
  assert.equal(en.crm.whatsapp.tabMessages, "Custom messages");
  const editor = read("src/components/admin/whatsapp/messages/MessageEditor.tsx");
  assert.match(editor, /fontFamily: "var\(--font-family-base\), system-ui, sans-serif"/);
  assert.match(editor, /aria-label=\{cm\.close\}/);
  assert.doesNotMatch(editor, /dangerouslySetInnerHTML/);
  // A default text reads gray; the business's own text keeps the normal color.
  assert.match(read("src/components/admin/whatsapp/messages/MessageBubble.tsx"), /segment\.state === "default" \? "text-gray-500 dark:text-gray-400"/);
  // A draft that cannot be sent says so in the preview: the default is what goes out.
  assert.match(editor, /const fallsBack = trimmed !== "" && issues\.length > 0;/);
  assert.match(editor, /fallsBack \? cm\.previewTitleFallback : cm\.previewTitle/);
  assert.ok(es.crm.customMessages.previewFallbackNotice.length > 20 && en.crm.customMessages.previewFallbackNotice.length > 20);
});

test("bot/confirm fills the customer's first name in the confirmed text (the editor offers the name tag)", () => {
  const route = read("src/app/api/internal/bot/confirm/route.ts");
  assert.match(route, /customerName: true/);
  assert.match(route, /nombre: one\.customerName/);
});
