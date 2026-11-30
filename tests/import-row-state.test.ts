// tests/import-row-state.test.ts
// Ticket #201: the state each row of the import table shows, and whether its box can be ticked. Only a complete row
// that is not already there can be ticked (plan section 6.2). The server's answer wins over the screen's check.
// Run with: npx tsx --test tests/import-row-state.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { rowState } from "../src/lib/import-row-state";

const services = new Set(["p1"]);
const base = { importable: true, already: false, isPast: false };
const complete = { name: "Ana López", phone: "5550001234", productId: "p1" };

test("complete and importable: ready, can be ticked", () => {
  assert.deepEqual(rowState(base, complete, undefined, services), { state: "ready", canTick: true, problems: [] });
});

test("missing data: incomplete, with each cell's problem, cannot be ticked", () => {
  const result = rowState(base, { name: "Ana López", phone: "", productId: "" }, undefined, services);
  assert.equal(result.state, "incomplete");
  assert.equal(result.canTick, false);
  assert.deepEqual(result.problems.map((p) => p.code), ["phone_required", "service_required"]);
});

test("already linked, or all-day: cannot be ticked whatever is written", () => {
  assert.deepEqual(rowState({ ...base, already: true }, complete, undefined, services), { state: "already", canTick: false, problems: [] });
  assert.deepEqual(rowState({ ...base, importable: false }, complete, undefined, services), { state: "all_day", canTick: false, problems: [] });
});

test("the server's answer wins: imported, already, changed, failed or its own problems", () => {
  assert.equal(rowState(base, complete, { outcome: "created" }, services).state, "imported");
  assert.equal(rowState(base, complete, { outcome: "already" }, services).state, "already");
  assert.deepEqual(rowState(base, complete, { outcome: "changed" }, services), { state: "changed", canTick: false, problems: [] });
  assert.deepEqual(rowState(base, complete, { outcome: "failed" }, services), { state: "failed", canTick: true, problems: [] });
  const invalid = rowState(base, complete, { outcome: "invalid", problems: [{ field: "phone", code: "phone_business" }] }, services);
  assert.deepEqual(invalid, { state: "incomplete", canTick: false, problems: [{ field: "phone", code: "phone_business" }] });
});

test("an invalid answer clears when the person edits the cell again", () => {
  const edited = { ...complete, phone: "5550009876" };
  const result = rowState(base, edited, { outcome: "invalid", problems: [{ field: "phone", code: "phone_business" }], phone: "5550001234" }, services);
  assert.equal(result.state, "ready");
});

test("summary: the confirmation opens only when something can be imported; otherwise the screen just says why", async () => {
  const { previewNextStep } = await import("../src/lib/import-row-state");
  assert.equal(previewNextStep({ visits: 1, newPatients: 0, warnings: 0, returned: 2 }), "confirm");
  assert.equal(previewNextStep({ visits: 0, newPatients: 0, warnings: 0, returned: 2 }), "nothing");
  assert.equal(previewNextStep({ visits: 0, newPatients: 0, warnings: 0, returned: 0 }), "nothing");
});

test("date line: an event with an hour shows its hour even when it is already in Citas; all-day says why only when it matters", async () => {
  const { whenShape } = await import("../src/lib/import-row-state");
  assert.equal(whenShape({ hidden: null, already: true }), "timed");
  assert.equal(whenShape({ hidden: null, already: false }), "timed");
  assert.equal(whenShape({ hidden: "series", already: false }), "timed");
  assert.equal(whenShape({ hidden: "all_day", already: false }), "all_day_blocked");
  assert.equal(whenShape({ hidden: "all_day", already: true }), "all_day");
});
