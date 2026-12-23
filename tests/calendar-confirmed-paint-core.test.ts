// tests/calendar-confirmed-paint-core.test.ts
// Plan colores-cita-espejo, part A (#255): what confirming or ending a confirmation does to the Google event, imported
// visits included. I/O is injected: no network, no database.
// Run with: npx tsx --test tests/calendar-confirmed-paint-core.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { paintConfirmedCore, type ConfirmedPaintDeps } from "../src/lib/calendar-confirmed-paint-core";
import type { CalendarColors } from "../src/lib/calendar-event-color";
import type { ColorPatch } from "../src/lib/visit-own-color";

const COLORS: CalendarColors = { cancel: { mode: "keep", colorId: "11" }, eventColorId: "9", confirmedColorId: "10" };
const IMPORTED = { externalProvider: "GOOGLE" as const, externalEventId: "evt-1", bookingChannel: "IMPORT" };
const NATIVE = { externalProvider: "GOOGLE" as const, externalEventId: "evt-2", bookingChannel: "WHATSAPP" };
const MARK = { primaryColor: "#336699" };

function fakeDeps(event: any | null, over: { paintImported?: boolean; handColors?: boolean; token?: string | null } = {}) {
  const calls = { tokens: [] as string[], settings: [] as string[], reads: [] as string[], writes: [] as { eventId: string; patch: ColorPatch }[] };
  const deps: ConfirmedPaintDeps = {
    settings: async (tenantId) => {
      calls.settings.push(tenantId);
      return { colors: COLORS, handColors: over.handColors ?? false, paintImported: over.paintImported ?? true };
    },
    googleToken: async (tenantId) => {
      calls.tokens.push(tenantId);
      return over.token === undefined ? "tok" : over.token;
    },
    readEvent: async (_token, eventId) => {
      calls.reads.push(eventId);
      return event;
    },
    writeColor: async (_token, eventId, patch) => {
      calls.writes.push({ eventId, patch });
    },
  };
  return { deps, calls };
}

const flamingo = { colorId: "4" };
const painted = { colorId: "10", extendedProperties: { private: { naConfirmedColor: "10", naColorOriginal: "4" } } };

test("imported, switch on, confirmed: the confirmed color is written and the color it had is kept", async () => {
  const { deps, calls } = fakeDeps(flamingo);
  await paintConfirmedCore(deps, "t1", IMPORTED, { confirmed: true, ...MARK });
  assert.equal(calls.writes.length, 1);
  assert.equal(calls.writes[0].eventId, "evt-1");
  assert.equal(calls.writes[0].patch.colorId, "10");
  assert.equal(calls.writes[0].patch.extendedProperties.private.naColorOriginal, "4");
});

test("imported, switch off, confirmed: Google is not even read (as today)", async () => {
  const { deps, calls } = fakeDeps(flamingo, { paintImported: false });
  await paintConfirmedCore(deps, "t1", IMPORTED, { confirmed: true, ...MARK });
  assert.deepEqual([calls.tokens.length, calls.reads.length, calls.writes.length], [0, 0, 0]);
});

test("the confirmation ends (a move or a reopen), switch on: the visits' color, in the same step as the move's follow-up", async () => {
  const { deps, calls } = fakeDeps(painted);
  await paintConfirmedCore(deps, "t1", IMPORTED, { confirmed: false, ...MARK });
  assert.equal(calls.writes[0].patch.colorId, "9");
  assert.equal("naColorOriginal" in calls.writes[0].patch.extendedProperties.private, false);
});

test("switch turned off after painting: the app still takes its own paint away", async () => {
  const { deps, calls } = fakeDeps(painted, { paintImported: false });
  await paintConfirmedCore(deps, "t1", IMPORTED, { confirmed: false, ...MARK });
  assert.equal(calls.writes.length, 1);
  assert.equal(calls.writes[0].patch.colorId, "4");
});

test("a color chosen in the panel wins over the confirmed paint", async () => {
  const { deps, calls } = fakeDeps({ colorId: "6", extendedProperties: { private: { naOwnColor: "6" } } });
  await paintConfirmedCore(deps, "t1", IMPORTED, { confirmed: true, ...MARK });
  assert.equal(calls.writes.length, 0);
});

test("a hand color is respected only with the hand-colors switch on", async () => {
  const on = fakeDeps(flamingo, { handColors: true });
  await paintConfirmedCore(on.deps, "t1", IMPORTED, { confirmed: true, ...MARK });
  assert.equal(on.calls.writes.length, 0);
  const off = fakeDeps(flamingo, { handColors: false });
  await paintConfirmedCore(off.deps, "t1", IMPORTED, { confirmed: true, ...MARK });
  assert.equal(off.calls.writes.length, 1);
});

test("an Outlook event, or a visit with no event: nothing is called, imported or not", async () => {
  const outlook = fakeDeps(flamingo);
  await paintConfirmedCore(outlook.deps, "t1", { ...IMPORTED, externalProvider: "MICROSOFT" }, { confirmed: true, ...MARK });
  await paintConfirmedCore(outlook.deps, "t1", { externalProvider: null, externalEventId: null, bookingChannel: "IMPORT" }, { confirmed: true, ...MARK });
  assert.deepEqual([outlook.calls.tokens.length, outlook.calls.reads.length, outlook.calls.writes.length, outlook.calls.settings.length], [0, 0, 0, 0]);
});

test("another business's key never reaches this one: every lookup carries the tenant it was given", async () => {
  const { deps, calls } = fakeDeps(flamingo);
  await paintConfirmedCore(deps, "tenant-A", IMPORTED, { confirmed: true, ...MARK });
  assert.deepEqual(Array.from(new Set(calls.tokens.concat(calls.settings))), ["tenant-A"]);
});

test("a native visit keeps today's paint (confirm writes the confirmed color)", async () => {
  const { deps, calls } = fakeDeps(null);
  await paintConfirmedCore(deps, "t1", NATIVE, { confirmed: true, ...MARK });
  assert.equal(calls.writes.length, 0); // event gone in Google: nothing created
  const live = fakeDeps({ colorId: "9", extendedProperties: { private: { naRestColor: "9" } } });
  await paintConfirmedCore(live.deps, "t1", NATIVE, { confirmed: true, ...MARK });
  assert.equal(live.calls.writes[0].patch.colorId, "10");
  assert.equal("naColorOriginal" in live.calls.writes[0].patch.extendedProperties.private, false);
});

test("no key, or Google refusing: nothing thrown, the confirmation is never blocked", async () => {
  const noKey = fakeDeps(flamingo, { token: null });
  await paintConfirmedCore(noKey.deps, "t1", IMPORTED, { confirmed: true, ...MARK });
  assert.equal(noKey.calls.writes.length, 0);
  const { deps } = fakeDeps(flamingo);
  await paintConfirmedCore({ ...deps, writeColor: async () => { throw new Error("Failed to color event: 500"); } }, "t1", IMPORTED, { confirmed: true, ...MARK });
});
