// tests/minors-settings.test.ts
// Ticket #177: the owner chooses the minors policy in /admin/negocio. Three options, "Sí" by default, shown only to a
// business that books visits. Read from the source (no database).
// Run with: npx tsx --test tests/minors-settings.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string): string => readFileSync(path.join(__dirname, "..", rel), "utf8");
const ROUTE = read("src/app/api/tenants/business/route.ts");
const PAGE = read("src/app/admin/negocio/page.tsx");

test("the business route accepts only the three values, reads and returns the policy", () => {
  assert.match(ROUTE, /minorsPolicy: z\.enum\(MINORS_POLICIES\)\.optional\(\)/);
  assert.match(ROUTE, /\.\.\.\(parsed\.data\.minorsPolicy \? \{ minorsPolicy: parsed\.data\.minorsPolicy \} : \{\}\)/);
  assert.equal((ROUTE.match(/minorsPolicy: true/g) ?? []).length, 2, "GET and PATCH select it");
  assert.match(ROUTE, /isBookingEnabled: true/);
});

test("the page shows the setting only to a business that books visits, with the three options from i18n", () => {
  assert.match(PAGE, /isBookingEnabled && \(/);
  assert.match(PAGE, /id="minors-policy"/);
  for (const key of ["minorsPolicyAllowed", "minorsPolicyWithCompanion", "minorsPolicyNotServed"]) {
    assert.match(PAGE, new RegExp(`t\\.locationUi\\.${key}`));
  }
  assert.match(PAGE, /minorsPolicy,/, "sent on save");
});

test("the setting texts exist in both languages and are neutral", () => {
  for (const file of ["es", "en", "types"]) {
    const text = read(`src/i18n/${file}.ts`);
    for (const key of ["minorsPolicyLabel", "minorsPolicyHint", "minorsPolicyAllowed", "minorsPolicyWithCompanion", "minorsPolicyNotServed"]) {
      assert.match(text, new RegExp(`\\b${key}:`), `${file}: ${key}`);
      if (file !== "types") {
        const line = text.split("\n").find((l) => new RegExp(`\\b${key}:`).test(l)) ?? "";
        assert.doesNotMatch(line, /paciente|patient|consultorio|cl[ií]nica|clinic|doctor|mascota|\bpet\b/i, `${file}: ${key}`);
      }
    }
  }
});
