// tests/request-confirmation-text.test.ts
// "Pedir confirmación" (button in Citas) sends the request to confirm, never the reminder text: the business's own
// request, or the default one, always saying which visit it is about. Run: npx tsx --test tests/request-confirmation-text.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { requestConfirmationText, type VisitForAction } from "../src/lib/reminder-actions";
import { es } from "../src/i18n/es";
import { en } from "../src/i18n/en";

function visit(over: Partial<VisitForAction> = {}): VisitForAction {
  return {
    id: "v1",
    tenantId: "t1",
    customerPhone: "5218112345678",
    customerName: "Ana Ruiz",
    appointmentDate: new Date("2026-12-20T16:00:00Z"),
    externalProvider: null,
    externalEventId: null,
    productName: "Consulta",
    tenantName: "Mi negocio",
    messageLanguage: "es",
    timeZone: "America/Monterrey",
    cancellationTemplate: null,
    reminderTemplate: null,
    ...over,
  };
}

const PLACE = "Calle 1 #2, Monterrey. Cómo llegar: https://x.test/ubicacion";
const DEADLINE = new Date("2026-12-20T14:00:00Z");

test("without its own text: the visit's lines and the default request, never the reminder text", () => {
  const text = requestConfirmationText(visit({ reminderTemplate: "Nos vemos pronto." }));
  assert.ok(text.endsWith(es.customerMessages.importConfirmRequest), text);
  assert.match(text, /Consulta/);
  assert.ok(!text.includes("Nos vemos pronto"));
});

test("the business's own request is the one sent, under the visit's lines when it names none", () => {
  const text = requestConfirmationText(visit({ confirmationTemplate: "Por favor responde SI." }));
  assert.match(text, /Consulta[\s\S]*Por favor responde SI\.$/);
});

test("an own request that names the visit is the whole message", () => {
  const own = "Hola [Nombre], responde SI para confirmar [Servicio] el [Fecha] a las [Hora].";
  const text = requestConfirmationText(visit({ confirmationTemplate: own }));
  assert.match(text, /^Hola Ana, responde SI para confirmar Consulta/);
  assert.ok(!text.includes("*Servicio:*"));
});

test("with a deadline it says the visit will be released, with the business's own notice when it has one", () => {
  assert.match(requestConfirmationText(visit(), DEADLINE), /se cancelará/);
  const own = requestConfirmationText(visit({ deadlineNoticeTemplate: "Sin respuesta a las [Hora límite] liberamos tu lugar." }), DEADLINE);
  assert.match(own, /liberamos tu lugar/);
});

test("without a deadline nothing about releasing is said, also with a saved text that has one", () => {
  const text = requestConfirmationText(visit({ confirmationTemplate: "Responde SI antes de las [Hora límite]." }));
  assert.ok(!text.includes("antes de las"));
  assert.ok(text.endsWith(es.customerMessages.importConfirmRequest));
});

test("a saved text that cannot be filled in falls back to the default", () => {
  const text = requestConfirmationText(visit({ confirmationTemplate: "Responde SI [Algo raro]" }));
  assert.ok(!text.includes("[Algo raro]"));
  assert.ok(text.endsWith(es.customerMessages.importConfirmRequest));
});

test("English businesses get the English lines and request", () => {
  const text = requestConfirmationText(visit({ confirmationTemplate: "   ", messageLanguage: "en" }));
  assert.ok(text.endsWith(en.customerMessages.importConfirmRequest), text);
  assert.match(text, /you have an appointment/);
});

test("the place goes once: after the lines, or where the own text puts it", () => {
  const added = requestConfirmationText(visit({ locationText: PLACE, modality: "IN_PERSON" }));
  assert.equal(added.split("https://x.test/ubicacion").length - 1, 1, added);
  const own = "Responde SI. Te esperamos en [Ubicación] el [Fecha].";
  const tagged = requestConfirmationText(visit({ confirmationTemplate: own, locationText: PLACE, modality: "IN_PERSON" }));
  assert.equal(tagged.split("https://x.test/ubicacion").length - 1, 1, tagged);
  const online = requestConfirmationText(visit({ modality: "ONLINE", meetUrl: "https://meet.test/abc" }));
  assert.equal(online.split("https://meet.test/abc").length - 1, 1, online);
});

test("no bracketed word ever reaches the patient, with any text and any vertical's wording", () => {
  const texts = [null, "Hola [Nombre], responde SI: [Servicio] con [Nombre del médico] en [Nombre del negocio]. [Ubicación]"];
  for (const confirmationTemplate of texts) {
    for (const productName of ["Consulta", "Vacuna de Firulais", "Tour Tulum", "Corte de cabello"]) {
      for (const modality of ["IN_PERSON", "ONLINE", null] as const) {
        for (const deadline of [null, DEADLINE]) {
          const out = requestConfirmationText(visit({ confirmationTemplate, productName, modality, locationText: modality === "IN_PERSON" ? PLACE : "", meetUrl: modality === "ONLINE" ? "https://meet.test/abc" : null }), deadline);
          assert.doesNotMatch(out, /\[[^\]]+\]/, out);
          assert.match(out, /(SI|sí)/);
        }
      }
    }
  }
});
