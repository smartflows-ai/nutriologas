// The prompt and the tool data are in Spanish, so the reply language is stated last and in that language.
import { test } from "node:test";
import assert from "node:assert/strict";
import { languageRule } from "@/lib/ai/language-rule";

test("an English screen asks for an English reply, in English", () => {
  assert.match(languageRule("en-US"), /in English/);
});

test("a Spanish screen asks for Spanish", () => {
  assert.match(languageRule("es-MX"), /en español/);
});
