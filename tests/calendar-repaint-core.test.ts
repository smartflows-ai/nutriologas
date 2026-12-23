// tests/calendar-repaint-core.test.ts
// Plan colores-cita-espejo, part B (#255): the one-time brush "Pintar mis citas por venir". It counts without writing, then
// paints each upcoming active visit of the business with the color of its state, one by one. I/O is injected: no Google,
// no database. Run with: npx tsx --test tests/calendar-repaint-core.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { countRepaintCore, runRepaintCore, MAX_REPAINT_PER_RUN, type RepaintDeps, type RepaintVisit } from "../src/lib/calendar-repaint-core";
import { applyColorPatch, colorMarksOf, type ColorPatch } from "../src/lib/visit-own-color";
import type { CalendarColors } from "../src/lib/calendar-event-color";

const NOW = new Date("2026-12-23T15:00:00.000Z");
const COLORS: CalendarColors = { cancel: { mode: "keep", colorId: "11" }, eventColorId: "9", confirmedColorId: "10" };
const FUTURE = new Date("2026-12-28T16:00:00.000Z");

let seq = 0;
const visit = (over: Partial<RepaintVisit> = {}): RepaintVisit => {
  seq += 1;
  return {
    id: `v${seq}`,
    status: "PENDING",
    appointmentDate: FUTURE,
    externalProvider: "GOOGLE",
    externalEventId: `e${seq}`,
    bookingChannel: "WHATSAPP",
    customerConfirmedAt: null,
    ...over,
  };
};
const confirmedVisit = (over: Partial<RepaintVisit> = {}) => visit({ status: "CONFIRMED", customerConfirmedAt: new Date("2026-12-22T10:00:00.000Z"), ...over });
const timed = { start: { dateTime: "2026-12-28T16:00:00Z" } };

function rig(visits: RepaintVisit[], events: Record<string, any | null>, over: { paintImported?: boolean; handColors?: boolean; token?: string | null; failOn?: string[] } = {}) {
  const store: Record<string, any | null> = { ...events };
  const log = { tenants: [] as string[], reads: [] as string[], writes: [] as string[], pauses: 0 };
  const deps: RepaintDeps = {
    visits: async (tenantId) => {
      log.tenants.push(tenantId);
      return visits;
    },
    settings: async () => ({ colors: COLORS, handColors: over.handColors ?? false, paintImported: over.paintImported ?? true, brandHex: "#336699" }),
    googleToken: async () => (over.token === undefined ? "tok" : over.token),
    readEvent: async (_t, eventId) => {
      log.reads.push(eventId);
      return store[eventId] ?? null;
    },
    writeColor: async (_t, eventId, patch: ColorPatch) => {
      if (over.failOn?.includes(eventId)) throw new Error("Failed to color event: 500");
      log.writes.push(eventId);
      const next = applyColorPatch(colorMarksOf(store[eventId]), patch);
      const marks = Object.fromEntries(
        Object.entries({ naOwnColor: next.own, naRestColor: next.rest, naConfirmedColor: next.confirmed, naCancelledColor: next.cancelled, naColorBefore: next.before, naColorOriginal: next.original }).filter(([, v]) => v !== null),
      );
      store[eventId] = { ...store[eventId], colorId: next.colorId ?? undefined, extendedProperties: { private: marks } };
    },
    pause: async () => void (log.pauses += 1),
    log: () => undefined,
  };
  return { deps, log, store };
}

test("the count writes nothing and says how many will be painted, by state", async () => {
  const a = confirmedVisit();
  const b = visit();
  const { deps, log } = rig([a, b], { [a.externalEventId!]: { ...timed, colorId: "4" }, [b.externalEventId!]: { ...timed } });
  const count = await countRepaintCore(deps, "t1", NOW);
  assert.deepEqual(count, { total: 2, confirmed: 1, scheduled: 1, keptOwnColor: 0, importedExcluded: 0 });
  assert.equal(log.writes.length, 0);
});

test("the brush paints confirmed with the confirmed color and scheduled with the visits' color", async () => {
  const a = confirmedVisit();
  const b = visit();
  const { deps, store } = rig([a, b], { [a.externalEventId!]: { ...timed }, [b.externalEventId!]: { ...timed } });
  const result = await runRepaintCore(deps, "t1", NOW);
  assert.deepEqual(result, { painted: 2, alreadyOk: 0, skipped: 0, failed: 0 });
  assert.equal(store[a.externalEventId!].colorId, "10");
  assert.equal(store[b.externalEventId!].colorId, "9");
});

test("pressing it again repaints nothing: what is right is not rewritten", async () => {
  const a = confirmedVisit();
  const b = confirmedVisit({ bookingChannel: "IMPORT" });
  const { deps, log } = rig([a, b], { [a.externalEventId!]: { ...timed, colorId: "4" }, [b.externalEventId!]: { ...timed, colorId: "4" } });
  await runRepaintCore(deps, "t1", NOW);
  const writes = log.writes.length;
  assert.equal(writes, 2);
  assert.deepEqual(await countRepaintCore(deps, "t1", NOW), { total: 0, confirmed: 0, scheduled: 0, keptOwnColor: 0, importedExcluded: 0 });
  assert.deepEqual(await runRepaintCore(deps, "t1", NOW), { painted: 0, alreadyOk: 2, skipped: 0, failed: 0 });
  assert.equal(log.writes.length, writes);
});

test("imported visits: with the switch off they are counted apart and never read or written", async () => {
  const imported = confirmedVisit({ bookingChannel: "IMPORT" });
  const native = confirmedVisit();
  const { deps, log } = rig([imported, native], { [imported.externalEventId!]: { ...timed, colorId: "4" }, [native.externalEventId!]: { ...timed } }, { paintImported: false });
  assert.deepEqual(await countRepaintCore(deps, "t1", NOW), { total: 1, confirmed: 1, scheduled: 0, keptOwnColor: 0, importedExcluded: 1 });
  await runRepaintCore(deps, "t1", NOW);
  assert.equal(log.reads.includes(imported.externalEventId!), false);
  assert.equal(log.writes.includes(imported.externalEventId!), false);
});

test("an imported visit with the switch on keeps the color it had in the same write", async () => {
  const imported = confirmedVisit({ bookingChannel: "IMPORT" });
  const { deps, store } = rig([imported], { [imported.externalEventId!]: { ...timed, colorId: "4" } });
  await runRepaintCore(deps, "t1", NOW);
  assert.equal(store[imported.externalEventId!].colorId, "10");
  assert.equal(store[imported.externalEventId!].extendedProperties.private.naColorOriginal, "4");
});

test("a color chosen in the panel is respected and counted apart", async () => {
  const a = confirmedVisit();
  const event = { ...timed, colorId: "6", extendedProperties: { private: { naOwnColor: "6" } } };
  const { deps, log } = rig([a], { [a.externalEventId!]: event });
  assert.deepEqual(await countRepaintCore(deps, "t1", NOW), { total: 0, confirmed: 0, scheduled: 0, keptOwnColor: 1, importedExcluded: 0 });
  const result = await runRepaintCore(deps, "t1", NOW);
  assert.equal(result.painted, 0);
  assert.equal(log.writes.length, 0);
});

test("skipped: an all-day event, an event gone from Google, an event cancelled in Google", async () => {
  const allDay = visit();
  const gone = visit();
  const cancelled = visit();
  const { deps, log } = rig([allDay, gone, cancelled], {
    [allDay.externalEventId!]: { start: { date: "2026-12-28" }, colorId: "4" },
    [gone.externalEventId!]: null,
    [cancelled.externalEventId!]: { ...timed, status: "cancelled" },
  });
  assert.deepEqual(await runRepaintCore(deps, "t1", NOW), { painted: 0, alreadyOk: 0, skipped: 3, failed: 0 });
  assert.equal(log.writes.length, 0);
});

test("never considered: past visits, cancelled or done visits, Outlook, visits with no event", async () => {
  const past = visit({ appointmentDate: new Date("2026-12-20T16:00:00.000Z") });
  const cancelled = visit({ status: "CANCELLED" });
  const outlook = visit({ externalProvider: "MICROSOFT" });
  const noEvent = visit({ externalEventId: null });
  const { deps, log } = rig([past, cancelled, outlook, noEvent], {});
  assert.deepEqual(await runRepaintCore(deps, "t1", NOW), { painted: 0, alreadyOk: 0, skipped: 0, failed: 0 });
  assert.equal(log.reads.length, 0);
});

test("a failure is counted and the rest goes on", async () => {
  const a = confirmedVisit();
  const b = confirmedVisit();
  const c = confirmedVisit();
  const { deps, store } = rig([a, b, c], { [a.externalEventId!]: { ...timed }, [b.externalEventId!]: { ...timed }, [c.externalEventId!]: { ...timed } }, { failOn: [b.externalEventId!] });
  assert.deepEqual(await runRepaintCore(deps, "t1", NOW), { painted: 2, alreadyOk: 0, skipped: 0, failed: 1 });
  assert.equal(store[c.externalEventId!].colorId, "10");
});

test("a failed read counts as failed, not as painted", async () => {
  const a = confirmedVisit();
  const { deps } = rig([a], {});
  const result = await runRepaintCore({ ...deps, readEvent: async () => { throw new Error("503"); } }, "t1", NOW);
  assert.deepEqual(result, { painted: 0, alreadyOk: 0, skipped: 0, failed: 1 });
});

test("one by one with a pause between writes, and at most a fixed number per press", async () => {
  const many = Array.from({ length: MAX_REPAINT_PER_RUN + 5 }, () => confirmedVisit());
  const events = Object.fromEntries(many.map((v) => [v.externalEventId!, { ...timed }]));
  const { deps, log } = rig(many, events);
  const result = await runRepaintCore(deps, "t1", NOW);
  assert.equal(result.painted, MAX_REPAINT_PER_RUN);
  assert.equal(log.pauses, MAX_REPAINT_PER_RUN);
});

test("only the session's business: every lookup carries the tenant given, and the visits are asked for that tenant", async () => {
  const { deps, log } = rig([], {});
  await countRepaintCore(deps, "tenant-A", NOW);
  await runRepaintCore(deps, "tenant-A", NOW);
  assert.deepEqual(Array.from(new Set(log.tenants)), ["tenant-A"]);
});

test("no Google key: nothing is read or written", async () => {
  const a = confirmedVisit();
  const { deps, log } = rig([a], { [a.externalEventId!]: { ...timed } }, { token: null });
  await assert.rejects(runRepaintCore(deps, "t1", NOW), /calendar_repaint_google_required/);
  assert.equal(log.reads.length + log.writes.length, 0);
});
