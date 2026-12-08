// tests/chat-appointment.test.ts
// Run: npx tsx --test tests/chat-appointment.test.ts
// What the "Agendar cita" button of a chat puts in the visit form.
import { test } from "node:test";
import assert from "node:assert/strict";
import { visitPrefillFromChat } from "../src/lib/chat-appointment";

test("the chat's number goes in, without the Mexican mobile 1", () => {
  assert.deepEqual(visitPrefillFromChat({ remoteJid: "5218441234567@s.whatsapp.net" }), { phone: "+528441234567", productId: "" });
});

test("another country's number is kept as it is", () => {
  assert.equal(visitPrefillFromChat({ remoteJid: "12105551234@s.whatsapp.net" }).phone, "+12105551234");
});

test("a hidden number or a group gives no phone", () => {
  assert.equal(visitPrefillFromChat({ remoteJid: "123456789012345@lid" }).phone, "");
  assert.equal(visitPrefillFromChat({ remoteJid: "120363000000@g.us" }).phone, "");
});

test("the item the customer asked about is chosen", () => {
  assert.equal(visitPrefillFromChat({ remoteJid: "5218441234567@s.whatsapp.net", helpProductId: "p1" }).productId, "p1");
});
