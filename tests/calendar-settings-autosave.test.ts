// tests/calendar-settings-autosave.test.ts
// "Ajustes del calendario" saves on selection, with no Save button (plan importadas-mover-google §C v11; owner,
// 2026-12-19). It asks first only when a new cancel color would free events that already use it, or when they could not
// be counted. The last choice wins: an older reply never repaints the window.
// Run with: npx tsx --test tests/calendar-settings-autosave.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  isLatestReply,
  needsCount,
  saveDecision,
  withCancelColorChoice,
  withEventColorChoice,
  withModeChoice,
  type SavedSettings,
} from "../src/lib/calendar-settings-autosave";

const DELETE_NONE: SavedSettings = { setting: { mode: "delete" }, eventColorId: null, confirmedColorId: null };
const KEEP_RED: SavedSettings = { setting: { mode: "keep", colorId: "11" }, eventColorId: null, confirmedColorId: null };

test("the visits' color or delete mode never asks: they free nothing", () => {
  const next = withEventColorChoice(DELETE_NONE, "7");
  assert.equal(needsCount(DELETE_NONE, next), false);
  assert.deepEqual(saveDecision(DELETE_NONE, next, null), { kind: "save" });
  assert.deepEqual(saveDecision(KEEP_RED, withModeChoice(KEEP_RED, "delete"), null), { kind: "save" });
  // Keep mode with the same cancel color: only the visits' color changed.
  assert.equal(needsCount(KEEP_RED, withEventColorChoice(KEEP_RED, "2")), false);
});

test("a new cancel color: saves at once when no event uses it, asks when N do", () => {
  const next = withCancelColorChoice(KEEP_RED, "8");
  assert.equal(needsCount(KEEP_RED, next), true);
  assert.deepEqual(saveDecision(KEEP_RED, next, { kind: "count", count: 0 }), { kind: "save" });
  assert.deepEqual(saveDecision(KEEP_RED, next, { kind: "count", count: 3 }), { kind: "ask", count: 3 });
});

test("the count could not be read: it asks, saying it is unknown (never frees hours without a word)", () => {
  const next = withCancelColorChoice(KEEP_RED, "8");
  assert.deepEqual(saveDecision(KEEP_RED, next, { kind: "unknown" }), { kind: "ask", count: null });
  // No count supplied for a change that needs one is treated as unknown.
  assert.deepEqual(saveDecision(KEEP_RED, next, null), { kind: "ask", count: null });
});

test("switching to keep preselects the first allowed color, and that color is counted", () => {
  const next = withModeChoice(DELETE_NONE, "keep");
  assert.deepEqual(next.setting, { mode: "keep", colorId: "11" });
  assert.equal(needsCount(DELETE_NONE, next), true);
  // The visits' color is Tomate: the first allowed cancel color is the next one.
  assert.deepEqual(withModeChoice({ setting: { mode: "delete" }, eventColorId: "11", confirmedColorId: null }, "keep").setting, { mode: "keep", colorId: "8" });
});

test("a visits' color equal to the cancel color moves the cancel color, which goes through the count", () => {
  const next = withEventColorChoice(KEEP_RED, "11");
  assert.deepEqual(next, { setting: { mode: "keep", colorId: "8" }, eventColorId: "11", confirmedColorId: null });
  assert.equal(needsCount(KEEP_RED, next), true);
});

test("last choice wins: only the reply to the latest request is applied", () => {
  assert.equal(isLatestReply(3, 3), true);
  assert.equal(isLatestReply(2, 3), false);
});
