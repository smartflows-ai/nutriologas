// tests/import-reload.test.ts
// Ticket #201: reading the calendar again keeps only what the person changed. A field the table pre-filled and the
// person did not touch takes what the event says now (the title may have been fixed in the calendar); a field the
// person wrote by hand stays; a chosen service always stays. Only the "changed" answer and the ticks are cleared.
// A row that is gone is dropped; a new row starts from its title.
// Run with: npx tsx --test tests/import-reload.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { answersAfterReload, editsAfterReload } from "../src/lib/import-row-state";

type Edit = { name: string; phone: string; productId: string };
type Row = { eventId: string; prefill: { name: string; phone: string } };

const row = (eventId: string, name: string, phone = ""): Row => ({ eventId, prefill: { name, phone } });
const fresh = (r: Row): Edit => ({ name: r.prefill.name, phone: r.prefill.phone, productId: "" });

test("an untouched row whose title changed takes the new name and phone", () => {
  const before = [row("a", "Ana", "")];
  const after = [row("a", "Ana López", "+52 5550001234")];
  const edits = { a: { name: "Ana", phone: "", productId: "" } };
  assert.deepEqual(editsAfterReload(edits, before, after, fresh), { a: { name: "Ana López", phone: "+52 5550001234", productId: "" } });
});

test("a phone written by hand stays; the untouched name takes the new title", () => {
  const before = [row("a", "Ana", "")];
  const after = [row("a", "Ana López", "")];
  const edits = { a: { name: "Ana", phone: "5550009876", productId: "" } };
  assert.deepEqual(editsAfterReload(edits, before, after, fresh), { a: { name: "Ana López", phone: "5550009876", productId: "" } });
});

test("a name written by hand stays even if the title changed", () => {
  const before = [row("a", "Consulta", "")];
  const after = [row("a", "Consulta nueva", "")];
  const edits = { a: { name: "Ana López", phone: "", productId: "" } };
  assert.equal(editsAfterReload(edits, before, after, fresh).a.name, "Ana López");
});

test("a chosen service always stays", () => {
  const before = [row("a", "Ana López", "+52 5550001234")];
  const after = [row("a", "Ana López Pérez", "+52 5550001234")];
  const edits = { a: { name: "Ana López", phone: "+52 5550001234", productId: "p1" } };
  assert.deepEqual(editsAfterReload(edits, before, after, fresh), { a: { name: "Ana López Pérez", phone: "+52 5550001234", productId: "p1" } });
});

test("a gone row is dropped and a new row starts from its title", () => {
  const before = [row("gone", "Luis Díaz")];
  const after = [row("new", "Rosa Pérez", "+52 5550001111")];
  const edits = { gone: { name: "Luis Díaz", phone: "5550002222", productId: "p1" } };
  assert.deepEqual(editsAfterReload(edits, before, after, fresh), { new: { name: "Rosa Pérez", phone: "+52 5550001111", productId: "" } });
});

test("nothing typed yet: every row starts from its title", () => {
  assert.deepEqual(editsAfterReload({}, [], [row("a", "Ana López")], fresh), { a: { name: "Ana López", phone: "", productId: "" } });
});

test("answers: 'changed' is cleared, other answers of rows that still exist stay, gone rows are dropped", () => {
  const before = {
    stays: { outcome: "invalid" as const, problems: [{ field: "phone" as const, code: "phone_business" as const }] },
    changed: { outcome: "changed" as const },
    done: { outcome: "created" as const },
    gone: { outcome: "failed" as const },
  };
  const after = answersAfterReload(before, [{ eventId: "stays" }, { eventId: "changed" }, { eventId: "done" }]);
  assert.deepEqual(after, { stays: before.stays, done: before.done });
});
