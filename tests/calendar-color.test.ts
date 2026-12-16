// The calendar only offers a fixed palette: the business color maps to its closest tone.
// Run: npx tsx --test tests/calendar-color.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { GOOGLE_EVENT_COLORS, categoriesChange, googleColorChange, googleColorIdFor } from "../src/lib/calendar-color";

test("each palette color maps to itself", () => {
  for (const [id, hex] of Object.entries(GOOGLE_EVENT_COLORS)) assert.equal(googleColorIdFor(hex), id);
});

test("a tenant color maps to the closest tone, also in short or upper-case form", () => {
  assert.equal(googleColorIdFor("#FFACA3"), "4"); // pink -> flamingo
  assert.equal(googleColorIdFor("#16a34a"), "10"); // default green -> basil
  assert.equal(googleColorIdFor("#000"), "8"); // black -> graphite
});

test("an unreadable color gives no color id", () => {
  for (const value of ["", "pink", "#12", null, undefined]) assert.equal(googleColorIdFor(value), null);
});

test("confirming writes the business color and remembers that we wrote it", () => {
  assert.deepEqual(googleColorChange({ colorId: null, mark: null }, "4", true), { colorId: "4", mark: "4" });
  assert.deepEqual(googleColorChange({ colorId: "4", mark: "4" }, "4", true), null);
  assert.equal(googleColorChange({ colorId: "2", mark: null }, null, true), null); // unreadable business color
});

test("removing the mark never touches a color the business set by hand", () => {
  assert.equal(googleColorChange({ colorId: "11", mark: null }, "4", false), null);
  assert.equal(googleColorChange({ colorId: "11", mark: "4" }, "4", false), null); // changed by hand after ours
  // Ours is removed, also when the business changed its color in the meantime.
  assert.deepEqual(googleColorChange({ colorId: "4", mark: "4" }, "10", false), { colorId: null, mark: null });
});

test("Outlook only adds or removes our category", () => {
  const ours = ["Confirmada", "Confirmed"];
  assert.deepEqual(categoriesChange(["VIP"], "Confirmada", ours, true), ["VIP", "Confirmada"]);
  assert.equal(categoriesChange(["VIP", "Confirmada"], "Confirmada", ours, true), null);
  assert.deepEqual(categoriesChange(["VIP", "Confirmed"], "Confirmada", ours, false), ["VIP"]);
  assert.equal(categoriesChange(["VIP"], "Confirmada", ours, false), null);
});
