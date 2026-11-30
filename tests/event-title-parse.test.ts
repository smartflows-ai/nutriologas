// tests/event-title-parse.test.ts
// Ticket #201: the import screen pre-fills the patient's phone and name from the event title. A phone is filled only
// when the title carries exactly one; two different numbers leave the cell empty for a person to choose.
// Run with: npx tsx --test tests/event-title-parse.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { parseEventTitle, phoneFromTexts } from "../src/lib/event-title-parse";

test("one national number of 10 digits becomes 52 + 10", () => {
  assert.deepEqual(phoneFromTexts("Consulta Ana 5550001234"), { kind: "one", key: "525550001234" });
});

test("with +52, with 521 and with separators it is the same patient", () => {
  for (const text of ["Ana +52 555 000 1234", "Ana 5215550001234", "Ana (555) 000-1234", "Ana 555.000.1234"]) {
    assert.deepEqual(phoneFromTexts(text), { kind: "one", key: "525550001234" }, text);
  }
});

test("the same number written twice counts once", () => {
  assert.deepEqual(phoneFromTexts("Ana 5550001234 tel 555 000 1234"), { kind: "one", key: "525550001234" });
});

test("two different numbers are never guessed", () => {
  assert.deepEqual(phoneFromTexts("Ana 5550001234 / mamá 5550009876"), { kind: "many" });
  assert.deepEqual(phoneFromTexts("Ana 5550001234 5550009876"), { kind: "many" });
});

test("9 or 11 digits, dates and times are not a phone", () => {
  for (const text of ["Ana 555000123", "Ana 55500012345", "2026-11-27 10:00 Ana"]) {
    assert.deepEqual(phoneFromTexts(text), { kind: "none" }, text);
  }
});

test("empty or missing texts find nothing", () => {
  assert.deepEqual(phoneFromTexts(null, undefined, ""), { kind: "none" });
});

test("title with a name and a number: both pre-filled", () => {
  assert.deepEqual(parseEventTitle("Ana López 5550001234"), { name: "Ana López", phoneKey: "525550001234", phoneAmbiguous: false, phoneDigits: "5550001234" });
});

test("separators, a date and a time around the name are dropped", () => {
  assert.deepEqual(parseEventTitle(" - Ana López | 55 5000 1234 - 10:00 "), {
    name: "Ana López",
    phoneKey: "525550001234",
    phoneAmbiguous: false,
    phoneDigits: "5550001234",
  });
});

test("two numbers: no phone, the cell is flagged, the name keeps no digits", () => {
  assert.deepEqual(parseEventTitle("Ana López 5550001234 / 5550009876"), { name: "Ana López", phoneKey: null, phoneAmbiguous: true, phoneDigits: "" });
});

test("no number: the whole title is the name; only a number: no name", () => {
  assert.deepEqual(parseEventTitle("Ana López"), { name: "Ana López", phoneKey: null, phoneAmbiguous: false, phoneDigits: "" });
  assert.deepEqual(parseEventTitle("5550001234"), { name: "", phoneKey: "525550001234", phoneAmbiguous: false, phoneDigits: "5550001234" });
});

test("a missing or empty title gives nothing", () => {
  for (const title of [null, undefined, "", "   "]) {
    assert.deepEqual(parseEventTitle(title), { name: "", phoneKey: null, phoneAmbiguous: false, phoneDigits: "" });
  }
});

test("free text keeps its words and accents as written (a person corrects it)", () => {
  assert.equal(parseEventTitle("Consulta primera vez María José Núñez 5550001234").name, "Consulta primera vez María José Núñez");
});

test("a hyphen inside a name stays; a dash between parts is a separator", () => {
  assert.equal(parseEventTitle("María-José Pérez - 5550001234").name, "María-José Pérez");
});

// Ticket #201 (owner, 30-nov): the phone field is a dial code plus a local number, like the other forms.
test("phone as written: the digits of the one number in the title, before any country rule", async () => {
  const { parseEventTitle: parse } = await import("../src/lib/event-title-parse");
  assert.equal(parse("Ana López 555 000 4321").phoneDigits, "5550004321");
  assert.equal(parse("Ana López +52 555 000 4321").phoneDigits, "525550004321");
  assert.equal(parse("Ana López 5215550004321").phoneDigits, "5215550004321");
  assert.equal(parse("Ana López").phoneDigits, "");
  assert.equal(parse("Ana 5550004321 / 5550004322").phoneDigits, "");
});

test("prefill: a number with its country code keeps it; 10 digits take the business's dial code", async () => {
  const { prefillPhone } = await import("../src/lib/event-title-parse");
  // Same form as a number typed on screen (joinPhone): "+<dial><digits>", so an untouched cell compares equal.
  assert.equal(prefillPhone("525550004321", "57"), "+525550004321");
  assert.equal(prefillPhone("5215550004321", "57"), "+525550004321");
  assert.equal(prefillPhone("3005550199", "57"), "+573005550199");
  assert.equal(prefillPhone("5550004321", "52"), "+525550004321");
  assert.equal(prefillPhone("", "52"), "");
});
