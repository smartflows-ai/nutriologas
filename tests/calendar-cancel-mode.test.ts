// tests/calendar-cancel-mode.test.ts
// The business's setting for a cancelled visit's calendar event (plan importadas-mover-google, P12): delete it (the
// start, as today) or keep it with one of three Google colors. Stored in the Google connection's metadata, no SQL.
// Run with: npx tsx --test tests/calendar-cancel-mode.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  CANCEL_COLOR_IDS,
  cancelColorClash,
  cancelColorChoices,
  cancelSettingInput,
  cancelSettingOf,
  cancelSettingsAccess,
  previewWindow,
  withCancelSetting,
} from "../src/lib/calendar-cancel-mode";

test("no setting stored: delete, as today", () => {
  assert.deepEqual(cancelSettingOf(null), { mode: "delete" });
  assert.deepEqual(cancelSettingOf({}), { mode: "delete" });
  assert.deepEqual(cancelSettingOf("text"), { mode: "delete" });
});

test("keep with one of the three colors is read back", () => {
  assert.deepEqual(cancelSettingOf({ cancelEventMode: "keep", cancelColorId: "6" }), { mode: "keep", colorId: "6" });
});

test("an unknown mode or a color outside the three falls back to delete", () => {
  assert.deepEqual(cancelSettingOf({ cancelEventMode: "paint", cancelColorId: "11" }), { mode: "delete" });
  assert.deepEqual(cancelSettingOf({ cancelEventMode: "keep", cancelColorId: "3" }), { mode: "delete" });
  assert.deepEqual(cancelSettingOf({ cancelEventMode: "keep" }), { mode: "delete" });
});

test("the three colors are tomato, graphite and tangerine", () => {
  assert.deepEqual([...CANCEL_COLOR_IDS], ["11", "8", "6"]);
});

test("the color the business uses for confirmed visits is not offered", () => {
  assert.deepEqual(cancelColorChoices("11"), ["8", "6"]);
  assert.deepEqual(cancelColorChoices("2"), ["11", "8", "6"]);
  assert.deepEqual(cancelColorChoices(null), ["11", "8", "6"]);
});

test("a clash: keep mode whose color is now the confirmed color", () => {
  assert.equal(cancelColorClash({ mode: "keep", colorId: "6" }, "6"), true);
  assert.equal(cancelColorClash({ mode: "keep", colorId: "6" }, "11"), false);
  assert.equal(cancelColorClash({ mode: "delete" }, "6"), false);
});

test("input: delete, or keep with an offered color", () => {
  assert.deepEqual(cancelSettingInput({ mode: "delete" }, "11"), { ok: true, setting: { mode: "delete" } });
  assert.deepEqual(cancelSettingInput({ mode: "keep", colorId: "8" }, "11"), { ok: true, setting: { mode: "keep", colorId: "8" } });
});

test("input: a color outside the three, the confirmed color, or a bad mode is refused", () => {
  assert.deepEqual(cancelSettingInput({ mode: "keep", colorId: "3" }, "11"), { ok: false, error: "invalid_color" });
  assert.deepEqual(cancelSettingInput({ mode: "keep", colorId: "11" }, "11"), { ok: false, error: "confirmed_color" });
  assert.deepEqual(cancelSettingInput({ mode: "keep" }, "11"), { ok: false, error: "invalid_color" });
  assert.deepEqual(cancelSettingInput({ mode: "paint" }, "11"), { ok: false, error: "invalid_mode" });
  assert.deepEqual(cancelSettingInput(null, "11"), { ok: false, error: "invalid_mode" });
});

test("saving keeps every other key of the connection's metadata and stamps the change", () => {
  const now = new Date("2026-12-19T12:00:00.000Z");
  const before = { qrIssuedAt: "x", cancelColorId: "11", cancelEventMode: "keep" };
  const kept = withCancelSetting(before, { mode: "keep", colorId: "6" }, now);
  assert.deepEqual(kept, { qrIssuedAt: "x", cancelEventMode: "keep", cancelColorId: "6", cancelEventModeAt: now.toISOString() });
  const deleted = withCancelSetting(before, { mode: "delete" }, now);
  assert.deepEqual(deleted, { qrIssuedAt: "x", cancelEventMode: "delete", cancelEventModeAt: now.toISOString() });
  assert.deepEqual(before, { qrIssuedAt: "x", cancelColorId: "11", cancelEventMode: "keep" }, "the input is not changed");
});

test("only the business's admin reads or changes the setting", () => {
  assert.deepEqual(cancelSettingsAccess(null), { ok: false, status: 401 });
  assert.deepEqual(cancelSettingsAccess({ user: { role: "STAFF", tenantId: "t1" } }), { ok: false, status: 403 });
  assert.deepEqual(cancelSettingsAccess({ user: { role: "ADMIN", tenantId: "" } }), { ok: false, status: 401 });
  assert.deepEqual(cancelSettingsAccess({ user: { role: "ADMIN", tenantId: "t1" } }), { ok: true, tenantId: "t1" });
});

test("the count covers today to four weeks ahead", () => {
  const now = new Date("2026-12-19T15:00:00.000Z");
  const { timeMin, timeMax } = previewWindow(now);
  assert.equal(timeMin, "2026-12-19T15:00:00.000Z");
  assert.equal(timeMax, "2027-01-16T15:00:00.000Z");
});
