// tests/item-handoff.test.ts
// Run: npx tsx --test tests/item-handoff.test.ts
// Catalog items a person handles: the mode, the name match on the customer's message and what the bot is given.
import { test } from "node:test";
import assert from "node:assert/strict";
import { askedItemId, handlingOf, hidesDetails, matchStaffItem, needsStaff, redactForBot } from "../src/lib/item-handoff";
import { readFileSync } from "node:fs";
import { staffReplyText } from "../src/lib/item-handoff-text";

const item = (id: string, name: string, botHandling: string = "AUTO") => ({ id, name, botHandling });

test("an unknown or missing value is automatic", () => {
  assert.equal(handlingOf({}), "AUTO");
  assert.equal(handlingOf({ botHandling: null }), "AUTO");
  assert.equal(handlingOf({ botHandling: "SOMETHING" }), "AUTO");
  assert.equal(needsStaff({ botHandling: "AUTO" }), false);
});

test("both staff modes need a person; only STAFF_ONLY hides the details", () => {
  assert.equal(needsStaff({ botHandling: "INFO_THEN_STAFF" }), true);
  assert.equal(needsStaff({ botHandling: "STAFF_ONLY" }), true);
  assert.equal(hidesDetails({ botHandling: "INFO_THEN_STAFF" }), false);
  assert.equal(hidesDetails({ botHandling: "STAFF_ONLY" }), true);
});

test("a flagged item named in the message is found, ignoring case, accents and punctuation", () => {
  const items = [item("1", "Cirugía de rodilla", "STAFF_ONLY"), item("2", "Consulta")];
  assert.equal(matchStaffItem("Hola, ¿cuánto cuesta la CIRUGIA de rodilla?", items)?.id, "1");
});

test("an automatic item, a partial word or no text never match", () => {
  const items = [item("1", "Botox", "STAFF_ONLY"), item("2", "Consulta")];
  assert.equal(matchStaffItem("quiero una consulta", items), null);
  assert.equal(matchStaffItem("tengo botoxina", items), null);
  assert.equal(matchStaffItem("", items), null);
  assert.equal(matchStaffItem(undefined, items), null);
});

test("a longer automatic item that contains the flagged name wins: no guess", () => {
  const items = [item("1", "Limpieza", "STAFF_ONLY"), item("2", "Limpieza dental")];
  assert.equal(matchStaffItem("cuanto cuesta la limpieza dental", items), null);
  assert.equal(matchStaffItem("cuanto cuesta la limpieza", items)?.id, "1");
});

test("two different flagged items in one message are not guessed", () => {
  const items = [item("1", "Botox", "STAFF_ONLY"), item("2", "Lifting", "INFO_THEN_STAFF")];
  assert.equal(matchStaffItem("quiero botox y lifting", items), null);
});

test("the longer of two nested flagged names is chosen", () => {
  const items = [item("1", "Cirugía", "STAFF_ONLY"), item("2", "Cirugía de rodilla", "STAFF_ONLY")];
  assert.equal(matchStaffItem("info de cirugia de rodilla", items)?.id, "2");
});

test("very short names are never matched on text", () => {
  assert.equal(matchStaffItem("el spa abre hoy", [item("1", "Spa", "STAFF_ONLY")]), null);
});

const payload = {
  id: "1",
  name: "Cirugía",
  price: 5000,
  priceText: "$5,000",
  description: "detalle",
  bookInstead: { id: "2" },
  bookable: true,
  kind: "CITA",
  modalityMode: "IN_PERSON",
  modalities: ["IN_PERSON"],
};

test("the bot payload of an automatic item is unchanged", () => {
  assert.deepEqual(redactForBot(payload, { botHandling: "AUTO" }, "Consulta"), { ...payload, handling: "AUTO" });
});

test("a flagged item is never bookable by the bot", () => {
  const out = redactForBot(payload, { botHandling: "INFO_THEN_STAFF" }, "Consulta");
  assert.equal(out.bookable, false);
  assert.equal(out.kind, "ATENCION_PERSONAL");
  assert.equal(out.bookInstead, null);
  assert.equal(out.modalityMode, null);
  assert.deepEqual(out.modalities, []);
  assert.equal(out.price, 5000);
  assert.equal(out.description, "detalle");
});

test("STAFF_ONLY gives the bot no price and no description", () => {
  const out = redactForBot(payload, { botHandling: "STAFF_ONLY" }, "Consulta con nosotros");
  assert.equal(out.price, null);
  assert.equal(out.description, null);
  assert.equal(out.priceText, "Consulta con nosotros");
});

test("the reply names the item and the person, in the business language", () => {
  assert.equal(staffReplyText("es", "Botox", "assistant"), "Sobre *Botox*, un asistente te atenderá por este chat.");
  assert.equal(staffReplyText("en", "Botox", "guide"), "About *Botox*, a guide will help you in this chat.");
});

test("item_inquiry without a product id is not a question about an item", () => {
  assert.equal(askedItemId(undefined), null);
  assert.equal(askedItemId(""), null);
  assert.equal(askedItemId(42), null);
  assert.equal(askedItemId("prod_1"), "prod_1");
});

test("inform-then-pass gives the price and the description before saying a person takes over", () => {
  assert.equal(
    staffReplyText("es", "Brackets", "staff", { priceText: "$900", description: " Metálicos o estéticos.\nIncluye ajustes. " }),
    "*Brackets*: $900\nMetálicos o estéticos.\nIncluye ajustes.\n\nSobre *Brackets*, una persona del equipo te atenderá por este chat.",
  );
  assert.equal(
    staffReplyText("en", "Braces", "staff", { priceText: "$900", description: null }),
    "*Braces*: $900\n\nAbout *Braces*, someone from the team will help you in this chat.",
  );
});

test("bot/context adds the details only to an item that does not hide them", () => {
  const route = readFileSync("src/app/api/internal/bot/context/route.ts", "utf8");
  assert.match(route, /hidesDetails\(asked\)\s*\?\s*undefined/);
});
