// tests/imported-move-color-wiring.test.ts
// Plan colores-cita-espejo v1.1, part A (#255): a move resets the confirmation, so the imported event's time and its
// color go out in two writes one after the other, in the same request (the color never waits for a later read).
// Run with: npx tsx --test tests/imported-move-color-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("panel: moving an imported visit moves its event, then clears the confirmed paint, in the same step", () => {
  const source = readFileSync("src/lib/panel-appointments.ts", "utf8");
  const dep = source.slice(source.indexOf("moveImportedEvent: async"));
  const move = dep.indexOf("await moveImportedEvent(");
  const color = dep.indexOf("await syncVisitColor(tenantId, before.id, { clear: true })");
  assert.ok(move >= 0 && color > move, "the color write follows the move in the same dep");
  assert.ok(dep.indexOf("return moved") > color, "the move's result is still returned");
});

test("bot: rescheduling an imported visit moves its event, then clears the confirmed paint", () => {
  const source = readFileSync("src/lib/appointments-service.ts", "utf8");
  const move = source.indexOf("await moveImportedEvent(input.tenantId, appointment");
  const color = source.indexOf("await syncVisitColor(input.tenantId, appointment.id, { clear: true })", move);
  assert.ok(move >= 0 && color > move);
});

test("the color step runs the confirmed-paint core, which handles imported visits", () => {
  const source = readFileSync("src/lib/calendar-sync.ts", "utf8");
  assert.match(source, /paintConfirmedCore\(confirmedPaintDeps, tenantId, link, mark\)/);
  assert.doesNotMatch(source, /if \(isImported\(link\) \|\| !link\.externalProvider/);
});
