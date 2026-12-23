// tests/calendar-confirmed-color.test.ts
// The confirmed visits' color (plan importadas-mover-google §C v12; owner, 2026-12-19): chosen in "Ajustes del
// calendario", or by default the Google tone nearest to the brand (today's behavior). The three colors (visits,
// cancel, confirmed) always differ; the last choice wins and the other one moves.
// Run with: npx tsx --test tests/calendar-confirmed-color.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  CONFIRMED_COLOR_KEY,
  calendarColorsOf,
  calendarSettingsInput,
  confirmedColorChoices,
  confirmedColorFor,
  withConfirmedColor,
} from "../src/lib/calendar-event-color";
import {
  withCancelColorChoice,
  withConfirmedColorChoice,
  withEventColorChoice,
  withModeChoice,
  type SavedSettings,
} from "../src/lib/calendar-settings-autosave";

const PURPLE_BRAND = "#7C3AED";

test("stored: read from the Google connection's metadata; anything else is the brand default (null)", () => {
  assert.equal(calendarColorsOf({ [CONFIRMED_COLOR_KEY]: "7" }).confirmedColorId, "7");
  assert.equal(calendarColorsOf({ [CONFIRMED_COLOR_KEY]: "99" }).confirmedColorId, null);
  assert.equal(calendarColorsOf(null).confirmedColorId, null);
});

test("default: the tone nearest to the brand, skipping the other two colors (today's behavior)", () => {
  const colors = { cancel: { mode: "keep", colorId: "11" } as const, eventColorId: "5", confirmedColorId: null };
  assert.equal(confirmedColorFor(PURPLE_BRAND, colors), "3");
  // A brand far from Google's tones still gets one; no brand at all: no confirmed color (as today).
  assert.equal(confirmedColorFor(null, colors), null);
});

test("chosen: the chosen color wins over the brand; a stored clash falls back to the brand", () => {
  const colors = { cancel: { mode: "keep", colorId: "11" } as const, eventColorId: "5", confirmedColorId: "7" };
  assert.equal(confirmedColorFor(PURPLE_BRAND, colors), "7");
  assert.equal(confirmedColorFor(PURPLE_BRAND, { ...colors, confirmedColorId: "5" }), "3");
});

test("choices: Google's colors minus the visits' color and the cancel color in use", () => {
  const keep = confirmedColorChoices({ mode: "keep", colorId: "11" }, "5");
  assert.equal(keep.includes("11"), false);
  assert.equal(keep.includes("5"), false);
  assert.equal(keep.length, 9);
  assert.equal(confirmedColorChoices({ mode: "delete" }, null).length, 11);
});

test("saving: the three colors are checked together; a missing key keeps the stored one", () => {
  const stored = { eventColorId: "5", confirmedColorId: "7" };
  const ok = calendarSettingsInput({ mode: "keep", colorId: "11", eventColorId: "5", confirmedColorId: "2" }, stored);
  assert.deepEqual(ok, { ok: true, setting: { mode: "keep", colorId: "11" }, eventColorId: "5", confirmedColorId: "2", handColors: false, paintImported: false });
  const kept = calendarSettingsInput({ mode: "delete", eventColorId: "5" }, stored);
  assert.equal(kept.ok && kept.confirmedColorId, "7");
  assert.deepEqual(calendarSettingsInput({ mode: "delete", confirmedColorId: "5" }, stored), { ok: false, error: "same_color" });
  assert.deepEqual(calendarSettingsInput({ mode: "keep", colorId: "11", confirmedColorId: "11" }, stored), { ok: false, error: "same_color" });
  assert.deepEqual(calendarSettingsInput({ mode: "delete", confirmedColorId: "x" }, stored), { ok: false, error: "invalid_confirmed_color" });
});

test("metadata: set or removed without touching the other keys", () => {
  const before = { a: 1, [CONFIRMED_COLOR_KEY]: "7" };
  assert.deepEqual(withConfirmedColor(before, "2"), { a: 1, [CONFIRMED_COLOR_KEY]: "2" });
  assert.deepEqual(withConfirmedColor(before, null), { a: 1 });
  assert.deepEqual(before, { a: 1, [CONFIRMED_COLOR_KEY]: "7" });
});

const BASE: SavedSettings = { setting: { mode: "keep", colorId: "11" }, eventColorId: "5", confirmedColorId: "7" };

test("last choice wins: a visits' or cancel color equal to the confirmed one moves the confirmed color", () => {
  const visits = withEventColorChoice(BASE, "7");
  assert.equal(visits.eventColorId, "7");
  assert.notEqual(visits.confirmedColorId, "7");
  assert.ok(visits.confirmedColorId && confirmedColorChoices(visits.setting, "7").includes(visits.confirmedColorId));
  const onSix = { ...BASE, confirmedColorId: "6" };
  const cancel = withCancelColorChoice(onSix, "6");
  assert.deepEqual(cancel.setting, { mode: "keep", colorId: "6" });
  assert.notEqual(cancel.confirmedColorId, "6");
  // The brand default (null) never clashes: it moves aside by itself.
  assert.equal(withEventColorChoice({ ...BASE, confirmedColorId: null }, "3").confirmedColorId, null);
});

test("switching to keep preselects a cancel color that is neither the visits' nor the confirmed color", () => {
  const next = withModeChoice({ setting: { mode: "delete" }, eventColorId: "11", confirmedColorId: "8" }, "keep");
  assert.deepEqual(next.setting, { mode: "keep", colorId: "6" });
  assert.equal(next.confirmedColorId, "8");
});

test("choosing the confirmed color sets only it", () => {
  assert.deepEqual(withConfirmedColorChoice(BASE, "2"), { ...BASE, confirmedColorId: "2" });
  assert.deepEqual(withConfirmedColorChoice(BASE, null), { ...BASE, confirmedColorId: null });
});
