// tests/calendar-paint-imported-setting.test.ts
// Plan colores-cita-espejo, part A (#255, D8): the business's switch "Pintar también mis citas importadas". Stored in the
// Google connection's metadata (no SQL), off at the start and when the key is missing. Pure rules plus the route wiring.
// Run with: npx tsx --test tests/calendar-paint-imported-setting.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calendarSettingsInput, paintImportedOf, withPaintImported } from "../src/lib/calendar-event-color";
import { withPaintImportedChoice, type SavedSettings } from "../src/lib/calendar-settings-autosave";

const STORED = { eventColorId: null, confirmedColorId: null } as const;

test("missing, false or any other value: off", () => {
  assert.equal(paintImportedOf(null), false);
  assert.equal(paintImportedOf({}), false);
  assert.equal(paintImportedOf({ paintImported: "true" }), false);
  assert.equal(paintImportedOf({ paintImported: false }), false);
  assert.equal(paintImportedOf({ paintImported: true }), true);
});

test("switching on and off keeps every other key and never changes the input", () => {
  const before = { cancelEventMode: "keep", eventColorId: "9" };
  assert.deepEqual(withPaintImported(before, true), { ...before, paintImported: true });
  assert.deepEqual(withPaintImported({ ...before, paintImported: true }, false), before);
  assert.deepEqual(before, { cancelEventMode: "keep", eventColorId: "9" });
});

test("the PATCH body: absent keeps the stored value, a boolean sets it, anything else is refused", () => {
  const off = calendarSettingsInput({ mode: "delete" }, STORED);
  assert.equal(off.ok && off.paintImported, false);
  const kept = calendarSettingsInput({ mode: "delete" }, { ...STORED, paintImported: true });
  assert.equal(kept.ok && kept.paintImported, true);
  const on = calendarSettingsInput({ mode: "delete", paintImported: true }, STORED);
  assert.equal(on.ok && on.paintImported, true);
  const turnedOff = calendarSettingsInput({ mode: "delete", paintImported: false }, { ...STORED, paintImported: true });
  assert.equal(turnedOff.ok && turnedOff.paintImported, false);
  assert.deepEqual(calendarSettingsInput({ mode: "delete", paintImported: "yes" }, STORED), { ok: false, error: "invalid_paint_imported" });
});

test("the window's helper saves the switch like the other choices", () => {
  const current: SavedSettings = { setting: { mode: "delete" }, eventColorId: null, confirmedColorId: null };
  assert.equal(withPaintImportedChoice(current, true).paintImported, true);
  assert.equal(current.paintImported, undefined);
});

test("the settings route reads and saves it, for an ADMIN of the session's business only", () => {
  const route = readFileSync("src/app/api/apps/calendar/settings/route.ts", "utf8");
  assert.match(route, /paintImported: paintImportedOf\(connection\.metadata\)/);
  assert.match(route, /withPaintImported\(/);
  assert.match(route, /invalid_paint_imported: "hand_colors_invalid"/);
  assert.match(route, /paintImported: input\.paintImported/);
});
