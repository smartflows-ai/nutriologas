// tests/calendar-cancel-sync.test.ts
// Cancel and reopen against fake Google and database calls (plan importadas-mover-google, P12; owner, 2026-12-19).
// Run with: npx tsx --test tests/calendar-cancel-sync.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  cancelCalendarEventCore,
  reopenCalendarEventCore,
  type CancelSyncDeps,
  type CancelVisit,
} from "../src/lib/calendar-cancel-sync-core";
import type { CancelSetting } from "../src/lib/calendar-cancel-mode";

const NATIVE: CancelVisit = { id: "v1", externalProvider: "GOOGLE", externalEventId: "e1", bookingChannel: "WHATSAPP" };
const IMPORTED: CancelVisit = { ...NATIVE, bookingChannel: "IMPORT" };
const KEEP: CancelSetting = { mode: "keep", colorId: "6" };
const DELETE: CancelSetting = { mode: "delete" };
const PATIENT = "paciente@example.test";

function fakes(
  setting: CancelSetting,
  event: any | null = { colorId: "2", attendees: [{ email: PATIENT }] },
  fail = false,
  eventColor: string | null = null,
) {
  const calls: string[] = [];
  const deps: CancelSyncDeps = {
    setting: async () => setting,
    eventColor: async () => eventColor,
    googleToken: async () => "tok",
    readEvent: async () => {
      if (fail) throw new Error("503");
      return event;
    },
    patchEvent: async (_t, id, patch, sendUpdates) => void calls.push(`patch ${id} ${sendUpdates} ${JSON.stringify(patch)}`),
    deleteGoogleEvent: async (_t, id, sendUpdates) => {
      if (fail) throw new Error("503");
      calls.push(`delete ${id} ${sendUpdates}`);
    },
    deleteNativeEvent: async (_t, v) => {
      calls.push(`native-delete ${v.externalEventId}`);
      return !fail;
    },
    clearLink: async (_t, id) => void calls.push(`clear ${id}`),
    patientEmail: async () => PATIENT,
    log: () => calls.push("log"),
  };
  return { deps, calls };
}

test("delete mode, native: today's removal, then the link is cleared", async () => {
  const { deps, calls } = fakes(DELETE);
  await cancelCalendarEventCore(deps, "t1", NATIVE, "CANCELLED");
  assert.deepEqual(calls, ["native-delete e1", "clear v1"]);
});

test("delete mode, imported: deleted with sendUpdates=none, then the link is cleared", async () => {
  const { deps, calls } = fakes(DELETE);
  await cancelCalendarEventCore(deps, "t1", IMPORTED, "CANCELLED");
  assert.deepEqual(calls, ["delete e1 none", "clear v1"]);
});

test("a failed imported delete keeps the link (its hour is free by the cancelled-state rule)", async () => {
  const { deps, calls } = fakes(DELETE, null, true);
  await cancelCalendarEventCore(deps, "t1", IMPORTED, "CANCELLED");
  assert.deepEqual(calls, ["log"]);
});

test("keep mode, native: painted and the patient leaves the guests, telling them; the link stays", async () => {
  const { deps, calls } = fakes(KEEP);
  await cancelCalendarEventCore(deps, "t1", NATIVE, "CANCELLED");
  assert.equal(calls.length, 1);
  assert.match(calls[0], /^patch e1 all /);
  assert.match(calls[0], /"colorId":"6"/);
  assert.match(calls[0], /"attendees":\[\]/);
});

test("keep mode, imported: painted quietly and every guest of the business is kept", async () => {
  const { deps, calls } = fakes(KEEP);
  await cancelCalendarEventCore(deps, "t1", IMPORTED, "CANCELLED");
  assert.equal(calls.length, 1);
  assert.match(calls[0], /^patch e1 none /);
  assert.doesNotMatch(calls[0], /attendees/);
});

test("keep mode: an event already gone clears the link", async () => {
  const { deps, calls } = fakes(KEEP, null);
  await cancelCalendarEventCore(deps, "t1", NATIVE, "CANCELLED");
  assert.deepEqual(calls, ["clear v1"]);
});

test("no-show: imported untouched in delete mode, nothing touched in keep mode", async () => {
  for (const [setting, visit] of [[DELETE, IMPORTED], [KEEP, NATIVE], [KEEP, IMPORTED]] as const) {
    const { deps, calls } = fakes(setting);
    await cancelCalendarEventCore(deps, "t1", visit, "NO_SHOW");
    assert.deepEqual(calls, []);
  }
});

const painted = { colorId: "6", attendees: [], extendedProperties: { private: { naCancelledColor: "6", naColorBefore: "2" } } };

test("reopen, native and painted: color back and the patient invited again", async () => {
  const { deps, calls } = fakes(KEEP, painted);
  assert.equal(await reopenCalendarEventCore(deps, "t1", NATIVE), "restored");
  assert.match(calls[0], /^patch e1 all /);
  assert.match(calls[0], /"colorId":"2"/);
  assert.match(calls[0], new RegExp(`"email":"${PATIENT}"`));
});

test("reopen with a visits' color chosen: the event takes that color (plan §C)", async () => {
  const { deps, calls } = fakes(KEEP, painted, false, "7");
  assert.equal(await reopenCalendarEventCore(deps, "t1", NATIVE), "restored");
  assert.match(calls[0], /"colorId":"7"/);
});

test("reopen, imported and painted: color back quietly, no guest added", async () => {
  const { deps, calls } = fakes(KEEP, painted);
  assert.equal(await reopenCalendarEventCore(deps, "t1", IMPORTED), "restored");
  assert.match(calls[0], /^patch e1 none /);
  assert.doesNotMatch(calls[0], /attendees/);
});

test("reopen, imported whose event is gone: the link is cleared (no event in your calendar)", async () => {
  const { deps, calls } = fakes(DELETE, null);
  assert.equal(await reopenCalendarEventCore(deps, "t1", IMPORTED), "gone");
  assert.deepEqual(calls, ["clear v1"]);
});

test("reopen: an unpainted event, no link, or a failed read", async () => {
  assert.equal(await reopenCalendarEventCore(fakes(KEEP, { colorId: "2" }).deps, "t1", NATIVE), "unmarked");
  assert.equal(await reopenCalendarEventCore(fakes(KEEP).deps, "t1", { ...NATIVE, externalEventId: null }), "none");
  assert.equal(await reopenCalendarEventCore(fakes(KEEP, null, true).deps, "t1", NATIVE), "failed");
});
