// tests/customer-text-validation.test.ts
// The save rules of the nine customer texts, with no server: what the settings route refuses and what it lets through.
// Run: npx tsx --test tests/customer-text-validation.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { firstCustomerTextProblem, type CustomerTexts } from "../src/lib/customer-text-validation";

const problem = (texts: CustomerTexts) => firstCustomerTextProblem(texts);

test("nothing to check is fine, and a valid set of nine texts passes", () => {
  assert.equal(problem({}), null);
  assert.equal(
    problem({
      reminderTemplate: "Hola [Nombre], te recordamos tu cita de [Servicio] el [Fecha] a las [Hora].",
      confirmationTemplate: "¿Nos confirmas? Responde SI.",
      deadlineNoticeTemplate: "Confirma antes de las [Hora límite] o liberaremos el horario.",
      cancellationTemplate: "Liberamos tu cita de [Servicio] por falta de confirmación.",
      confirmedTemplate: "Listo [Nombre], tu cita de [Servicio] queda confirmada. [Ubicación]",
      movedTemplate: "Movimos tu cita de [Servicio] al [Fecha] a las [Hora].",
      cancelledTemplate: "Cancelamos tu cita de [Servicio] del [Fecha].",
      completionTemplate: "Gracias por venir a [Nombre del negocio]. Agenda de nuevo en [Enlace para agendar].",
      greetingTemplate: "Hola, soy el asistente de [Nombre del negocio].",
    }),
    null,
  );
});

test("an unknown tag is refused in every text", () => {
  for (const field of ["reminderTemplate", "confirmedTemplate", "movedTemplate", "cancelledTemplate", "completionTemplate", "deadlineNoticeTemplate"] as const) {
    assert.equal(problem({ [field]: "Hola [Algo raro] [Hora límite]" }), "template_unknown_tag", field);
  }
});

test("the deadline time is allowed only in the confirmation and the release notice", () => {
  for (const field of ["reminderTemplate", "cancellationTemplate", "confirmedTemplate", "movedTemplate", "cancelledTemplate", "completionTemplate"] as const) {
    assert.equal(problem({ [field]: "Antes de las [Hora límite]" }), "template_deadline_not_allowed", field);
  }
  assert.equal(problem({ deadlineNoticeTemplate: "Antes de las [Hora límite]." }), null);
});

test("a place is refused where the visit is over or cancelled, and allowed where the patient will go", () => {
  for (const field of ["cancellationTemplate", "cancelledTemplate", "completionTemplate"] as const) {
    assert.equal(problem({ [field]: "Ve a [Ubicación]" }), "template_location_not_allowed", field);
  }
  for (const field of ["reminderTemplate", "confirmedTemplate", "movedTemplate"] as const) {
    assert.equal(problem({ [field]: "Te esperamos en [Ubicación]" }), null, field);
  }
});

test("the booking link belongs to the thank-you only", () => {
  assert.equal(problem({ completionTemplate: "Agenda en [Enlace para agendar]" }), null);
  for (const field of ["reminderTemplate", "confirmedTemplate", "movedTemplate", "cancelledTemplate", "cancellationTemplate"] as const) {
    assert.equal(problem({ [field]: "Agenda en [Enlace para agendar]" }), "template_booking_link_completion_only", field);
  }
});

test("the deadline sentence must name the deadline, and the request must ask for SI", () => {
  assert.equal(problem({ deadlineNoticeTemplate: "Confirma pronto." }), "deadline_notice_missing_deadline");
  assert.equal(problem({ confirmationTemplate: "Sin la palabra clave" }), "confirmation_missing_si");
  assert.equal(problem({ confirmationTemplate: "¿Confirmas tu cita de [Servicio]? Responde SI." }), null);
});

test("a text over the limit, and two periods after a tag, are refused", () => {
  assert.equal(problem({ reminderTemplate: "x".repeat(700) }), "template_too_long");
  assert.equal(problem({ movedTemplate: "Tu cita es a las [Hora].." }), "template_double_period");
});

test("the pet tag is valid everywhere a visit is named", () => {
  for (const field of ["reminderTemplate", "confirmedTemplate", "movedTemplate", "cancelledTemplate", "completionTemplate"] as const) {
    assert.equal(problem({ [field]: "Cita de [Mascota]" }), null, field);
  }
});

test("empty and null texts are skipped", () => {
  assert.equal(problem({ reminderTemplate: "", confirmedTemplate: null, completionTemplate: undefined }), null);
});

test("the settings route runs this module and keeps no copy of the rules", () => {
  const route = readFileSync("src/app/api/tenants/reminders/route.ts", "utf8");
  assert.match(route, /firstCustomerTextProblem\(data\)/);
  assert.doesNotMatch(route, /validateNoDeadlineTag|validateKindTags|validateTemplateLength/);
});
