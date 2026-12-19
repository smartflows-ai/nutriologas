// tests/calendar-cancel-paint.test.ts
// What cancelling and reopening do to the visit's Google event (plan importadas-mover-google, P3, P4 and P12, with the
// owner's answers of 2026-12-19): the action per setting and visit, the paint with our hidden marks, and the undo.
// Run with: npx tsx --test tests/calendar-cancel-paint.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { cancelActionFor } from "../src/lib/calendar-cancel-mode";
import { cancelPaintPatch, reopenPaintPatch, sendUpdatesFor } from "../src/lib/calendar-cancel-paint";

const DELETE = { mode: "delete" } as const;
const KEEP = { mode: "keep", colorId: "6" } as const;
const native = { imported: false, provider: "GOOGLE", hasEvent: true } as const;
const imported = { imported: true, provider: "GOOGLE", hasEvent: true } as const;

test("delete mode: a native event is deleted telling the guests, as today", () => {
  assert.deepEqual(cancelActionFor(DELETE, native, "CANCELLED"), { kind: "delete", sendUpdates: "all" });
});

test("delete mode: an imported event is deleted without telling the business's guests", () => {
  assert.deepEqual(cancelActionFor(DELETE, imported, "CANCELLED"), { kind: "delete", sendUpdates: "none" });
});

test("keep mode: a native event is painted and the patient leaves the guests; an imported one is painted quietly", () => {
  assert.deepEqual(cancelActionFor(KEEP, native, "CANCELLED"), { kind: "paint", colorId: "6", removePatient: true });
  assert.deepEqual(cancelActionFor(KEEP, imported, "CANCELLED"), { kind: "paint", colorId: "6", removePatient: false });
});

test("no-show stays as today: native deleted in delete mode, nothing else touched", () => {
  assert.deepEqual(cancelActionFor(DELETE, native, "NO_SHOW"), { kind: "delete", sendUpdates: "all" });
  assert.deepEqual(cancelActionFor(DELETE, imported, "NO_SHOW"), { kind: "none" });
  assert.deepEqual(cancelActionFor(KEEP, native, "NO_SHOW"), { kind: "none" });
  assert.deepEqual(cancelActionFor(KEEP, imported, "NO_SHOW"), { kind: "none" });
});

test("no event, or Outlook: as today (Outlook has no setting; its imported events are never touched)", () => {
  assert.deepEqual(cancelActionFor(KEEP, { ...native, hasEvent: false }, "CANCELLED"), { kind: "none" });
  assert.deepEqual(cancelActionFor(KEEP, { ...native, provider: "MICROSOFT" }, "CANCELLED"), { kind: "delete", sendUpdates: "all" });
  assert.deepEqual(cancelActionFor(DELETE, { ...imported, provider: "MICROSOFT" }, "CANCELLED"), { kind: "none" });
});

const plain = { colorId: null, cancelMark: null, colorBefore: null, attendees: [] };

test("paint: the chosen color, our marks and the color it had", () => {
  const patch = cancelPaintPatch({ ...plain, colorId: "2" }, "6", null);
  assert.deepEqual(patch, { colorId: "6", extendedProperties: { private: { naCancelledColor: "6", naColorBefore: "2" } } });
  assert.equal(sendUpdatesFor(patch!), "none");
});

test("paint: an event with no color of its own remembers an empty color", () => {
  assert.deepEqual(cancelPaintPatch(plain, "11", null)?.extendedProperties, { private: { naCancelledColor: "11", naColorBefore: "" } });
});

test("paint: the patient leaves the guests (by email, any case) and every other guest is kept as it is", () => {
  const attendees = [{ email: "Paciente@Example.test", responseStatus: "accepted" }, { email: "assistant@clinic.test", optional: true }];
  const patch = cancelPaintPatch({ ...plain, attendees }, "6", "paciente@example.test");
  assert.deepEqual(patch?.attendees, [{ email: "assistant@clinic.test", optional: true }]);
  assert.equal(sendUpdatesFor(patch!), "all");
});

test("paint: a patient who is not a guest changes no guest list", () => {
  const patch = cancelPaintPatch({ ...plain, attendees: [{ email: "other@clinic.test" }] }, "6", "paciente@example.test");
  assert.equal(patch?.attendees, undefined);
});

test("paint twice keeps the first remembered color, and nothing changes when it is already ours", () => {
  const painted = { colorId: "6", cancelMark: "6", colorBefore: "2", attendees: [] };
  assert.equal(cancelPaintPatch(painted, "6", null), null);
  assert.deepEqual(cancelPaintPatch(painted, "11", null)?.extendedProperties, { private: { naCancelledColor: "11", naColorBefore: "2" } });
});

test("reopen: our color goes and the remembered one comes back; the marks are cleared", () => {
  const patch = reopenPaintPatch({ colorId: "6", cancelMark: "6", colorBefore: "2", attendees: [] }, null);
  assert.deepEqual(patch, { colorId: "2", extendedProperties: { private: { naCancelledColor: null, naColorBefore: null } } });
});

test("reopen: an event that had no color of its own goes back to none", () => {
  assert.equal(reopenPaintPatch({ colorId: "6", cancelMark: "6", colorBefore: "", attendees: [] }, null)?.colorId, null);
});

test("reopen: a color changed by hand after cancelling is kept; only our marks go", () => {
  const patch = reopenPaintPatch({ colorId: "9", cancelMark: "6", colorBefore: "2", attendees: [] }, null);
  assert.deepEqual(patch, { extendedProperties: { private: { naCancelledColor: null, naColorBefore: null } } });
});

test("reopen: the patient is invited again when missing (owner, 2026-12-19)", () => {
  const patch = reopenPaintPatch({ colorId: "6", cancelMark: "6", colorBefore: "", attendees: [{ email: "x@clinic.test" }] }, "paciente@example.test");
  assert.deepEqual(patch?.attendees, [{ email: "x@clinic.test" }, { email: "paciente@example.test" }]);
  assert.equal(sendUpdatesFor(patch!), "all");
});

test("reopen: an event without our mark is not ours to undo", () => {
  assert.equal(reopenPaintPatch({ ...plain, colorId: "6" }, "paciente@example.test"), null);
});

test("reading a raw Google event: color, our marks and guests; nothing of ours on a plain one", async () => {
  const { paintStateOf } = await import("../src/lib/calendar-cancel-paint");
  assert.deepEqual(paintStateOf({}), { colorId: null, cancelMark: null, colorBefore: null, attendees: [] });
  const raw = { colorId: "6", attendees: [{ email: "a@b.test" }], extendedProperties: { private: { naCancelledColor: "6", naColorBefore: "", other: "x" } } };
  assert.deepEqual(paintStateOf(raw), { colorId: "6", cancelMark: "6", colorBefore: "", attendees: [{ email: "a@b.test" }] });
});

test("reopen with an event color: our cancel paint gives way to the chosen color (owner, §C)", () => {
  const patch = reopenPaintPatch({ colorId: "6", cancelMark: "6", colorBefore: "2", attendees: [] }, null, "7");
  assert.equal(patch?.colorId, "7");
  // No event color chosen: the color it had before, as today.
  assert.equal(reopenPaintPatch({ colorId: "6", cancelMark: "6", colorBefore: "2", attendees: [] }, null, null)?.colorId, "2");
});

test("reopen with an event color: a color painted by hand after cancelling stays", () => {
  const patch = reopenPaintPatch({ colorId: "9", cancelMark: "6", colorBefore: "2", attendees: [] }, null, "7");
  assert.equal(patch && "colorId" in patch, false);
});
