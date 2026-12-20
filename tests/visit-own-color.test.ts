// tests/visit-own-color.test.ts
// A visit's own color (plan color-de-cita v3; owner, 2026-12-20). The color lives on the Google event; hidden marks say
// who put it. Pure rules: no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONFIRMED_MARK,
  ORIGINAL_MARK,
  OWN_MARK,
  NO_COLOR_MARK,
  REST_MARK,
  applyColorPatch,
  colorPatchBody,
  colorMarksOf,
  confirmColorPatch,
  createColorOf,
  ownColorChoices,
  ownColorOf,
  panelColorPatch,
  reopenBeforeOf,
  respectedOwnColor,
  type ColorContext,
  type ColorPatch,
  type ColorMarks,
} from "../src/lib/visit-own-color";
import { CANCEL_MARK, COLOR_BEFORE_MARK, paintStateOf, reopenPaintPatch, cancelPaintPatch } from "../src/lib/calendar-cancel-paint";
import { googleColorChange } from "../src/lib/calendar-color";

const marks = (over: Partial<ColorMarks> = {}): ColorMarks => ({
  colorId: null,
  own: null,
  rest: null,
  confirmed: null,
  cancelled: null,
  before: null,
  original: null,
  ...over,
});
const ctx = (over: Partial<ColorContext> = {}): ColorContext => ({ cancelColorId: "11", eventColorId: "7", handColors: false, ...over });

test("the marks are read from the raw event; a missing color or mark is null and an empty mark stays empty", () => {
  const read = colorMarksOf({
    colorId: "2",
    extendedProperties: { private: { [OWN_MARK]: "2", [ORIGINAL_MARK]: "", [CANCEL_MARK]: "", other: "x" } },
  });
  assert.deepEqual(read, { colorId: "2", own: "2", rest: null, confirmed: null, cancelled: null, before: null, original: "" });
  assert.deepEqual(colorMarksOf({}), marks());
});

test("a color chosen in the panel and still on the event is own, also when it is the visits' color", () => {
  assert.deepEqual(ownColorOf(marks({ colorId: "2", own: "2" }), ctx()), { colorId: "2", by: "panel" });
  assert.deepEqual(ownColorOf(marks({ colorId: "7", own: "7" }), ctx({ eventColorId: "7" })), { colorId: "7", by: "panel" });
});

test("our own paints are never own: the visits' color, a confirmed mark, a rest mark or no color", () => {
  assert.equal(ownColorOf(marks({ colorId: "7" }), ctx({ eventColorId: "7" })), null);
  assert.equal(ownColorOf(marks({ colorId: "3", confirmed: "3" }), ctx()), null);
  assert.equal(ownColorOf(marks({ colorId: "9", rest: "9" }), ctx({ eventColorId: "1" })), null);
  assert.equal(ownColorOf(marks(), ctx()), null);
});

test("a color painted by hand in Google is shown as own, switch on or off", () => {
  assert.deepEqual(ownColorOf(marks({ colorId: "5" }), ctx({ handColors: false })), { colorId: "5", by: "hand" });
  assert.deepEqual(ownColorOf(marks({ colorId: "5", own: "2" }), ctx()), { colorId: "5", by: "hand" });
});

test("the cancel color is never own, painted by us or by hand on an active visit (arch 5)", () => {
  assert.equal(ownColorOf(marks({ colorId: "11" }), ctx({ cancelColorId: "11" })), null);
  assert.equal(ownColorOf(marks({ colorId: "6", cancelled: "6", own: "2" }), ctx({ cancelColorId: "11" })), null);
  assert.equal(ownColorOf(marks({ colorId: "11", own: "11" }), ctx({ cancelColorId: "11" })), null);
});

test("an event made before the marks with today's visits' color is not own; with an older one it is, as a hand color (arch 1)", () => {
  assert.equal(ownColorOf(marks({ colorId: "7" }), ctx({ eventColorId: "7" })), null);
  assert.deepEqual(ownColorOf(marks({ colorId: "7" }), ctx({ eventColorId: "1" })), { colorId: "7", by: "hand" });
  // Respected only with the switch on: off, it is painted over as on main.
  assert.equal(respectedOwnColor(marks({ colorId: "7" }), ctx({ eventColorId: "1", handColors: false })), null);
});

test("a panel color is always respected; a hand color only with the switch on", () => {
  assert.deepEqual(respectedOwnColor(marks({ colorId: "2", own: "2" }), ctx({ handColors: false })), { colorId: "2", by: "panel" });
  assert.equal(respectedOwnColor(marks({ colorId: "5" }), ctx({ handColors: false })), null);
  assert.deepEqual(respectedOwnColor(marks({ colorId: "5" }), ctx({ handColors: true })), { colorId: "5", by: "hand" });
});

test("the colors offered leave out the cancel color in use and the confirmed color (owner P4)", () => {
  const colors = { cancel: { mode: "keep" as const, colorId: "11" as const }, eventColorId: "7", confirmedColorId: "2" };
  assert.deepEqual(ownColorChoices(colors, null), ["1", "3", "4", "5", "6", "7", "8", "9", "10"]);
  const deleting = { cancel: { mode: "delete" as const }, eventColorId: null, confirmedColorId: null };
  // No chosen confirmed color: the brand tone (a green brand is Basil, "10") is left out.
  assert.deepEqual(ownColorChoices(deleting, "#0b8043"), ["1", "2", "3", "4", "5", "6", "7", "8", "9", "11"]);
  assert.equal(ownColorChoices(deleting, null).length, 11);
});

test("painting from the panel writes the color and its mark and clears our old confirmed mark (arch v3 2)", () => {
  const patch = panelColorPatch(marks({ colorId: "3", confirmed: "3" }), "5", { imported: false, confirmed: true, ctx: ctx(), confirmedColorId: "3" });
  assert.deepEqual(patch, { colorId: "5", extendedProperties: { private: { [OWN_MARK]: "5", [CONFIRMED_MARK]: null } } });
  // Already painted that way: nothing to write.
  assert.equal(panelColorPatch(marks({ colorId: "5", own: "5" }), "5", { imported: false, confirmed: false, ctx: ctx(), confirmedColorId: "3" }), null);
});

test("an imported event keeps the color it had before its first panel paint; a second paint does not overwrite it (arch v3 1)", () => {
  const opts = { imported: true, confirmed: false, ctx: ctx(), confirmedColorId: "3" };
  const first = panelColorPatch(marks({ colorId: "3" }), "2", opts);
  assert.equal(first?.extendedProperties.private[ORIGINAL_MARK], "3");
  // Google refuses an empty mark ("required", owner's real test 2026-12-20): "had no color" is stored as "none".
  const none = panelColorPatch(marks(), "2", opts);
  assert.equal(none?.extendedProperties.private[ORIGINAL_MARK], NO_COLOR_MARK);
  const second = panelColorPatch(marks({ colorId: "2", own: "2", original: "3" }), "4", opts);
  assert.equal(second && ORIGINAL_MARK in second.extendedProperties.private, false);
});

test("'Sin color propio' on an imported event gives back the color it had and removes both marks", () => {
  const opts = { imported: true, confirmed: true, ctx: ctx(), confirmedColorId: "3" };
  assert.deepEqual(panelColorPatch(marks({ colorId: "2", own: "2", original: "4" }), null, opts), {
    colorId: "4",
    extendedProperties: { private: { [OWN_MARK]: null, [ORIGINAL_MARK]: null } },
  });
  // It had none: no color.
  assert.equal(panelColorPatch(marks({ colorId: "2", own: "2", original: "" }), null, opts)?.colorId, null);
  // Never the visits' color or the confirmed one.
  assert.notEqual(panelColorPatch(marks({ colorId: "2", own: "2", original: "" }), null, opts)?.colorId, "7");
});

test("'Sin color propio' on an imported event changed in Google after the panel paint keeps that color", () => {
  const patch = panelColorPatch(marks({ colorId: "9", own: "2", original: "4" }), null, { imported: true, confirmed: false, ctx: ctx(), confirmedColorId: "3" });
  assert.deepEqual(patch, { extendedProperties: { private: { [OWN_MARK]: null, [ORIGINAL_MARK]: null } } });
});

test("'Sin color propio' on an imported event whose first color is now the cancel color leaves it with no color", () => {
  const patch = panelColorPatch(marks({ colorId: "2", own: "2", original: "11" }), null, {
    imported: true,
    confirmed: false,
    ctx: ctx({ cancelColorId: "11" }),
    confirmedColorId: "3",
  });
  assert.equal(patch?.colorId, null);
});

test("'Sin color propio' on a native visit goes back to the visits' color, or to the confirmed color when confirmed (arch 2)", () => {
  const pending = panelColorPatch(marks({ colorId: "2", own: "2" }), null, { imported: false, confirmed: false, ctx: ctx({ eventColorId: "7" }), confirmedColorId: "3" });
  assert.deepEqual(pending, { colorId: "7", extendedProperties: { private: { [OWN_MARK]: null, [REST_MARK]: "7" } } });
  const confirmed = panelColorPatch(marks({ colorId: "2", own: "2" }), null, { imported: false, confirmed: true, ctx: ctx(), confirmedColorId: "3" });
  assert.deepEqual(confirmed, { colorId: "3", extendedProperties: { private: { [OWN_MARK]: null, [CONFIRMED_MARK]: "3" } } });
  // Nothing of its own and already the app's color: nothing to write.
  assert.equal(panelColorPatch(marks({ colorId: "7", rest: "7" }), null, { imported: false, confirmed: false, ctx: ctx(), confirmedColorId: "3" }), null);
});

test("unconfirming after a panel paint keeps the own color: the old confirmed mark is gone (arch v3 2)", () => {
  const painted = applyColorPatch(
    marks({ colorId: "3", confirmed: "3" }),
    panelColorPatch(marks({ colorId: "3", confirmed: "3" }), "3", { imported: false, confirmed: true, ctx: ctx(), confirmedColorId: "2" })!,
  );
  assert.equal(painted.confirmed, null);
  assert.equal(confirmColorPatch(painted, "3", false, ctx()), null);
});

test("confirming keeps a panel color, and a hand color only with the switch on", () => {
  assert.equal(confirmColorPatch(marks({ colorId: "2", own: "2" }), "3", true, ctx({ handColors: false })), null);
  assert.equal(confirmColorPatch(marks({ colorId: "5" }), "3", true, ctx({ handColors: true })), null);
});

test("switch off: confirming and unconfirming a hand color give exactly main's colors", () => {
  for (const state of [marks({ colorId: "5" }), marks({ colorId: "3", confirmed: "3" }), marks({ colorId: "7" }), marks()]) {
    for (const confirmed of [true, false]) {
      const main = googleColorChange({ colorId: state.colorId, mark: state.confirmed }, "3", confirmed, "7");
      const now = confirmColorPatch(state, "3", confirmed, ctx({ eventColorId: "7", handColors: false }));
      assert.equal(now?.colorId, main?.colorId, `colorId for ${JSON.stringify(state)} ${confirmed}`);
      assert.equal(now?.extendedProperties.private[CONFIRMED_MARK], main?.mark);
    }
  }
});

test("unconfirming writes the rest mark with the visits' color", () => {
  const patch = confirmColorPatch(marks({ colorId: "3", confirmed: "3" }), "3", false, ctx({ eventColorId: "7" }));
  assert.deepEqual(patch, { colorId: "7", extendedProperties: { private: { [CONFIRMED_MARK]: null, [REST_MARK]: "7" } } });
});

test("a new event takes the own color carried over with its mark, else the visits' color with the rest mark (arch 3)", () => {
  assert.deepEqual(createColorOf("2", "7"), { colorId: "2", private: { [OWN_MARK]: "2" } });
  assert.deepEqual(createColorOf(null, "7"), { colorId: "7", private: { [REST_MARK]: "7" } });
  assert.deepEqual(createColorOf(null, null), { colorId: null, private: {} });
});

test("cancelling keeps the panel mark; reopening gives the own color back (arch 4)", () => {
  const raw = { colorId: "2", extendedProperties: { private: { [OWN_MARK]: "2" } } };
  const cancel = cancelPaintPatch(paintStateOf(raw), "11", null)!;
  assert.equal(OWN_MARK in cancel.extendedProperties.private, false);
  const cancelled = { colorId: "11", extendedProperties: { private: { [OWN_MARK]: "2", [CANCEL_MARK]: "11", [COLOR_BEFORE_MARK]: "2" } } };
  const keep = reopenBeforeOf(colorMarksOf(cancelled), ctx({ eventColorId: "7" }));
  assert.equal(keep, "keep");
  assert.equal(reopenPaintPatch(paintStateOf(cancelled), null, "7", keep)?.colorId, "2");
});

test("reopening a confirmed visit: the color before was our confirmed color, so today's path (arch 4)", () => {
  const cancelled = { colorId: "11", extendedProperties: { private: { [CONFIRMED_MARK]: "3", [CANCEL_MARK]: "11", [COLOR_BEFORE_MARK]: "3" } } };
  const keep = reopenBeforeOf(colorMarksOf(cancelled), ctx({ eventColorId: "7" }));
  assert.equal(keep, "default");
  assert.equal(reopenPaintPatch(paintStateOf(cancelled), null, "7", keep)?.colorId, "7");
});

test("switch off: reopening an event painted by hand before the cancel gives exactly main's color", () => {
  const cancelled = { colorId: "11", extendedProperties: { private: { [CANCEL_MARK]: "11", [COLOR_BEFORE_MARK]: "5" } } };
  const off = reopenBeforeOf(colorMarksOf(cancelled), ctx({ eventColorId: "7", handColors: false }));
  assert.equal(reopenPaintPatch(paintStateOf(cancelled), null, "7", off)?.colorId, reopenPaintPatch(paintStateOf(cancelled), null, "7")?.colorId);
  const on = reopenBeforeOf(colorMarksOf(cancelled), ctx({ eventColorId: "7", handColors: true }));
  assert.equal(reopenPaintPatch(paintStateOf(cancelled), null, "7", on)?.colorId, "5");
});

test("reopening with today's path writes the rest mark when it puts the visits' color", () => {
  const cancelled = { colorId: "11", extendedProperties: { private: { [CANCEL_MARK]: "11", [COLOR_BEFORE_MARK]: "" } } };
  const patch = reopenPaintPatch(paintStateOf(cancelled), null, "7", "default");
  assert.equal(patch?.colorId, "7");
  assert.equal(patch?.extendedProperties.private[REST_MARK], "7");
});

// ── The whole journey (arch): own color → confirm → move → cancel → reopen, native and imported, settings changed
// midway. A tiny Google: a PATCH merges the private marks key by key and a null removes one.
type RawEvent = { colorId: string | null; extendedProperties: { private: Record<string, string> } };
function patchEvent(event: RawEvent, patch: { colorId?: string | null; extendedProperties: { private: Readonly<Record<string, string | null>> } } | null): RawEvent {
  if (!patch) return event;
  const marks = { ...event.extendedProperties.private };
  for (const [key, value] of Object.entries(patch.extendedProperties.private)) {
    if (value === null) delete marks[key];
    else marks[key] = value;
  }
  return { colorId: "colorId" in patch ? patch.colorId ?? null : event.colorId, extendedProperties: { private: marks } };
}

function journey(imported: boolean) {
  let settings = ctx({ cancelColorId: "11", eventColorId: "7", handColors: false });
  // Created by the app with the visits' color (native) or brought in with the business's own color (imported).
  let event: RawEvent = imported
    ? { colorId: "4", extendedProperties: { private: {} } }
    : { colorId: createColorOf(null, "7").colorId, extendedProperties: { private: { ...createColorOf(null, "7").private } } };
  event = patchEvent(event, panelColorPatch(colorMarksOf(event), "2", { imported, confirmed: false, ctx: settings, confirmedColorId: "3" }));
  assert.equal(event.colorId, "2");
  // Confirm (the app paints confirmed events of native visits only).
  if (!imported) event = patchEvent(event, confirmColorPatch(colorMarksOf(event), "3", true, settings));
  assert.equal(event.colorId, "2", "confirm keeps the own color");
  // The admin changes the settings midway: another visits' color and another cancel color.
  settings = ctx({ cancelColorId: "6", eventColorId: "1", handColors: false });
  // A move changes only the time: the color is not touched. Cancel with "Mantener con color".
  event = patchEvent(event, cancelPaintPatch(paintStateOf(event), "6", null));
  assert.equal(event.colorId, "6");
  assert.equal(ownColorOf(colorMarksOf(event), settings), null, "a cancelled event shows no own color");
  // Reopen: the own color comes back, not the new visits' color.
  const keep = reopenBeforeOf(colorMarksOf(event), settings);
  event = patchEvent(event, reopenPaintPatch(paintStateOf(event), null, settings.eventColorId, keep));
  assert.equal(event.colorId, "2", "reopen gives the own color back");
  assert.deepEqual(ownColorOf(colorMarksOf(event), settings), { colorId: "2", by: "panel" });
  // Unconfirm and confirm again never touch it.
  if (!imported) {
    assert.equal(confirmColorPatch(colorMarksOf(event), "3", false, settings), null);
    assert.equal(confirmColorPatch(colorMarksOf(event), "3", true, settings), null);
  }
  // "Sin color propio": native goes back to the app's color; imported to the color it had before the panel.
  event = patchEvent(event, panelColorPatch(colorMarksOf(event), null, { imported, confirmed: false, ctx: settings, confirmedColorId: "3" }));
  return event;
}

test("journey, native visit: own color survives confirm, a settings change, cancel and reopen", () => {
  const end = journey(false);
  assert.equal(end.colorId, "1");
  assert.equal(end.extendedProperties.private[OWN_MARK], undefined);
});

test("journey, imported visit: same, and 'Sin color propio' gives back the color the business had", () => {
  const end = journey(true);
  assert.equal(end.colorId, "4");
  assert.equal(end.extendedProperties.private[ORIGINAL_MARK], undefined);
});

test("switch off, a hand color: the journey's colors equal main's (confirm paints over it; reopen gives the visits' color)", () => {
  const settings = ctx({ cancelColorId: "11", eventColorId: "7", handColors: false });
  let event: RawEvent = { colorId: "5", extendedProperties: { private: {} } };
  const main = googleColorChange({ colorId: "5", mark: null }, "3", true, "7");
  event = patchEvent(event, confirmColorPatch(colorMarksOf(event), "3", true, settings));
  assert.equal(event.colorId, main?.colorId);
  event = patchEvent(event, cancelPaintPatch(paintStateOf(event), "11", null));
  const mainReopen = reopenPaintPatch(paintStateOf(event), null, "7");
  event = patchEvent(event, reopenPaintPatch(paintStateOf(event), null, "7", reopenBeforeOf(colorMarksOf(event), settings)));
  assert.equal(event.colorId, mainReopen?.colorId);
});

test("reopen never brings back the cancel color: a panel color that is now the cancel color leaves no color (arch fix 2)", () => {
  // Painted "6" in the panel, cancelled with "11"; then the business made "6" its cancel color and has no visits' color.
  const cancelled = { colorId: "11", extendedProperties: { private: { [OWN_MARK]: "6", [CANCEL_MARK]: "11", [COLOR_BEFORE_MARK]: "6" } } };
  const settings = ctx({ cancelColorId: "6", eventColorId: null });
  const mode = reopenBeforeOf(colorMarksOf(cancelled), settings);
  assert.equal(mode, "drop");
  assert.equal(reopenPaintPatch(paintStateOf(cancelled), null, null, mode)?.colorId, null);
  // With a visits' color, that one.
  assert.equal(reopenPaintPatch(paintStateOf(cancelled), null, "7", reopenBeforeOf(colorMarksOf(cancelled), ctx({ cancelColorId: "6", eventColorId: "7" })))?.colorId, "7");
});

test("reopen, a hand color that is now the cancel color, switch off: main's color, unchanged (arch fix 2)", () => {
  const cancelled = { colorId: "11", extendedProperties: { private: { [CANCEL_MARK]: "11", [COLOR_BEFORE_MARK]: "6" } } };
  const mode = reopenBeforeOf(colorMarksOf(cancelled), ctx({ cancelColorId: "6", eventColorId: null, handColors: false }));
  assert.equal(mode, "default");
  assert.equal(reopenPaintPatch(paintStateOf(cancelled), null, null, mode)?.colorId, reopenPaintPatch(paintStateOf(cancelled), null, null)?.colorId);
});

test("'had no color' is read back as no color: 'Sin color propio' sends null, never 'none' (also a legacy empty mark)", () => {
  const opts = { imported: true, confirmed: false, ctx: ctx(), confirmedColorId: "3" };
  for (const original of [NO_COLOR_MARK, ""]) {
    const patch = panelColorPatch(marks({ colorId: "2", own: "2", original }), null, opts);
    assert.equal(patch?.colorId, null);
  }
  // A second paint keeps it.
  const second = panelColorPatch(marks({ colorId: "2", own: "2", original: NO_COLOR_MARK }), "4", opts);
  assert.equal(second && ORIGINAL_MARK in second.extendedProperties.private, false);
  // The view the screen gets never names "none".
  const view = applyColorPatch(marks(), panelColorPatch(marks(), "2", opts)!);
  assert.equal(view.colorId, "2");
  assert.equal(ownColorOf(marks({ colorId: null, original: NO_COLOR_MARK }), ctx()), null);
});

test("no write of ours carries an empty mark: panel, confirm, create and reopen (Google answers 'required')", () => {
  const states = [marks(), marks({ colorId: "5" }), marks({ colorId: "3", confirmed: "3" }), marks({ colorId: "2", own: "2", original: NO_COLOR_MARK }), marks({ colorId: "7", rest: "7" })];
  const patches: (ColorPatch | null)[] = [];
  for (const state of states) {
    for (const imported of [true, false]) {
      for (const confirmed of [true, false]) {
        for (const chosen of [null, "4"]) {
          patches.push(panelColorPatch(state, chosen, { imported, confirmed, ctx: ctx(), confirmedColorId: "3" }));
        }
        patches.push(confirmColorPatch(state, "3", confirmed, ctx()));
      }
    }
  }
  for (const own of [null, "2"]) for (const rest of [null, "7"]) patches.push({ colorId: null, extendedProperties: { private: createColorOf(own, rest).private } });
  for (const patch of patches) {
    if (!patch) continue;
    for (const [key, value] of Object.entries(patch.extendedProperties.private)) assert.notEqual(value, "", `empty ${key}`);
    assert.notEqual(patch.colorId, NO_COLOR_MARK);
  }
  // Reopen of a panel-painted event that had no color before the panel: never "none" as a color.
  const cancelled = { colorId: "11", extendedProperties: { private: { [OWN_MARK]: "2", [ORIGINAL_MARK]: NO_COLOR_MARK, [CANCEL_MARK]: "11", [COLOR_BEFORE_MARK]: "2" } } };
  assert.equal(reopenPaintPatch(paintStateOf(cancelled), null, "7", reopenBeforeOf(colorMarksOf(cancelled), ctx()))?.colorId, "2");
});

test("a write never removes (null) a mark the event does not have: Google answers 'required' (owner's real test, try 2)", () => {
  const fields: Record<string, keyof ColorMarks> = {
    [OWN_MARK]: "own",
    [REST_MARK]: "rest",
    [CONFIRMED_MARK]: "confirmed",
    [ORIGINAL_MARK]: "original",
  };
  const states = [marks(), marks({ colorId: "5" }), marks({ colorId: "3", confirmed: "3" }), marks({ colorId: "2", own: "2", original: NO_COLOR_MARK }), marks({ colorId: "7", rest: "7" })];
  for (const state of states) {
    const patches: (ColorPatch | null)[] = [];
    for (const imported of [true, false]) {
      for (const confirmed of [true, false]) {
        for (const chosen of [null, "4"]) patches.push(panelColorPatch(state, chosen, { imported, confirmed, ctx: ctx({ eventColorId: null }), confirmedColorId: "3" }));
        patches.push(confirmColorPatch(state, "3", confirmed, ctx({ eventColorId: null })));
      }
    }
    for (const patch of patches) {
      if (!patch) continue;
      for (const [key, value] of Object.entries(patch.extendedProperties.private)) {
        if (value === null) assert.notEqual(state[fields[key]], null, `null for missing ${key} on ${JSON.stringify(state)}`);
      }
    }
  }
});

test("the body sent to Google: with no marks to write, only the color (never an empty private object)", () => {
  assert.deepEqual(colorPatchBody({ colorId: "7", extendedProperties: { private: {} } }), { colorId: "7" });
  assert.deepEqual(colorPatchBody({ colorId: "2", extendedProperties: { private: { [OWN_MARK]: "2" } } }), {
    colorId: "2",
    extendedProperties: { private: { [OWN_MARK]: "2" } },
  });
  // "Sin color propio" on a native unconfirmed visit painted by hand, no marks of ours, no visits' color.
  const patch = panelColorPatch(marks({ colorId: "5" }), null, { imported: false, confirmed: false, ctx: ctx({ eventColorId: null }), confirmedColorId: "3" });
  assert.deepEqual(colorPatchBody(patch!), { colorId: null });
});
