// tests/import-fill.test.ts
// Ticket #201 (owner, 30-nov): two helps to fill the import list faster, without ever overwriting what a person
// typed by hand. (A) The name and phone typed in one row can be offered to the other rows with the same event title.
// (B) One service list above the rows fills every row that has no service yet, and follows when it changes.
// Run with: npx tsx --test tests/import-fill.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { applyDefaultService, copyFromRow, copyTargets, sameTitleKey } from "../src/lib/import-fill";

type Edit = { name: string; phone: string; productId: string };
const row = (eventId: string, title: string, prefill: { name?: string; phone?: string } = {}, copyable = true) => ({
  eventId,
  title,
  prefill: { name: prefill.name ?? "", phone: prefill.phone ?? "" },
  copyable,
});
const edit = (name = "", phone = "", productId = ""): Edit => ({ name, phone, productId });

test("same title: spaces and case do not matter; an empty title never matches", () => {
  assert.equal(sameTitleKey("  Ana   López  "), sameTitleKey("ana lópez"));
  assert.equal(sameTitleKey("   "), null);
  assert.equal(sameTitleKey(""), null);
});

test("targets: other copyable rows with the same title where copying would change something", () => {
  const rows = [row("a", "Ana López"), row("b", "ana lópez"), row("c", "Ana López", {}, false), row("d", "Rosa Pérez")];
  const edits = { a: edit("Ana López", "5550001234"), b: edit("Ana", ""), c: edit(), d: edit() };
  assert.deepEqual(copyTargets("a", rows, edits), ["b"]);
});

test("targets: nothing to offer when the source row has nothing typed by hand", () => {
  const rows = [row("a", "Ana López", { name: "Ana López" }), row("b", "Ana López", { name: "Ana López" })];
  const edits = { a: edit("Ana López", ""), b: edit("Ana López", "") };
  assert.deepEqual(copyTargets("a", rows, edits), []);
});

test("targets: a row whose name and phone were written by hand there is not a target", () => {
  const rows = [row("a", "Consulta"), row("b", "Consulta")];
  const edits = { a: edit("Ana López", "5550001234"), b: edit("Rosa Pérez", "5550009876") };
  assert.deepEqual(copyTargets("a", rows, edits), []);
});

test("copy: name and phone go only into fields the person had not typed there; nothing else changes", () => {
  const rows = [row("a", "Consulta"), row("b", "Consulta", { name: "Consulta" }), row("c", "Consulta")];
  const edits = {
    a: edit("Ana López", "5550001234", "p1"),
    b: edit("Consulta", "", "p2"),
    c: edit("Rosa Pérez", "", ""),
  };
  assert.deepEqual(copyFromRow("a", rows, edits), {
    a: edit("Ana López", "5550001234", "p1"),
    b: edit("Ana López", "5550001234", "p2"),
    c: edit("Rosa Pérez", "5550001234", ""),
  });
});

test("copy: after copying there is nothing left to offer", () => {
  const rows = [row("a", "Consulta"), row("b", "Consulta")];
  const copied = copyFromRow("a", rows, { a: edit("Ana López", "5550001234"), b: edit() });
  assert.deepEqual(copyTargets("a", rows, copied), []);
});

test("service list: choosing fills every row without a service", () => {
  const edits = { a: edit("", "", ""), b: edit("", "", "p9") };
  assert.deepEqual(applyDefaultService(edits, "", "p1"), { a: edit("", "", "p1"), b: edit("", "", "p9") });
});

test("service list: changing it updates the rows it had filled and leaves the ones chosen by hand", () => {
  const edits = { a: edit("", "", "p1"), b: edit("", "", ""), c: edit("", "", "p9") };
  assert.deepEqual(applyDefaultService(edits, "p1", "p2"), { a: edit("", "", "p2"), b: edit("", "", "p2"), c: edit("", "", "p9") });
});

test("service list: clearing it empties only what it had filled", () => {
  const edits = { a: edit("", "", "p1"), c: edit("", "", "p9") };
  assert.deepEqual(applyDefaultService(edits, "p1", ""), { a: edit("", "", ""), c: edit("", "", "p9") });
});
