// tests/age-texts.test.ts
// Ticket #247: the texts the bot shows about the age, in the business's language. Neutral for every kind of business.
import test from "node:test";
import assert from "node:assert/strict";
import { agePromptText, minorsRuleText, patientAgeText } from "../src/lib/reminder-messages";

test("the question for a new patient says the age or the year of birth is optional, in both languages", () => {
  assert.match(agePromptText("es"), /edad o el año de nacimiento/i);
  assert.match(agePromptText("es"), /opcional/i);
  assert.match(agePromptText("en"), /age or (the )?year of birth/i);
  assert.match(agePromptText("en"), /optional/i);
});

test("a registered patient sees what they said: the age, or the year (never an age made from a year)", () => {
  assert.equal(patientAgeText({ age: 34, birthYear: null }, "es"), "Edad: 34 años");
  assert.equal(patientAgeText({ age: null, birthYear: 1990 }, "es"), "Año de nacimiento: 1990");
  assert.equal(patientAgeText({ age: 34, birthYear: null }, "en"), "Age: 34");
  assert.equal(patientAgeText({ age: null, birthYear: 1990 }, "en"), "Year of birth: 1990");
  assert.equal(patientAgeText({ age: null, birthYear: null }, "es"), null);
});

test("the general rule has its own text per policy outcome", () => {
  assert.match(minorsRuleText("companion", "es"), /menor de edad/i);
  assert.match(minorsRuleText("not_served", "es"), /no atendemos/i);
  assert.match(minorsRuleText("not_served", "en"), /under 18/i);
});

test("no provider and no word of one kind of business", () => {
  for (const language of ["es", "en"]) {
    for (const text of [agePromptText(language), minorsRuleText("companion", language), minorsRuleText("not_served", language)]) {
      assert.doesNotMatch(text, /claude|anthropic|openai|gpt|openrouter|evolution|n8n|baileys/i);
      assert.doesNotMatch(text, /paciente|patient|cliente|client|doctor|clínica|clinic/i);
    }
  }
});
