// tests/imported-color-paint.test.ts
// Plan colores-cita-espejo, part A (#255): with the switch on, an imported visit's Google event is painted like a native
// one when the patient confirms; the first paint keeps the color it had in `naColorOriginal` and never overwrites it;
// the app gives it back when the confirmation ends. Pure rules, no network.
// Run with: npx tsx --test tests/imported-color-paint.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { CONFIRMED_MARK, NO_COLOR_MARK, ORIGINAL_MARK, OWN_MARK, REST_MARK, colorMarksOf, importedConfirmPatch, importedRestPatch, panelColorPatch, type ColorContext, type ColorMarks } from "../src/lib/visit-own-color";

const FLAMINGO = "4";
const CONFIRMED = "10";
const REST = "9";
const CANCEL = "11";

const ctx = (over: Partial<ColorContext> = {}): ColorContext => ({ cancelColorId: CANCEL, eventColorId: REST, handColors: false, ...over });
const marks = (over: Partial<ColorMarks> = {}): ColorMarks => ({
  colorId: null, own: null, rest: null, confirmed: null, cancelled: null, before: null, original: null, ...over,
});
const confirm = (m: ColorMarks, over: { paintImported?: boolean; ours?: string | null; context?: ColorContext } = {}) =>
  importedConfirmPatch(m, { confirmed: true, ours: over.ours === undefined ? CONFIRMED : over.ours, paintImported: over.paintImported ?? true, ctx: over.context ?? ctx() });
const unconfirm = (m: ColorMarks, over: { paintImported?: boolean; context?: ColorContext } = {}) =>
  importedConfirmPatch(m, { confirmed: false, ours: CONFIRMED, paintImported: over.paintImported ?? true, ctx: over.context ?? ctx() });

test("switch on: confirming paints the confirmed color and keeps the color it had", () => {
  const patch = confirm(marks({ colorId: FLAMINGO }));
  assert.deepEqual(patch, {
    colorId: CONFIRMED,
    extendedProperties: { private: { [CONFIRMED_MARK]: CONFIRMED, [ORIGINAL_MARK]: FLAMINGO } },
  });
});

test("an event with no color keeps \"none\" (Google refuses an empty mark)", () => {
  const patch = confirm(marks());
  assert.equal(patch?.extendedProperties.private[ORIGINAL_MARK], NO_COLOR_MARK);
});

test("a second paint never overwrites the saved color", () => {
  const patch = confirm(marks({ colorId: REST, rest: REST, original: FLAMINGO }));
  assert.equal(patch?.colorId, CONFIRMED);
  assert.equal(ORIGINAL_MARK in (patch?.extendedProperties.private ?? {}), false);
});

test("our own old paint is never saved as the original color", () => {
  const patch = confirm(marks({ colorId: "7", confirmed: "7" }));
  assert.equal(patch?.extendedProperties.private[ORIGINAL_MARK], NO_COLOR_MARK);
});

test("already confirmed-painted: nothing to write", () => {
  assert.equal(confirm(marks({ colorId: CONFIRMED, confirmed: CONFIRMED, original: FLAMINGO })), null);
});

test("switch off: confirming writes nothing (as today)", () => {
  assert.equal(confirm(marks({ colorId: FLAMINGO }), { paintImported: false }), null);
});

test("no confirmed color to paint: nothing", () => {
  assert.equal(confirm(marks({ colorId: FLAMINGO }), { ours: null }), null);
});

test("a color chosen in the panel always wins", () => {
  assert.equal(confirm(marks({ colorId: "6", own: "6", original: FLAMINGO })), null);
});

test("a hand color: painted over with the hand-colors switch off, respected with it on", () => {
  const off = confirm(marks({ colorId: FLAMINGO }), { context: ctx({ handColors: false }) });
  assert.equal(off?.colorId, CONFIRMED);
  assert.equal(off?.extendedProperties.private[ORIGINAL_MARK], FLAMINGO);
  assert.equal(confirm(marks({ colorId: FLAMINGO }), { context: ctx({ handColors: true }) }), null);
});

test("a cancelled event (our cancel paint) is never painted as confirmed", () => {
  assert.equal(confirm(marks({ colorId: CANCEL, cancelled: CANCEL, before: FLAMINGO })), null);
});

test("the patch carries only the color and our marks", () => {
  const patch = confirm(marks({ colorId: FLAMINGO }));
  assert.deepEqual(Object.keys(patch ?? {}).sort(), ["colorId", "extendedProperties"]);
  assert.deepEqual(Object.keys(patch?.extendedProperties ?? {}), ["private"]);
});

// v1.2 (owner, 2026-12-23): with the switch ON an imported visit follows the table of states: when it stops being confirmed
// it takes the visits' color like a native one, and the color it had stays saved. With the switch OFF the app takes its paint
// away and gives that color back.
const PAINTED = () => marks({ colorId: CONFIRMED, confirmed: CONFIRMED, original: FLAMINGO });

test("switch on, the confirmation ends: the visits' color, its mark, and the color it had stays saved", () => {
  const patch = unconfirm(PAINTED());
  assert.deepEqual(patch, {
    colorId: REST,
    extendedProperties: { private: { [CONFIRMED_MARK]: null, [REST_MARK]: REST } },
  });
  assert.equal(ORIGINAL_MARK in (patch?.extendedProperties.private ?? {}), false);
});

test("switch on and no visits' color chosen (\"Sin color\"): the color it had comes back and the marks go", () => {
  const patch = unconfirm(PAINTED(), { context: ctx({ eventColorId: null }) });
  assert.deepEqual(patch, {
    colorId: FLAMINGO,
    extendedProperties: { private: { [CONFIRMED_MARK]: null, [ORIGINAL_MARK]: null } },
  });
});

test("switch on, \"Sin color\", it had no color: no color comes back", () => {
  const patch = unconfirm(marks({ colorId: CONFIRMED, confirmed: CONFIRMED, original: NO_COLOR_MARK }), { context: ctx({ eventColorId: null }) });
  assert.equal(patch?.colorId, null);
});

test("switch on, \"Sin color\", the color it had is today's cancel color: no color (the hour stays busy)", () => {
  const patch = unconfirm(marks({ colorId: CONFIRMED, confirmed: CONFIRMED, original: CANCEL }), { context: ctx({ eventColorId: null }) });
  assert.equal(patch?.colorId, null);
});

test("switch off, the confirmation ends: the app takes its paint away and the color it had comes back", () => {
  const patch = unconfirm(PAINTED(), { paintImported: false });
  assert.deepEqual(patch, {
    colorId: FLAMINGO,
    extendedProperties: { private: { [CONFIRMED_MARK]: null, [ORIGINAL_MARK]: null } },
  });
});

test("switch off, it had no color or the cancel color: no color comes back", () => {
  assert.equal(unconfirm(marks({ colorId: CONFIRMED, confirmed: CONFIRMED, original: NO_COLOR_MARK }), { paintImported: false })?.colorId, null);
  assert.equal(unconfirm(marks({ colorId: CONFIRMED, confirmed: CONFIRMED, original: CANCEL }), { paintImported: false })?.colorId, null);
});

test("the color was changed by hand after our paint: it stays; the saved color is kept while the switch is on", () => {
  const on = unconfirm(marks({ colorId: "2", confirmed: CONFIRMED, original: FLAMINGO }));
  assert.equal("colorId" in (on ?? {}), false);
  assert.deepEqual(on?.extendedProperties.private, { [CONFIRMED_MARK]: null });
  const off = unconfirm(marks({ colorId: "2", confirmed: CONFIRMED, original: FLAMINGO }), { paintImported: false });
  assert.deepEqual(off?.extendedProperties.private, { [CONFIRMED_MARK]: null, [ORIGINAL_MARK]: null });
});

test("unconfirming an event we never painted writes nothing", () => {
  assert.equal(unconfirm(marks({ colorId: FLAMINGO })), null);
});

test("colorMarksOf reads the saved color back from a raw event", () => {
  const read = colorMarksOf({ colorId: CONFIRMED, extendedProperties: { private: { [ORIGINAL_MARK]: FLAMINGO, [CONFIRMED_MARK]: CONFIRMED } } });
  assert.equal(read.original, FLAMINGO);
});

// The one-time brush (part B) paints a visit that is not confirmed with the visits' color.
test("scheduled imported visit takes the visits' color and keeps the one it had", () => {
  const patch = importedRestPatch(marks({ colorId: FLAMINGO }), { restColorId: REST, ctx: ctx() });
  assert.deepEqual(patch, {
    colorId: REST,
    extendedProperties: { private: { [REST_MARK]: REST, [ORIGINAL_MARK]: FLAMINGO } },
  });
});

test("scheduled imported visit already in the visits' color: nothing", () => {
  assert.equal(importedRestPatch(marks({ colorId: REST, rest: REST, original: FLAMINGO }), { restColorId: REST, ctx: ctx() }), null);
});

test("scheduled with no visits' color chosen: untouched, but our confirmed paint is taken away", () => {
  assert.equal(importedRestPatch(marks({ colorId: FLAMINGO }), { restColorId: null, ctx: ctx({ eventColorId: null }) }), null);
  const undone = importedRestPatch(marks({ colorId: CONFIRMED, confirmed: CONFIRMED, original: FLAMINGO }), { restColorId: null, ctx: ctx({ eventColorId: null }) });
  assert.equal(undone?.colorId, FLAMINGO);
});

test("scheduled: a panel color is respected", () => {
  assert.equal(importedRestPatch(marks({ colorId: "6", own: "6" }), { restColorId: REST, ctx: ctx() }), null);
});

// "Sin color propio" in the panel on an imported visit (owner, 2026-12-23): with the switch on it follows the table of states.
const panelOptions = (over: Partial<{ confirmed: boolean; paintImported: boolean; context: ColorContext }> = {}) => ({
  imported: true,
  confirmed: over.confirmed ?? false,
  ctx: over.context ?? ctx(),
  confirmedColorId: CONFIRMED,
  paintImported: over.paintImported ?? true,
});
const withPanelColor = () => marks({ colorId: "6", own: "6", original: FLAMINGO });

test("\"Sin color propio\" on a confirmed imported visit, switch on: the confirmed color", () => {
  const patch = panelColorPatch(withPanelColor(), null, panelOptions({ confirmed: true }));
  assert.deepEqual(patch, {
    colorId: CONFIRMED,
    extendedProperties: { private: { [OWN_MARK]: null, [CONFIRMED_MARK]: CONFIRMED } },
  });
});

test("\"Sin color propio\" on an imported visit not confirmed, switch on: the visits' color; the saved color stays", () => {
  const patch = panelColorPatch(withPanelColor(), null, panelOptions());
  assert.deepEqual(patch, {
    colorId: REST,
    extendedProperties: { private: { [OWN_MARK]: null, [REST_MARK]: REST } },
  });
});

test("\"Sin color propio\", switch on but no color for its state: the color it had (the rule of #225)", () => {
  const patch = panelColorPatch(withPanelColor(), null, panelOptions({ context: ctx({ eventColorId: null }) }));
  assert.equal(patch?.colorId, FLAMINGO);
});

test("\"Sin color propio\", switch off: the color it had, never ours (the rule of #225)", () => {
  const patch = panelColorPatch(withPanelColor(), null, panelOptions({ confirmed: true, paintImported: false }));
  assert.equal(patch?.colorId, FLAMINGO);
  assert.deepEqual(patch?.extendedProperties.private, { [OWN_MARK]: null, [ORIGINAL_MARK]: null });
});

test("\"Sin color propio\", switch on, color changed in Google since the panel paint: it stays, only the own mark goes", () => {
  const patch = panelColorPatch(marks({ colorId: "2", own: "6", original: FLAMINGO }), null, panelOptions({ confirmed: true }));
  assert.equal("colorId" in (patch ?? {}), false);
  assert.deepEqual(patch?.extendedProperties.private, { [OWN_MARK]: null });
});
