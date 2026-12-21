// tests/age-bot-contract.test.ts
// Ticket #247: the contract of bot/context and bot/book for the age. It must work with the older n8n script
// (sends customerAge as text, reads patient.age) and the new one (sends customerBirthYear).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string): string => readFileSync(path.join(__dirname, "..", rel), "utf8").replace(/\r\n/g, "\n");
const BOOK = read("src/app/api/internal/bot/book/route.ts");
const CONTEXT = read("src/app/api/internal/bot/context/route.ts");

test("bot/book reads customerBirthYear next to customerAge and resolves both in one place", () => {
  assert.match(BOOK, /customerAge, customerBirthYear, modality/);
  assert.match(BOOK, /resolveVisitAge\(known, \{ age: customerAge, birthYear: customerBirthYear \}/);
});

test("bot/book never asks the age again: only the name can be missing, and an unusable value gets its own code", () => {
  assert.match(BOOK, /error: "invalid_age_or_year"/);
  assert.doesNotMatch(BOOK, /missing\.push\("age"\)/);
  assert.doesNotMatch(BOOK, /nombre completo y edad/);
});

test("bot/book stores the age facts and the minors rule reads the safe age", () => {
  assert.match(BOOK, /customerBirthYear: patient\.ageFacts\.customerBirthYear/);
  assert.match(BOOK, /customerAgeStatedOn: patient\.ageFacts\.customerAgeStatedOn/);
  assert.match(BOOK, /minorsRuleNotice: botRuleNotice\(/);
});

test("bot/context: ageOptional, a ready question for a new patient, and the patient's year and age text", () => {
  assert.match(CONTEXT, /ageOptional: true/);
  assert.match(CONTEXT, /agePrompt: known === null \? agePromptText\(bot\.messageLanguage\) : null/);
  assert.match(CONTEXT, /ageText: patientAgeText\(view, language\)/);
  assert.doesNotMatch(CONTEXT, /minorsPolicy:/);
});
