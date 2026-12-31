// tests/messages-model.test.ts
// The model of the "Mensajes personalizados" screen: order, tags per text, states and the sample preview.
// Run: npx tsx --test tests/messages-model.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { es } from "../src/i18n/es";
import {
  ALL_PIECES, MESSAGES, SECTION_ORDER, bubbleOf, customizedCount, defaultTextOf, effectiveText, fillSample, isDimmed,
  messageOfField, pieceOf, pieceState, tokensFor, visibleMessages, type Texts,
} from "../src/components/admin/whatsapp/messages/messages-model";
import { templateIssues } from "../src/lib/reminder-template-rules";

const NONE: Texts = {
  reminderTemplate: null, confirmationTemplate: null, deadlineNoticeTemplate: null, confirmedTemplate: null, movedTemplate: null,
  cancelledTemplate: null, cancellationTemplate: null, completionTemplate: null, greetingTemplate: null,
};
const FLAGS = { bookingEnabled: true, remindersEnabled: true };

test("the messages come in the order the patient receives them, and every section has one", () => {
  const order = MESSAGES.map((m) => SECTION_ORDER.indexOf(m.section));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  for (const section of SECTION_ORDER) assert.ok(MESSAGES.some((m) => m.section === section), section);
});

test("every text of the screen maps to one column and to a default that exists in both languages", () => {
  assert.equal(new Set(ALL_PIECES.map((p) => p.field)).size, ALL_PIECES.length);
  assert.equal(ALL_PIECES.length, 9);
  for (const piece of ALL_PIECES) {
    assert.ok(defaultTextOf(piece, "es").length > 10, piece.field);
    assert.ok(defaultTextOf(piece, "en").length > 10, piece.field);
  }
});

test("each default text can be sent as it is: it passes the rules of its own kind", () => {
  for (const piece of ALL_PIECES) {
    for (const language of ["es", "en"] as const) {
      assert.deepEqual(templateIssues(defaultTextOf(piece, language), piece.kind), [], `${piece.field} ${language}`);
    }
  }
});

test("the tags offered are exactly the ones the rules accept for that text", () => {
  const sample = (kind: Parameters<typeof tokensFor>[0], usesPets: boolean) => tokensFor(kind, usesPets);
  for (const piece of ALL_PIECES) {
    for (const key of sample(piece.kind, true)) {
      const label = es.crm.business[({
        servicio: "tokenService", fecha: "tokenDate", hora: "tokenTime", hora_limite: "tokenDeadline", negocio: "tokenBusiness",
        nombre: "tokenName", ubicacion: "tokenLocation", responsable: "tokenOwner", zona: "tokenTimeZone", privacidad: "tokenPrivacyLink",
        mascota: "tokenPet", agendar: "tokenBookingLink",
      } as const)[key]];
      const issues = templateIssues(`${piece.kind === "confirmation" ? "Responde SI. " : ""}${piece.kind === "deadlineNotice" ? "[Hora límite] " : ""}[${label}]`, piece.kind);
      assert.deepEqual(issues.map((i) => i.code), [], `${piece.field} offers ${key}`);
    }
  }
});

test("the booking link only in the thanks, the deadline only in the notice, the place never in a cancelled or finished visit", () => {
  assert.ok(tokensFor("completion", false).includes("agendar"));
  for (const kind of ["reminder", "confirmation", "confirmed", "moved", "cancelled", "cancellation", "deadlineNotice", "greeting"] as const) {
    assert.ok(!tokensFor(kind, true).includes("agendar"), kind);
  }
  assert.ok(tokensFor("deadlineNotice", false).includes("hora_limite"));
  for (const kind of ["reminder", "confirmation", "confirmed", "moved", "cancelled", "cancellation", "completion", "greeting"] as const) {
    assert.ok(!tokensFor(kind, true).includes("hora_limite"), kind);
  }
  for (const kind of ["cancelled", "cancellation", "completion", "deadlineNotice", "greeting"] as const) {
    assert.ok(!tokensFor(kind, true).includes("ubicacion"), kind);
  }
  assert.deepEqual(tokensFor("greeting", true), ["negocio", "responsable", "privacidad"]);
});

test("the pet tag is offered only to a business with pets", () => {
  assert.ok(tokensFor("reminder", true).includes("mascota"));
  assert.ok(!tokensFor("reminder", false).includes("mascota"));
  assert.ok(!tokensFor("greeting", true).includes("mascota"));
});

test("states: empty and spaces are the default, a valid text is its own, one that cannot be sent is flagged", () => {
  const piece = pieceOf("confirmedTemplate");
  assert.equal(pieceState(NONE, piece), "default");
  assert.equal(pieceState({ ...NONE, confirmedTemplate: "   " }, piece), "default");
  assert.equal(pieceState({ ...NONE, confirmedTemplate: "Listo, [Nombre]." }, piece), "custom");
  assert.equal(pieceState({ ...NONE, confirmedTemplate: "Hasta las [Hora límite]" }, piece), "invalid");
  assert.equal(effectiveText({ ...NONE, confirmedTemplate: "Hasta las [Hora límite]" }, piece, "es"), es.customerMessages.ownerConfirmedText);
  assert.equal(effectiveText({ ...NONE, confirmedTemplate: "Listo, [Nombre]." }, piece, "es"), "Listo, [Nombre].");
});

test("the sample fills every tag, leaves no bracket and says nothing real", () => {
  for (const piece of ALL_PIECES) {
    for (const language of ["es", "en"] as const) {
      const out = fillSample(defaultTextOf(piece, language), language, true);
      assert.doesNotMatch(out, /\[|\]/, `${piece.field} ${language}: ${out}`);
    }
  }
  assert.equal(fillSample("Hola [Nombre]", "es", false), "Hola Laura");
  assert.equal(fillSample("Cita de [Mascota].", "es", false), "Cita de.");
  assert.equal(fillSample("Cita de [Mascota].", "es", true), "Cita de Luna.");
  assert.equal(fillSample("Cita [Algo raro]", "es", true), "Cita [Algo raro]");
});

test("the request and the reminder are two messages; a saved request with the deadline is a whole message", () => {
  const request = MESSAGES.find((m) => m.id === "request")!;
  const plain = bubbleOf(request, NONE, "es", false);
  assert.deepEqual(plain.segments.map((s) => s.field), ["confirmationTemplate", "deadlineNoticeTemplate"]);
  assert.equal(plain.legacyWhole, false);
  assert.match(plain.segments[0].intro ?? "", /tienes una cita en/);
  assert.match(plain.segments[1].text, /8:30 a\.m\./);
  const reminder = bubbleOf(MESSAGES.find((m) => m.id === "reminder")!, NONE, "es", false);
  assert.deepEqual(reminder.segments.map((s) => s.field), ["reminderTemplate"]);
  assert.match(reminder.segments[0].text, /Recordatorio de tu cita/);
  assert.ok(reminder.segments[0].text.endsWith(es.customerMessages.plainFooter));
  const legacy = bubbleOf(request, { ...NONE, confirmationTemplate: "Responde SI antes de las [Hora límite] o se cancela." }, "es", false);
  assert.equal(legacy.legacyWhole, true);
  assert.deepEqual(legacy.segments.map((s) => s.field), ["confirmationTemplate"]);
});

test("without release the request states no deadline; a request that names the visit gets no intro", () => {
  const request = MESSAGES.find((m) => m.id === "request")!;
  const noRelease = bubbleOf(request, NONE, "es", false, { releases: false });
  assert.deepEqual(noRelease.segments.filter((s) => !s.off).map((s) => s.text), [es.customerMessages.importConfirmRequest]);
  const own = bubbleOf(request, { ...NONE, confirmationTemplate: "Cita el [Fecha]. Responde SI." }, "es", false);
  assert.equal(own.segments[0].intro, undefined);
});

test("a business that does not take bookings sees only the greeting; reminders off dim the reminder messages", () => {
  assert.deepEqual(visibleMessages({ bookingEnabled: false, remindersEnabled: true }).map((m) => m.id), ["greeting"]);
  assert.equal(visibleMessages(FLAGS).length, MESSAGES.length);
  const off = { bookingEnabled: true, remindersEnabled: false };
  assert.deepEqual(MESSAGES.filter((m) => isDimmed(m, off)).map((m) => m.id), ["request", "reminder", "released"]);
  assert.equal(MESSAGES.filter((m) => isDimmed(m, FLAGS)).length, 0);
});

test("the count of own texts ignores the default, the empty and the ones that cannot be sent", () => {
  assert.deepEqual(customizedCount(NONE, FLAGS), { custom: 0, total: 9 });
  const some = { ...NONE, movedTemplate: "Cambió tu cita", completionTemplate: "Gracias", cancelledTemplate: "Hasta las [Hora límite]" };
  assert.deepEqual(customizedCount(some, FLAGS), { custom: 2, total: 9 });
  assert.deepEqual(customizedCount(some, { bookingEnabled: false, remindersEnabled: true }), { custom: 0, total: 1 });
});

test("a field finds its message", () => {
  assert.equal(messageOfField("deadlineNoticeTemplate").id, "request");
  assert.equal(messageOfField("cancellationTemplate").id, "released");
});

test("turning the confirmation off dims the request and moves no message", () => {
  const off = { ...FLAGS, asks: false, releases: false };
  assert.deepEqual(visibleMessages(off).map((m) => [m.section, m.id]), visibleMessages(FLAGS).map((m) => [m.section, m.id]));
  assert.equal(isDimmed(MESSAGES.find((m) => m.id === "request")!, off), true);
});

test("the request keeps its two parts with the release or the confirmation off; the notice is marked as not sent", () => {
  const request = MESSAGES.find((m) => m.id === "request")!;
  for (const view of [{ releases: false }, { asks: false }]) {
    for (const language of ["es", "en"] as const) {
      const on = bubbleOf(request, NONE, language, false);
      const off = bubbleOf(request, NONE, language, false, view);
      assert.deepEqual(off.segments.map((s) => [s.field, s.off === true]), [["confirmationTemplate", false], ["deadlineNoticeTemplate", true]]);
    }
  }
});
