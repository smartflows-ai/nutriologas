// tests/location-line-text.test.ts
// An in-person visit gets the business address (with a directions link) in the WhatsApp reminder; an online visit
// gets the video call link instead, never both.
// Run with: npx tsx --test tests/location-line-text.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { withLocation } from "../src/lib/reminder-messages";
import { ownerConfirmationText } from "../src/lib/reminder-actions";
import { runReminderBatch, type ReminderDeps, type ReminderVisit } from "../src/lib/reminder-run";

const PLACE = "Av. Reforma 100, CDMX (https://www.google.com/maps/dir/?api=1&destination=19.4,-99.1)";

test("an in person visit gets the location under the message, in the business language", () => {
  assert.equal(withLocation("Recordatorio", { modality: "IN_PERSON" }, PLACE, "es"), `Recordatorio\n\nUbicación: ${PLACE}`);
  assert.equal(withLocation("Reminder", { modality: "IN_PERSON" }, PLACE, "en"), `Reminder\n\nLocation: ${PLACE}`);
});

test("visits from before the modality existed are in person", () => {
  assert.equal(withLocation("Hola", { modality: null }, PLACE, "es"), `Hola\n\nUbicación: ${PLACE}`);
  assert.equal(withLocation("Hola", {}, PLACE, "es"), `Hola\n\nUbicación: ${PLACE}`);
});

test("online visits and businesses without a physical location keep the message as it is", () => {
  assert.equal(withLocation("Hola", { modality: "ONLINE" }, PLACE, "es"), "Hola");
  assert.equal(withLocation("Hola", { modality: "IN_PERSON" }, "", "es"), "Hola");
  assert.equal(withLocation("Hola", { modality: "IN_PERSON" }, null, "es"), "Hola");
  assert.equal(withLocation("Hola", { modality: "IN_PERSON" }, undefined, "es"), "Hola");
});

const NOW = new Date("2026-11-02T18:00:00.000Z");
const HOUR = 60 * 60 * 1000;

function visit(overrides: Partial<ReminderVisit>, locationText: string | null): ReminderVisit {
  return {
    id: "a1",
    tenantId: "t1",
    customerPhone: "525500000001",
    customerName: null,
    appointmentDate: new Date(NOW.getTime() + 23 * HOUR),
    createdAt: new Date(NOW.getTime() - 48 * HOUR),
    reminderSentAt: null,
    confirmationRequestedAt: null,
    confirmationDeadlineAt: null,
    timeSetAt: null,
    reminderAttempts: 0,
    customerConfirmedAt: null,
    autoReleasedAt: null,
    externalProvider: null,
    externalEventId: null,
    productName: "Consulta",
    tenant: {
      name: "Clinica",
      messageLanguage: "es",
      reminderLeadMinutes: 24 * 60,
      confirmationRequired: true,
      timeZone: "America/Mexico_City",
      confirmationDeadlineMinutes: 120,
      reminderTemplate: null,
      confirmationTemplate: null,
      cancellationTemplate: null,
      locationText,
    },
    ...overrides,
  };
}

async function sentTexts(v: ReminderVisit): Promise<string[]> {
  const texts: string[] = [];
  const deps: ReminderDeps = {
    send: async (_v, text) => {
      texts.push(text);
      return { success: true };
    },
    markSent: async () => {},
    recordFailure: async () => {},
    charge: async () => {},
    release: async () => ({ customerNotified: true }),
  };
  await runReminderBatch([v], NOW, deps, { dryRun: false });
  return texts;
}

test("the reminder job sends the address of an in person visit", async () => {
  const [text] = await sentTexts(visit({ modality: "IN_PERSON" }, PLACE));
  assert.ok(text.includes(`Ubicación: ${PLACE}`));
  assert.ok(text.indexOf("Ubicación") < text.indexOf("Responde *SI*"), "the address comes before the request to reply");
  assert.ok(text.trimEnd().endsWith("libre."), "the request to reply closes the message");
  assert.ok(!text.includes("Videollamada"));
});

test("the reminder job sends the video call link, not the address, of an online visit", async () => {
  const [text] = await sentTexts(visit({ modality: "ONLINE", meetUrl: "https://meet.google.com/abc-defg-hij" }, PLACE));
  assert.ok(text.includes("Videollamada: https://meet.google.com/abc-defg-hij"));
  assert.ok(!text.includes("Ubicación"));
});

test("the reminder job sends no location line when the business has no physical location", async () => {
  const [text] = await sentTexts(visit({ modality: "IN_PERSON" }, ""));
  assert.ok(!text.includes("Ubicación"));
});

// Ticket #74: the owner's confirmation (Confirmaciones tab, Confirmar in Citas, a move from the panel) carries the
// place like the reminder does.
const OWNER_VISIT = {
  id: "v1",
  tenantId: "t1",
  customerPhone: "525500000001",
  customerName: "Ana Garza",
  appointmentDate: new Date("2026-11-23T20:30:00Z"),
  externalProvider: null,
  externalEventId: null,
  productName: "Consulta",
  tenantName: "Newy",
  messageLanguage: "es",
  timeZone: "America/Monterrey",
  cancellationTemplate: null,
};

test("the owner's confirmation of an in person visit names the place (#74)", () => {
  const text = ownerConfirmationText({ ...OWNER_VISIT, modality: "IN_PERSON", locationText: PLACE });
  assert.ok(text.endsWith(`\n\nUbicación: ${PLACE}`), text);
  assert.ok(text.includes("02:30 p.m. (hora de Monterrey)"), text);
});

test("the owner's confirmation of an online visit keeps only the video link, and no place means no line (#74)", () => {
  const online = ownerConfirmationText({ ...OWNER_VISIT, modality: "ONLINE", meetUrl: "https://newy.newaigent.com/online/abcd1234", locationText: PLACE });
  assert.ok(online.includes("Videollamada: https://newy.newaigent.com/online/abcd1234"), online);
  assert.ok(!online.includes("Ubicación:"), online);
  const nowhere = ownerConfirmationText({ ...OWNER_VISIT, modality: "IN_PERSON", locationText: "" });
  assert.ok(!nowhere.includes("Ubicación:"), nowhere);
});
