// tests/import-phone.test.ts
// Ticket #201: the phone of an import row is shown as a dial code plus a local number (like the other forms of the
// app) and kept as one full number, so what is sent to the server does not change. Pure.
// Run with: npx tsx --test tests/import-phone.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { joinPhone, phoneParts } from "../src/lib/import-phone";

test("parts: a full number splits into its dial code and its local digits", () => {
  assert.deepEqual(phoneParts("+52 5550004321", "52"), { dial: "52", local: "5550004321" });
  assert.deepEqual(phoneParts("+573005550199", "52"), { dial: "57", local: "3005550199" });
});

test("parts: the chosen dial code wins when the number starts with it (no guessing between codes)", () => {
  assert.deepEqual(phoneParts("+15215550000", "1"), { dial: "1", local: "5215550000" });
});

test("parts: no number yet keeps the chosen dial code and an empty local", () => {
  assert.deepEqual(phoneParts("", "57"), { dial: "57", local: "" });
});

test("join: dial code and local digits make the full number; nothing typed is no number", () => {
  assert.equal(joinPhone("52", "555 000 4321"), "+525550004321");
  assert.equal(joinPhone("57", "3005550199"), "+573005550199");
  assert.equal(joinPhone("52", ""), "");
});

test("join then split gives back what was typed", () => {
  assert.deepEqual(phoneParts(joinPhone("502", "12345678"), "52"), { dial: "502", local: "12345678" });
});

test("an untouched pre-filled cell and the same number typed again are the same text", async () => {
  const { prefillPhone } = await import("../src/lib/event-title-parse");
  assert.equal(joinPhone("52", "555 000 4321"), prefillPhone("5550004321", "52"));
});

test("with +52, a pasted number that already carries 52 or 521 keeps only its last 10 digits", () => {
  assert.equal(joinPhone("52", "525550007654"), "+525550007654");
  assert.equal(joinPhone("52", "5215550007654"), "+525550007654");
  assert.equal(joinPhone("52", "52 555 000 7654"), "+525550007654");
});

test("a normal 10-digit local number does not change; other dial codes get no country rule", () => {
  assert.equal(joinPhone("52", "5550007654"), "+525550007654");
  assert.equal(joinPhone("57", "573005550199"), "+57573005550199");
});
