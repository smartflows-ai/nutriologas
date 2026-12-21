// tests/age-display-text.test.ts
// Ticket #247: the age line of a visit card, as the person gave it.
import test from "node:test";
import assert from "node:assert/strict";
import { ageLineOf } from "../src/lib/age-display-text";

const ES = {
  ageYears: "{age} años",
  ageBornIn: "Nació en {year} · {low} o {high} años",
  ageBornInSame: "Nació en {year} · {low} años",
  ageStated: "{age} años, dicho el {date}",
};

test("a year of birth shows the year and the two ages it can mean", () => {
  assert.equal(ageLineOf({ kind: "birthYear", year: 2008, low: 17, high: 18 }, ES, "es-MX"), "Nació en 2008 · 17 o 18 años");
});

test("a birth year whose two ages are the same (the year just started) shows one age", () => {
  assert.equal(ageLineOf({ kind: "birthYear", year: 2026, low: 0, high: 0 }, ES, "es-MX"), "Nació en 2026 · 0 años");
});

test("a dated age says when it was said; an undated age is the age as it is", () => {
  const dated = ageLineOf({ kind: "stated", age: 17, statedOn: "2026-06-01" }, ES, "es-MX") ?? "";
  assert.match(dated, /^17 años, dicho el /);
  assert.match(dated, /2026/);
  assert.equal(ageLineOf({ kind: "plain", age: 17 }, ES, "es-MX"), "17 años");
});

test("nothing recorded gives no line", () => {
  assert.equal(ageLineOf(null, ES, "es-MX"), null);
});
