// tests/whatsapp-text-render.test.ts
// The preview draws *text* in bold like WhatsApp does, as React nodes (never raw HTML).
// Run: npx tsx --test tests/whatsapp-text-render.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { whatsAppPieces } from "../src/components/admin/whatsapp/messages/whatsapp-text";

test("bold pairs become elements, the rest stays text", () => {
  assert.deepEqual(whatsAppPieces("Tu cita de *Consulta* es hoy. *Gracias*"), [
    { text: "Tu cita de ", bold: false },
    { text: "Consulta", bold: true },
    { text: " es hoy. ", bold: false },
    { text: "Gracias", bold: true },
  ]);
});

test("text without pairs, a lone asterisk and an empty pair are left as written", () => {
  assert.deepEqual(whatsAppPieces("sin marcas"), [{ text: "sin marcas", bold: false }]);
  assert.deepEqual(whatsAppPieces("5 * 3"), [{ text: "5 * 3", bold: false }]);
  assert.deepEqual(whatsAppPieces("a ** b"), [{ text: "a ** b", bold: false }]);
  assert.deepEqual(whatsAppPieces(""), []);
});

test("a bold pair never crosses a line break", () => {
  assert.deepEqual(whatsAppPieces("*uno\ndos*"), [{ text: "*uno\ndos*", bold: false }]);
});

test("the bubbles and the editor preview use it, and no raw HTML", () => {
  for (const f of ["MessageBubble", "MessageEditor"]) {
    const src = readFileSync(`src/components/admin/whatsapp/messages/${f}.tsx`, "utf8");
    assert.match(src, /<WhatsAppText text=/, f);
    assert.doesNotMatch(src, /dangerouslySetInnerHTML/, f);
  }
});
