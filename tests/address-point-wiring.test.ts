// tests/address-point-wiring.test.ts
// Ticket #206: only Negocio keeps the typed address and the map point apart, and only Negocio warns when a physical
// place has no point; sign-up keeps its behavior in this ticket. The point is never required. Reads the source.
// Run with: npx tsx --test tests/address-point-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(__dirname, "..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");
const NEGOCIO = read("src/app/admin/negocio/page.tsx");
const SIGNUP = read("src/components/marketing/OnboardingModal.tsx");
const SEARCH = read("src/components/shared/AddressSearch.tsx");

test("Negocio turns the separate point on; sign-up does not", () => {
  assert.match(NEGOCIO, /<AddressSearch\s+separatePoint\b/);
  assert.doesNotMatch(SIGNUP, /separatePoint/);
});

test("the separate point is off unless asked for", () => {
  assert.match(SEARCH, /separatePoint = false,/);
});

test("Negocio shows the missing-point notice from the shared rule, as a status that does not block", () => {
  assert.match(NEGOCIO, /needsMapPoint\(\{ hasPhysicalLocation, location \}\) && \(\s*<div role="status"/);
  assert.match(NEGOCIO, /t\.locationUi\.mapPointMissing/);
});

test("saving asks for the address text only, never for a point", () => {
  assert.match(NEGOCIO, /if \(hasPhysicalLocation && \(location\?\.address\.trim\(\)\.length \?\? 0\) < 5\)/);
  assert.doesNotMatch(NEGOCIO, /hasMapPoint|mapPointRequired/);
});
