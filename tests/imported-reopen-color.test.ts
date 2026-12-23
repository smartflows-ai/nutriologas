// tests/imported-reopen-color.test.ts
// Plan colores-cita-espejo v1.1, part A (#255): reopening an IMPORTED visit whose event the app painted gives back the
// color it had (`naColorOriginal`), or no color when that color is now the cancel color (the hour must not be freed,
// rule of #225). The confirmed paint is then set again from the facts by `syncVisitColor`. Fake Google, no network.
// Run with: npx tsx --test tests/imported-reopen-color.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { reopenCalendarEventCore, type CancelSyncDeps, type CancelVisit } from "../src/lib/calendar-cancel-sync-core";
import type { CancelSetting } from "../src/lib/calendar-cancel-mode";
import { reopenBeforeOf, type ColorContext, type ColorMarks } from "../src/lib/visit-own-color";

const NATIVE: CancelVisit = { id: "v1", externalProvider: "GOOGLE", externalEventId: "e1", bookingChannel: "WHATSAPP" };
const IMPORTED: CancelVisit = { ...NATIVE, bookingChannel: "IMPORT" };

function run(visit: CancelVisit, event: any, over: { eventColor?: string | null; cancelColor?: string | null; paintImported?: boolean } = {}) {
  const patches: any[] = [];
  const deps: CancelSyncDeps = {
    setting: async () => (over.cancelColor === null ? { mode: "delete" } : ({ mode: "keep", colorId: over.cancelColor ?? "6" } as CancelSetting)),
    eventColor: async () => over.eventColor ?? null,
    paintImported: async () => over.paintImported ?? false,
    googleToken: async () => "tok",
    readEvent: async () => event,
    patchEvent: async (_t, _id, patch, sendUpdates) => void patches.push({ patch, sendUpdates }),
    deleteGoogleEvent: async () => undefined,
    deleteNativeEvent: async () => true,
    clearLink: async () => undefined,
    patientEmail: async () => null,
    log: () => undefined,
  };
  return { deps, patches };
}

// Flamingo "4" it had, our confirmed "10", then the cancel paint "6" over it.
const cancelled = (original: string, before = "10") => ({
  colorId: "6",
  attendees: [],
  extendedProperties: { private: { naCancelledColor: "6", naColorBefore: before, naConfirmedColor: "10", naColorOriginal: original } },
});

test("switch on: reopening gives the visits' color, keeps the color it had saved and clears the confirmed paint, quietly", async () => {
  const { deps, patches } = run(IMPORTED, cancelled("4"), { eventColor: "9", paintImported: true });
  assert.equal(await reopenCalendarEventCore(deps, "t1", IMPORTED), "restored");
  assert.equal(patches[0].sendUpdates, "none");
  assert.equal(patches[0].patch.colorId, "9");
  assert.deepEqual(patches[0].patch.extendedProperties.private, {
    naCancelledColor: null,
    naColorBefore: null,
    naConfirmedColor: null,
    naRestColor: "9",
  });
});

test("switch on but no visits' color chosen (\"Sin color\"): the color it had comes back and our marks go", async () => {
  const { deps, patches } = run(IMPORTED, cancelled("4"), { eventColor: null, paintImported: true });
  await reopenCalendarEventCore(deps, "t1", IMPORTED);
  assert.equal(patches[0].patch.colorId, "4");
  assert.deepEqual(patches[0].patch.extendedProperties.private, {
    naCancelledColor: null,
    naColorBefore: null,
    naConfirmedColor: null,
    naColorOriginal: null,
  });
});

test("switch off: reopening gives back the color it had and clears our paint marks, quietly", async () => {
  const { deps, patches } = run(IMPORTED, cancelled("4"), { eventColor: "9", paintImported: false });
  assert.equal(await reopenCalendarEventCore(deps, "t1", IMPORTED), "restored");
  assert.equal(patches[0].sendUpdates, "none");
  assert.equal(patches[0].patch.colorId, "4");
  assert.deepEqual(patches[0].patch.extendedProperties.private, {
    naCancelledColor: null,
    naColorBefore: null,
    naConfirmedColor: null,
    naColorOriginal: null,
  });
});

test("it had no color (switch off, or \"Sin color\"): reopening leaves it with no color", async () => {
  const off = run(IMPORTED, cancelled("none"), { eventColor: "9", paintImported: false });
  await reopenCalendarEventCore(off.deps, "t1", IMPORTED);
  assert.equal(off.patches[0].patch.colorId, null);
  const none = run(IMPORTED, cancelled("none"), { eventColor: null, paintImported: true });
  await reopenCalendarEventCore(none.deps, "t1", IMPORTED);
  assert.equal(none.patches[0].patch.colorId, null);
});

test("the color it had is today's cancel color: no color (the hour is not freed)", async () => {
  const off = run(IMPORTED, cancelled("6"), { paintImported: false });
  await reopenCalendarEventCore(off.deps, "t1", IMPORTED);
  assert.equal(off.patches[0].patch.colorId, null);
  const none = run(IMPORTED, cancelled("6"), { eventColor: null, paintImported: true });
  await reopenCalendarEventCore(none.deps, "t1", IMPORTED);
  assert.equal(none.patches[0].patch.colorId, null);
});

test("an imported event the app never painted reopens as before (the visits' color)", async () => {
  const { deps, patches } = run(IMPORTED, { colorId: "6", attendees: [], extendedProperties: { private: { naCancelledColor: "6", naColorBefore: "2" } } }, { eventColor: "7" });
  await reopenCalendarEventCore(deps, "t1", IMPORTED);
  assert.equal(patches[0].patch.colorId, "7");
});

test("a color chosen in the panel still comes back as its own color", async () => {
  const event = { colorId: "6", attendees: [], extendedProperties: { private: { naCancelledColor: "6", naColorBefore: "5", naOwnColor: "5", naColorOriginal: "4" } } };
  const { deps, patches } = run(IMPORTED, event);
  await reopenCalendarEventCore(deps, "t1", IMPORTED);
  assert.equal(patches[0].patch.colorId, "5");
});

test("a native event is never read as imported: its own marks decide as before", async () => {
  const { deps, patches } = run(NATIVE, cancelled("4"), { eventColor: "9" });
  await reopenCalendarEventCore(deps, "t1", NATIVE);
  assert.equal(patches[0].patch.colorId, "9");
});

test("reopenBeforeOf: \"original\" or \"rest\" only for an imported event that carries the saved color", () => {
  const ctx: ColorContext = { cancelColorId: "6", eventColorId: "9", handColors: false };
  const marks = (over: Partial<ColorMarks>): ColorMarks => ({ colorId: "6", own: null, rest: null, confirmed: "10", cancelled: "6", before: "10", original: "4", ...over });
  assert.equal(reopenBeforeOf(marks({}), ctx, true), "original");
  assert.equal(reopenBeforeOf(marks({}), ctx, true, true), "rest");
  assert.equal(reopenBeforeOf(marks({}), { ...ctx, eventColorId: null }, true, true), "original");
  assert.equal(reopenBeforeOf(marks({}), ctx, false), "default");
  assert.equal(reopenBeforeOf(marks({ original: null }), ctx, true, true), "default");
});
