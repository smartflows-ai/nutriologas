// tests/visit-own-color-core.test.ts
// "Color" in the visit panel (plan color-de-cita v3): what the route checks and writes. I/O is injected: no database,
// no Google.
import { test } from "node:test";
import assert from "node:assert/strict";
import { colorChoiceInput, setOwnColorCore, type OwnColorDeps, type OwnColorVisit } from "../src/lib/visit-own-color-core";
import { CONFIRMED_MARK, ORIGINAL_MARK, OWN_MARK, type ColorPatch } from "../src/lib/visit-own-color";

const NOW = new Date("2026-12-20T15:00:00Z");
const visit = (over: Partial<OwnColorVisit> = {}): OwnColorVisit => ({
  id: "v1",
  status: "PENDING",
  appointmentDate: new Date("2026-12-22T16:00:00Z"),
  externalProvider: "GOOGLE",
  externalEventId: "ev1",
  bookingChannel: "PANEL",
  customerConfirmedAt: null,
  ...over,
});

function deps(over: Partial<OwnColorDeps> & { event?: unknown; row?: OwnColorVisit | null } = {}) {
  const writes: ColorPatch[] = [];
  const logs: string[] = [];
  const d: OwnColorDeps = {
    visit: async () => ("row" in over ? over.row ?? null : visit()),
    settings: async () => ({
      colors: { cancel: { mode: "keep", colorId: "11" }, eventColorId: "7", confirmedColorId: "3" },
      handColors: false,
      brandHex: null,
    }),
    googleToken: async () => "token",
    readEvent: async () => ("event" in over ? over.event : { id: "ev1", status: "confirmed", colorId: "7" }),
    writeColor: async (_token, _id, patch) => {
      writes.push(patch);
    },
    log: (m) => logs.push(m),
    ...over,
  };
  return { d, writes, logs };
}

test("the body: one of Google's colors, or null for 'Sin color propio'; anything else is refused", () => {
  assert.deepEqual(colorChoiceInput({ colorId: "5" }), { ok: true, colorId: "5" });
  assert.deepEqual(colorChoiceInput({ colorId: null }), { ok: true, colorId: null });
  for (const bad of [{}, null, { colorId: "12" }, { colorId: 5 }, { colorId: "" }, "5"]) assert.deepEqual(colorChoiceInput(bad), { ok: false });
});

test("a visit of another business, or deleted, is not found (the read filters tenant and deletedAt)", async () => {
  const { d, writes } = deps({ row: null });
  assert.deepEqual(await setOwnColorCore(d, "t1", "v1", "5", NOW), { ok: false, code: "appointment_not_found", status: 404 });
  assert.equal(writes.length, 0);
});

test("only an active visit still to come with a Google event can be painted; Outlook too is refused", async () => {
  for (const row of [
    visit({ status: "CANCELLED" }),
    visit({ status: "COMPLETED" }),
    visit({ appointmentDate: new Date("2026-12-20T14:00:00Z") }),
    visit({ externalProvider: "MICROSOFT" }),
    visit({ externalEventId: null }),
  ]) {
    const { d, writes } = deps({ row });
    assert.deepEqual(await setOwnColorCore(d, "t1", "v1", "5", NOW), { ok: false, code: "calendar_color_not_allowed", status: 409 });
    assert.equal(writes.length, 0);
  }
});

test("the cancel color and the confirmed color are refused (owner P4)", async () => {
  for (const color of ["11", "3"]) {
    const { d, writes } = deps();
    assert.deepEqual(await setOwnColorCore(d, "t1", "v1", color, NOW), { ok: false, code: "calendar_color_invalid", status: 400 });
    assert.equal(writes.length, 0);
  }
});

test("an event gone or cancelled in Google: told, nothing created or written", async () => {
  for (const event of [null, { id: "ev1", status: "cancelled", colorId: "7" }]) {
    const { d, writes } = deps({ event });
    assert.deepEqual(await setOwnColorCore(d, "t1", "v1", "5", NOW), { ok: false, code: "calendar_color_gone", status: 409 });
    assert.equal(writes.length, 0);
  }
});

test("Google cannot be read or written, or no key: the screen says it failed", async () => {
  const noToken = deps({ googleToken: async () => null });
  assert.deepEqual(await setOwnColorCore(noToken.d, "t1", "v1", "5", NOW), { ok: false, code: "calendar_color_failed", status: 502 });
  const unread = deps({ readEvent: async () => { throw new Error("500"); } });
  assert.deepEqual(await setOwnColorCore(unread.d, "t1", "v1", "5", NOW), { ok: false, code: "calendar_color_failed", status: 502 });
  const unwritten = deps({ writeColor: async () => { throw new Error("403"); } });
  assert.deepEqual(await setOwnColorCore(unwritten.d, "t1", "v1", "5", NOW), { ok: false, code: "calendar_color_failed", status: 502 });
  // The refusal is logged with the event's type and whether it had a color, never its title, guests or id.
  assert.deepEqual(unwritten.logs[0], "[calendar-color] Write refused; eventType=unknown, hadColor=true");
  assert.equal(unwritten.logs.length, 2);
  assert.doesNotMatch(unwritten.logs.join(" "), /ev1/);
});

test("painting writes the color with its mark and answers the new view", async () => {
  const { d, writes } = deps({ event: { id: "ev1", status: "confirmed", colorId: "3", extendedProperties: { private: { [CONFIRMED_MARK]: "3" } } }, row: visit({ status: "CONFIRMED", customerConfirmedAt: new Date("2026-12-19T10:00:00Z") }) });
  const out = await setOwnColorCore(d, "t1", "v1", "5", NOW);
  assert.deepEqual(writes, [{ colorId: "5", extendedProperties: { private: { [OWN_MARK]: "5", [CONFIRMED_MARK]: null } } }]);
  assert.equal(out.ok && out.calendarColor.colorId, "5");
  assert.equal(out.ok && out.calendarColor.by, "panel");
  assert.equal(out.ok && out.calendarColor.choices.includes("11"), false);
});

test("an imported visit's first paint keeps the color its event had", async () => {
  const { d, writes } = deps({ row: visit({ bookingChannel: "IMPORT" }), event: { id: "ev1", status: "confirmed", colorId: "4" } });
  await setOwnColorCore(d, "t1", "v1", "2", NOW);
  assert.equal(writes[0].extendedProperties.private[ORIGINAL_MARK], "4");
});

test("'Sin color propio' on a native visit goes back to the visits' color; nothing to write answers the same view", async () => {
  const { d, writes } = deps({ event: { id: "ev1", status: "confirmed", colorId: "5", extendedProperties: { private: { [OWN_MARK]: "5" } } } });
  const out = await setOwnColorCore(d, "t1", "v1", null, NOW);
  assert.equal(writes[0].colorId, "7");
  assert.equal(out.ok && out.calendarColor.colorId, null);
  const same = deps();
  const again = await setOwnColorCore(same.d, "t1", "v1", null, NOW);
  assert.equal(same.writes.length, 0);
  assert.equal(again.ok, true);
});

test("'Sin color propio': confirmed means the patient confirmed, never the status alone (arch fix 1)", async () => {
  const painted = { id: "ev1", status: "confirmed", colorId: "5", extendedProperties: { private: { [OWN_MARK]: "5" } } };
  // The bot books with status CONFIRMED and no customerConfirmedAt: the card says "Agendada", so the visits' color.
  const bot = deps({ event: painted, row: visit({ status: "CONFIRMED", customerConfirmedAt: null }) });
  await setOwnColorCore(bot.d, "t1", "v1", null, NOW);
  assert.equal(bot.writes[0].colorId, "7");
  // No confirmed mark to remove, and none written (never a null for a mark the event lacks).
  assert.equal(CONFIRMED_MARK in bot.writes[0].extendedProperties.private, false);
  // Confirmed by the patient, whatever the status says: the confirmed color.
  const confirmed = deps({ event: painted, row: visit({ status: "PENDING", customerConfirmedAt: new Date("2026-12-19T10:00:00Z") }) });
  await setOwnColorCore(confirmed.d, "t1", "v1", null, NOW);
  assert.equal(confirmed.writes[0].colorId, "3");
  assert.equal(confirmed.writes[0].extendedProperties.private[CONFIRMED_MARK], "3");
});
