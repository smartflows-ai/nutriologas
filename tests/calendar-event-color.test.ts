// tests/calendar-event-color.test.ts
// The color of the visits the app puts in Google (plan importadas-mover-google §C, owner 2026-12-19): one color chosen
// by the admin for new and reopened events, "no color" by default; never the cancel color. The confirmed color skips
// the cancel and event colors (owner, fb-215), so a red or gray brand never looks cancelled.
// Run with: npx tsx --test tests/calendar-event-color.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  EVENT_COLOR_KEY,
  calendarColorsOf,
  calendarSettingsInput,
  confirmedColorExclusions,
  eventColorChoices,
  eventColorOf,
  handColorsOf,
  withEventColor,
  withHandColors,
} from "../src/lib/calendar-event-color";
import { googleColorChange, googleColorIdFor, nearestPaletteId } from "../src/lib/calendar-color";

test("stored event color: a Google id, else none (the calendar's own color)", () => {
  assert.equal(eventColorOf({ [EVENT_COLOR_KEY]: "7" }), "7");
  for (const bad of [{}, null, { [EVENT_COLOR_KEY]: "12" }, { [EVENT_COLOR_KEY]: 7 }, { [EVENT_COLOR_KEY]: "" }]) {
    assert.equal(eventColorOf(bad), null);
  }
  assert.deepEqual(calendarColorsOf({ cancelEventMode: "keep", cancelColorId: "11", [EVENT_COLOR_KEY]: "2" }), {
    cancel: { mode: "keep", colorId: "11" },
    eventColorId: "2",
    confirmedColorId: null,
  });
});

test("event choices: every Google color but the cancel color in use", () => {
  assert.equal(eventColorChoices({ mode: "delete" }).length, 11);
  const keep = eventColorChoices({ mode: "keep", colorId: "11" });
  assert.equal(keep.length, 10);
  assert.equal(keep.includes("11"), false);
});

const NONE = { eventColorId: null, confirmedColorId: null };
const STORED_4 = { eventColorId: "4", confirmedColorId: null };

test("save: both colors checked together; the same color twice is refused", () => {
  assert.deepEqual(calendarSettingsInput({ mode: "keep", colorId: "11", eventColorId: "2" }, NONE), {
    ok: true,
    setting: { mode: "keep", colorId: "11" },
    eventColorId: "2",
    confirmedColorId: null,
    handColors: false,
    paintImported: false,
  });
  assert.deepEqual(calendarSettingsInput({ mode: "keep", colorId: "11", eventColorId: "11" }, NONE), { ok: false, error: "same_color" });
  assert.deepEqual(calendarSettingsInput({ mode: "delete", eventColorId: "11" }, NONE), { ok: true, setting: { mode: "delete" }, eventColorId: "11", confirmedColorId: null, handColors: false, paintImported: false });
  assert.deepEqual(calendarSettingsInput({ mode: "delete", eventColorId: null }, STORED_4), { ok: true, setting: { mode: "delete" }, eventColorId: null, confirmedColorId: null, handColors: false, paintImported: false });
  assert.deepEqual(calendarSettingsInput({ mode: "delete", eventColorId: "99" }, NONE), { ok: false, error: "invalid_event_color" });
  // An older window that does not send the event color keeps the stored one.
  assert.deepEqual(calendarSettingsInput({ mode: "delete" }, STORED_4), { ok: true, setting: { mode: "delete" }, eventColorId: "4", confirmedColorId: null, handColors: false, paintImported: false });
  assert.deepEqual(calendarSettingsInput({ mode: "keep", colorId: "6" }, { eventColorId: "6", confirmedColorId: null }), { ok: false, error: "same_color" });
  assert.deepEqual(calendarSettingsInput({ mode: "other" }, NONE), { ok: false, error: "invalid_mode" });
});

test("save: the hand-colors switch (plan color-de-cita): a missing key keeps the stored value; only true or false", () => {
  const on = calendarSettingsInput({ mode: "delete", handColorsRespected: true }, NONE);
  assert.equal(on.ok && on.handColors, true);
  const kept = calendarSettingsInput({ mode: "delete" }, { ...NONE, handColors: true });
  assert.equal(kept.ok && kept.handColors, true);
  assert.equal((calendarSettingsInput({ mode: "delete" }, NONE) as { handColors?: boolean }).handColors, false);
  assert.deepEqual(calendarSettingsInput({ mode: "delete", handColorsRespected: "yes" }, NONE), { ok: false, error: "invalid_hand_colors" });
});

test("metadata: the switch is stored only when on and read as off when missing", () => {
  assert.equal(handColorsOf({}), false);
  assert.equal(handColorsOf({ handColorsRespected: "true" }), false);
  assert.equal(handColorsOf(withHandColors({ cancelEventMode: "keep" }, true)), true);
  assert.deepEqual(withHandColors({ cancelEventMode: "keep", handColorsRespected: true }, false), { cancelEventMode: "keep" });
});

test("metadata: the event color is written or removed, every other key kept, the input untouched", () => {
  const before = { cancelEventMode: "keep", cancelColorId: "11", other: 1 };
  assert.deepEqual(withEventColor(before, "2"), { ...before, [EVENT_COLOR_KEY]: "2" });
  assert.deepEqual(withEventColor({ ...before, [EVENT_COLOR_KEY]: "2" }, null), before);
  assert.deepEqual(before, { cancelEventMode: "keep", cancelColorId: "11", other: 1 });
});

test("confirmed color skips the cancel color and the event color (owner, fb-215)", () => {
  const red = "#b91c1c";
  assert.equal(googleColorIdFor(red), "11");
  const skip = confirmedColorExclusions({ cancel: { mode: "keep", colorId: "11" }, eventColorId: null });
  assert.deepEqual(skip, ["11"]);
  const confirmed = googleColorIdFor(red, skip);
  assert.notEqual(confirmed, "11");
  assert.equal(confirmed, "6"); // the next nearest to red: tangerine
  // A gray, black or white brand is graphite, which is also a cancel choice: it moves too.
  assert.notEqual(googleColorIdFor("#000000", ["8"]), "8");
  assert.equal(googleColorIdFor("#000000", ["8"]), googleColorIdFor("#000000", ["8"]));
  // A brand far from both keeps its color.
  assert.equal(googleColorIdFor("#16a34a", ["11", "2"]), "10");
  // Delete mode paints no cancel color: only the event color is skipped.
  assert.deepEqual(confirmedColorExclusions({ cancel: { mode: "delete" }, eventColorId: "10" }), ["10"]);
  assert.equal(googleColorIdFor("#16a34a", ["10"]) === "10", false);
});

test("a brand at the same distance from two colors always picks the same one (lowest id)", () => {
  const palette = { "4": "#102030", "2": "#102030", "9": "#ffffff" };
  assert.equal(nearestPaletteId("#102030", palette, []), "2");
  assert.equal(nearestPaletteId("#102030", palette, ["2"]), "4");
});

test("unconfirm goes back to the event color, only over our own paint", () => {
  assert.deepEqual(googleColorChange({ colorId: "4", mark: "4" }, "4", false, "7"), { colorId: "7", mark: null });
  assert.deepEqual(googleColorChange({ colorId: "4", mark: "4" }, "4", false, null), { colorId: null, mark: null });
  // Painted by hand after our confirm: kept.
  assert.equal(googleColorChange({ colorId: "9", mark: "4" }, "4", false, "7"), null);
});

test("the setting changed between confirm and unconfirm: our old paint is still recognised", () => {
  // Confirmed as "4"; then the cancel color became "4", so the computed confirmed color is now "1".
  assert.deepEqual(googleColorChange({ colorId: "4", mark: "4" }, "1", false, "7"), { colorId: "7", mark: null });
  // Confirmed again: repainted to the new confirmed color.
  assert.deepEqual(googleColorChange({ colorId: "4", mark: "4" }, "1", true, "7"), { colorId: "1", mark: "1" });
});
