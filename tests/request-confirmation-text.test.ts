// tests/request-confirmation-text.test.ts
// "Pedir confirmación" (button in Citas) uses the business's own reminder text when it has one, and the language
// default otherwise. The short request to reply goes last in both cases. Run: npx tsx --test tests/request-confirmation-text.test.ts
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

test("without its own reminder text the default one goes first and the request last", () => {
  const text = requestConfirmationText(visit());
  assert.ok(text.endsWith(`\n\n${es.customerMessages.importConfirmRequest}`), text);
  assert.match(text, /Consulta/);
});

test("the business's own reminder text is the one sent, with the request under it", () => {
  const own = "Hola [Nombre], te esperamos para [Servicio] el [Fecha] a las [Hora].";
  const text = requestConfirmationText(visit({ reminderTemplate: own }));
  assert.match(text, /^Hola Ana, te esperamos para Consulta/);
  assert.ok(text.endsWith(`\n\n${es.customerMessages.importConfirmRequest}`), text);
  assert.ok(!text.includes(es.customerMessages.reminderTemplate.slice(0, 20)));
});

test("a saved text that cannot be filled in falls back to the default", () => {
  const text = requestConfirmationText(visit({ reminderTemplate: "Hola [Algo raro] [Servicio]" }));
  assert.ok(!text.includes("[Algo raro]"));
  assert.ok(text.endsWith(es.customerMessages.importConfirmRequest));
});

test("a spaces-only text counts as none, and English businesses get the English request", () => {
  const text = requestConfirmationText(visit({ reminderTemplate: "   ", messageLanguage: "en" }));
  assert.ok(text.endsWith(en.customerMessages.importConfirmRequest), text);
});

const PLACE = "Calle 1 #2, Monterrey. Cómo llegar: https://x.test/ubicacion";

test("own text with the location tag: the place fills the tag and is not added a second time", () => {
  const own = "Tu cita de [Servicio] es el [Fecha]. Te esperamos en [Ubicación].";
  const text = requestConfirmationText(visit({ reminderTemplate: own, locationText: PLACE, modality: "IN_PERSON" }));
  assert.doesNotMatch(text, /\[Ubicación\]|\[Location\]/);
  assert.equal(text.split("https://x.test/ubicacion").length - 1, 1, text);
  assert.ok(text.endsWith(es.customerMessages.importConfirmRequest));
});

test("own text with the location tag, online visit: the video link fills the tag, once", () => {
  const own = "Tu cita de [Servicio] es el [Fecha]. Entra aquí: [Ubicación]";
  const text = requestConfirmationText(visit({ reminderTemplate: own, modality: "ONLINE", meetUrl: "https://meet.test/abc" }));
  assert.doesNotMatch(text, /\[Ubicación\]/);
  assert.equal(text.split("https://meet.test/abc").length - 1, 1, text);
});

test("own text with the location tag and no place: no tag reaches the patient", () => {
  const own = "Tu cita de [Servicio] el [Fecha]. Lugar: [Ubicación].";
  const text = requestConfirmationText(visit({ reminderTemplate: own, locationText: "" }));
  assert.doesNotMatch(text, /\[|\]/);
  assert.ok(text.endsWith(es.customerMessages.importConfirmRequest));
});

test("own text without the location tag still gets the place line after it, once", () => {
  const own = "Hola [Nombre], te esperamos el [Fecha] a las [Hora].";
  const text = requestConfirmationText(visit({ reminderTemplate: own, locationText: PLACE, modality: "IN_PERSON" }));
  assert.equal(text.split("https://x.test/ubicacion").length - 1, 1, text);
});

test("no bracketed word ever reaches the patient, with any text and any vertical's wording", () => {
  const texts = [null, "Hola [Nombre], [Servicio] el [Fecha] a las [Hora] ([Zona horaria]) con [Nombre del médico] en [Nombre del negocio]. [Ubicación]"];
  for (const reminderTemplate of texts) {
    for (const productName of ["Consulta", "Vacuna de Firulais", "Tour Tulum", "Corte de cabello"]) {
      for (const modality of ["IN_PERSON", "ONLINE", null] as const) {
        const out = requestConfirmationText(visit({ reminderTemplate, productName, modality, locationText: modality === "IN_PERSON" ? PLACE : "", meetUrl: modality === "ONLINE" ? "https://meet.test/abc" : null }));
        assert.doesNotMatch(out, /\[[^\]]+\]/, out);
      }
    }
  }
});

test("an own text that renders to nothing (one line that only labels an empty place) falls back to the default", () => {
  const out = requestConfirmationText(visit({ reminderTemplate: "Tu cita de [Servicio] es el [Fecha]. Lugar: [Ubicación]", locationText: "" }));
  assert.match(out, /Consulta/);
  assert.ok(out.trim().length > es.customerMessages.importConfirmRequest.length + 10, out);
  assert.ok(!out.startsWith("\n"), JSON.stringify(out));
});

test("the body is never empty, whatever the text and the place", () => {
  for (const tpl of ["Ubicación: [Ubicación]", "Lugar: [Ubicación]", "Hola [Nombre]\nLugar: [Ubicación]", "[Ubicación]"]) {
    for (const modality of ["IN_PERSON", "ONLINE", null] as const) {
      const out = requestConfirmationText(visit({ reminderTemplate: tpl, modality, locationText: "", meetUrl: null }));
      const body = out.slice(0, out.length - es.customerMessages.importConfirmRequest.length).trim();
      assert.ok(body.length > 0, `${tpl} / ${modality}: ${JSON.stringify(out)}`);
    }
  }
});
