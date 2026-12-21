// tests/import-mismatch.test.ts
// Ticket #225 (owner, 2026-12-20): a Google event that no longer matches its imported visit ("No coincide con la
// cita") offers two fixes: use the calendar's time for the visit, or put the calendar back at the visit's time.
// Pure rules and the Google write with fake calls: no network, no database.
// Run with: npx tsx --test tests/import-mismatch.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calendarTimeMoveOf, mismatchFixesOf } from "../src/lib/import-mismatch";
import { restoreImportedEventCore, type ImportMoveDeps, type ImportMoveVisit } from "../src/lib/calendar-import-move";
import { calendarTimeCore, type CalendarTimeDeps, type CalendarTimeVisit } from "../src/lib/calendar-time-restore";
import { agendaCounts, IN_CALENDAR } from "../src/lib/agenda-calendar-rows";

const MIN = 60_000;
const ZONE = "America/Monterrey";
const NOW = new Date("2026-12-20T18:00:00.000Z");
const VISIT_AT = "2026-12-23T19:00:00.000Z"; // 1:00 p. m. in the business
const EVENT_AT = "2026-12-23T19:15:00.000Z"; // moved in Google to 1:15 p. m.
const endAt = (startIso: string, minutes: number) => new Date(new Date(startIso).getTime() + minutes * MIN).toISOString();

const visit = { appointmentDate: VISIT_AT, durationMinutes: 375, status: "PENDING" };
// The event's real end comes with it (importEventEnd): its durationMinutes is rounded up to 15 for the list (arch).
const event = { appointmentDate: EVENT_AT, importEventEnd: endAt(EVENT_AT, 375), importMismatch: true, onPrimary: true };
const BOTH = { useCalendarTime: true, restoreCalendar: true, useCalendarBlock: null };
const NONE = { useCalendarTime: false, restoreCalendar: false, useCalendarBlock: null };

// ── Which fixes show ──────────────────────────────────────────────────────────

test("a mismatched event of a future visit offers both fixes to someone who can edit", () => {
  assert.deepEqual(mismatchFixesOf(event, visit, true, NOW, ZONE), BOTH);
});

test("someone who cannot edit visits gets no fix", () => {
  assert.deepEqual(mismatchFixesOf(event, visit, false, NOW, ZONE), NONE);
});

test("no mismatch mark, or no linked visit: no fix", () => {
  assert.deepEqual(mismatchFixesOf({ ...event, importMismatch: false }, visit, true, NOW, ZONE), NONE);
  assert.deepEqual(mismatchFixesOf(event, null, true, NOW, ZONE), NONE);
});

test("a visit that already started gets no fix (the past is not rewritten)", () => {
  const started = { ...visit, appointmentDate: "2026-12-20T17:00:00.000Z" };
  assert.deepEqual(mismatchFixesOf(event, started, true, NOW, ZONE), NONE);
});

test("an attended or no-show visit gets no fix (the mark can reach them, arch)", () => {
  for (const status of ["COMPLETED", "NO_SHOW", "CANCELLED"]) {
    assert.deepEqual(mismatchFixesOf(event, { ...visit, status }, true, NOW, ZONE), NONE);
  }
});

test("an event moved to a time already past: only the calendar can go back, and the reason is given", () => {
  const past = { ...event, appointmentDate: "2026-12-20T17:30:00.000Z", importEventEnd: "2026-12-20T18:30:00.000Z" };
  assert.deepEqual(mismatchFixesOf(past, visit, true, NOW, ZONE), {
    useCalendarTime: false,
    restoreCalendar: true,
    useCalendarBlock: "event_past",
  });
});

test("a 10-minute event: its real length is not a visit length, so only the calendar can go back", () => {
  const short = { ...event, importEventEnd: endAt(EVENT_AT, 10) };
  assert.deepEqual(mismatchFixesOf(short, visit, true, NOW, ZONE), {
    useCalendarTime: false,
    restoreCalendar: true,
    useCalendarBlock: "length_invalid",
  });
});

test("an event that ends on another day: only the calendar can go back", () => {
  const late = { ...event, appointmentDate: "2026-12-24T04:00:00.000Z", importEventEnd: "2026-12-24T07:00:00.000Z" };
  assert.equal(mismatchFixesOf(late, visit, true, NOW, ZONE).useCalendarBlock, "crosses_day");
  assert.equal(mismatchFixesOf(late, visit, true, NOW, ZONE).restoreCalendar, true);
});

test("an event without its real end: the calendar's time is not offered", () => {
  const { importEventEnd: _drop, ...noEnd } = event;
  assert.equal(mismatchFixesOf(noEnd, visit, true, NOW, ZONE).useCalendarBlock, "length_invalid");
});

test("an all-day event: neither fix (writing a time over a date is not proven to work, arch), with the reason", () => {
  const allDay = { ...event, allDay: { start: "2026-12-23", endExclusive: "2026-12-24" } };
  assert.deepEqual(mismatchFixesOf(allDay, visit, true, NOW, ZONE), {
    useCalendarTime: false,
    restoreCalendar: false,
    useCalendarBlock: "all_day",
  });
});

test("a length that does not change is never checked: a 10-minute visit or a two-day one whose event only moved", () => {
  const short = { ...visit, durationMinutes: 10 };
  const movedShort = { ...event, importEventEnd: endAt(EVENT_AT, 10) };
  assert.deepEqual(mismatchFixesOf(movedShort, short, true, NOW, ZONE), BOTH);
  assert.deepEqual(calendarTimeMoveOf(movedShort, short)?.body, { appointmentDate: EVENT_AT });
  const long = { ...visit, durationMinutes: 2880 };
  const movedLong = { ...event, importEventEnd: endAt(EVENT_AT, 2880) };
  assert.deepEqual(mismatchFixesOf(movedLong, long, true, NOW, ZONE), BOTH);
});

test("an event on another of the business's calendars: neither fix, with the reason (the server reads only the main one)", () => {
  for (const onPrimary of [false, undefined]) {
    assert.deepEqual(mismatchFixesOf({ ...event, onPrimary }, visit, true, NOW, ZONE), {
      useCalendarTime: false,
      restoreCalendar: false,
      useCalendarBlock: "other_calendar",
    });
  }
});

// ── What "use the calendar's time" sends ──────────────────────────────────────

test("only the start changed: a move that sends only the new start", () => {
  assert.deepEqual(calendarTimeMoveOf(event, visit), {
    kind: "move",
    before: { start: VISIT_AT, minutes: 375 },
    after: { start: EVENT_AT, minutes: 375 },
    body: { appointmentDate: EVENT_AT },
  });
});

test("only the length changed: a stretch that sends only the new length (no start: no WhatsApp)", () => {
  const longer = { ...event, appointmentDate: VISIT_AT, importEventEnd: endAt(VISIT_AT, 390) };
  assert.deepEqual(calendarTimeMoveOf(longer, visit), {
    kind: "resize",
    before: { start: VISIT_AT, minutes: 375 },
    after: { start: VISIT_AT, minutes: 390 },
    body: { durationMinutes: 390 },
  });
});

test("start and length changed: a move that sends both, so the event is found already there", () => {
  const both = { ...event, importEventEnd: endAt(EVENT_AT, 60) };
  assert.deepEqual(calendarTimeMoveOf(both, visit), {
    kind: "move",
    before: { start: VISIT_AT, minutes: 375 },
    after: { start: EVENT_AT, minutes: 60 },
    body: { appointmentDate: EVENT_AT, durationMinutes: 60 },
  });
});

test("same times, or no real end: nothing to send", () => {
  assert.equal(calendarTimeMoveOf({ ...event, appointmentDate: VISIT_AT, importEventEnd: endAt(VISIT_AT, 375) }, visit), null);
  const { importEventEnd: _drop, ...noEnd } = event;
  assert.equal(calendarTimeMoveOf(noEnd, visit), null);
});

// ── "Put the calendar back": the Google write ─────────────────────────────────

const IMPORTED: ImportMoveVisit = {
  id: "v1",
  externalProvider: "GOOGLE",
  externalEventId: "e1",
  bookingChannel: "IMPORT",
  createdAt: new Date("2026-12-20T07:55:00.000Z"),
  appointmentDate: new Date(VISIT_AT),
  durationMinutes: 375,
};

function eventAt(startIso: string, minutes: number, extra: Record<string, unknown> = {}) {
  const start = new Date(startIso);
  return {
    id: "e1",
    status: "confirmed",
    updated: "2026-12-20T08:10:00.000Z", // changed in Google after the import
    start: { dateTime: start.toISOString() },
    end: { dateTime: new Date(start.getTime() + minutes * MIN).toISOString() },
    ...extra,
  };
}

function fakes(found: any | null, opts: { token?: string | null; patchFails?: boolean } = {}) {
  const calls: string[] = [];
  const deps: ImportMoveDeps = {
    googleToken: async () => (opts.token === undefined ? "tok" : opts.token),
    readEvent: async (_t, id) => {
      calls.push(`read ${id}`);
      return found;
    },
    patchTimes: async (_t, id, range) => {
      if (opts.patchFails) throw new Error("403");
      calls.push(`patch ${id} ${range.start.toISOString()} ${range.end.toISOString()}`);
    },
    clearLink: async (_t, id) => void calls.push(`clear ${id}`),
    log: () => void calls.push("log"),
  };
  return { deps, calls };
}

const VISIT_END = new Date(new Date(VISIT_AT).getTime() + 375 * MIN).toISOString();

test("restore: an event changed in Google is written back to the visit's time (the person chose it)", async () => {
  const { deps, calls } = fakes(eventAt(EVENT_AT, 375));
  assert.deepEqual(await restoreImportedEventCore(deps, "t1", IMPORTED), { synced: true });
  assert.deepEqual(calls, ["read e1", `patch e1 ${VISIT_AT} ${VISIT_END}`]);
});

test("restore: the event is already at the visit's time, nothing is written", async () => {
  const { deps, calls } = fakes(eventAt(VISIT_AT, 375));
  assert.deepEqual(await restoreImportedEventCore(deps, "t1", IMPORTED), { synced: true });
  assert.deepEqual(calls, ["read e1"]);
});

test("restore: the event is gone or cancelled in Google, the link is cleared and no event is made", async () => {
  for (const found of [null, eventAt(EVENT_AT, 375, { status: "cancelled" })]) {
    const { deps, calls } = fakes(found);
    assert.deepEqual(await restoreImportedEventCore(deps, "t1", IMPORTED), { synced: true, linkCleared: true });
    assert.deepEqual(calls, ["read e1", "clear v1"]);
  }
});

test("restore: no Google key, or Google refuses the write: not synced, logged, nothing thrown", async () => {
  const noKey = fakes(eventAt(EVENT_AT, 375), { token: null });
  assert.deepEqual(await restoreImportedEventCore(noKey.deps, "t1", IMPORTED), { synced: false });
  assert.deepEqual(noKey.calls, ["log"]);
  const refused = fakes(eventAt(EVENT_AT, 375), { patchFails: true });
  assert.deepEqual(await restoreImportedEventCore(refused.deps, "t1", IMPORTED), { synced: false });
  assert.deepEqual(refused.calls, ["read e1", "log"]);
});

test("restore: a visit of the app (not imported) or without a Google event is never written", async () => {
  for (const other of [
    { ...IMPORTED, bookingChannel: "ADMIN" },
    { ...IMPORTED, externalEventId: null },
    { ...IMPORTED, externalProvider: "MICROSOFT" },
  ]) {
    const { deps, calls } = fakes(eventAt(EVENT_AT, 375));
    assert.deepEqual(await restoreImportedEventCore(deps, "t1", other), { synced: false });
    assert.deepEqual(calls, []);
  }
});

test("restore: an all-day event is never given a time (not proven that Google accepts it, arch)", async () => {
  const { deps, calls } = fakes({ id: "e1", status: "confirmed", start: { date: "2026-12-23" }, end: { date: "2026-12-24" } });
  assert.deepEqual(await restoreImportedEventCore(deps, "t1", IMPORTED), { synced: false, allDay: true });
  assert.deepEqual(calls, ["read e1"]);
});

// ── The route's rule: which visit may be put back ─────────────────────────────

const STORED: CalendarTimeVisit = { ...IMPORTED, status: "PENDING" };

function routeFakes(found: CalendarTimeVisit | null, result: Awaited<ReturnType<CalendarTimeDeps["restore"]>> = { synced: true }) {
  const calls: string[] = [];
  const deps: CalendarTimeDeps = {
    // The real lookup filters by the session's tenant and deletedAt: null; another business's visit is not found.
    findVisit: async (tenantId, id) => {
      calls.push(`find ${tenantId} ${id}`);
      return tenantId === "t1" ? found : null;
    },
    restore: async (_t, v) => {
      calls.push(`restore ${v.id} ${v.appointmentDate.toISOString()}`);
      return result;
    },
    // A visit made in the app is put back by its own rule (#245): never through the imported one.
    restoreNative: async (_t, v) => {
      calls.push(`restoreNative ${v.id} ${v.appointmentDate.toISOString()}`);
      return result;
    },
  };
  return { deps, calls };
}

test("route rule: the stored time is written, never one from the browser", async () => {
  const { deps, calls } = routeFakes(STORED);
  assert.deepEqual(await calendarTimeCore(deps, "t1", "v1", NOW), { ok: true, linkCleared: false });
  assert.deepEqual(calls, ["find t1 v1", `restore v1 ${VISIT_AT}`]);
});

test("route rule: another business's visit is not found (404)", async () => {
  const { deps, calls } = routeFakes(STORED);
  assert.deepEqual(await calendarTimeCore(deps, "t2", "v1", NOW), { ok: false, code: "appointment_not_found", status: 404 });
  assert.deepEqual(calls, ["find t2 v1"]);
});

test("route rule: a visit made in the app is put back by its own rule, never the imported one (#245)", async () => {
  const { deps, calls } = routeFakes({ ...STORED, bookingChannel: "WHATSAPP" });
  assert.deepEqual(await calendarTimeCore(deps, "t1", "v1", NOW), { ok: true, linkCleared: false });
  assert.deepEqual(calls, ["find t1 v1", `restoreNative v1 ${VISIT_AT}`]);
});

test("route rule: an attended visit, a past one, or one without a Google event is refused before Google", async () => {
  const cases: [CalendarTimeVisit, string, number][] = [
    [{ ...STORED, status: "COMPLETED" }, "appointment_not_editable", 409],
    [{ ...STORED, appointmentDate: new Date("2026-12-20T17:00:00.000Z") }, "date_in_past", 400],
    [{ ...STORED, externalEventId: null }, "calendar_event_not_linked", 409],
    [{ ...STORED, externalProvider: "MICROSOFT" }, "calendar_event_not_linked", 409],
  ];
  for (const [stored, code, status] of cases) {
    const { deps, calls } = routeFakes(stored);
    assert.deepEqual(await calendarTimeCore(deps, "t1", "v1", NOW), { ok: false, code, status });
    assert.deepEqual(calls, ["find t1 v1"]);
  }
});

test("route rule: event gone (link cleared), all-day, or Google failed: each is told apart", async () => {
  assert.deepEqual(await calendarTimeCore(routeFakes(STORED, { synced: true, linkCleared: true }).deps, "t1", "v1", NOW), {
    ok: true,
    linkCleared: true,
  });
  assert.deepEqual(await calendarTimeCore(routeFakes(STORED, { synced: false, allDay: true }).deps, "t1", "v1", NOW), {
    ok: false,
    code: "calendar_event_all_day",
    status: 409,
  });
  assert.deepEqual(await calendarTimeCore(routeFakes(STORED, { synced: false }).deps, "t1", "v1", NOW), {
    ok: false,
    code: "calendar_time_failed",
    status: 502,
  });
});

test("the visit sent inside a mismatched event never counts twice", () => {
  const row = { source: "native", status: "PENDING" };
  const calendarEvent = { source: "google", status: IN_CALENDAR };
  const withVisit = { ...calendarEvent, importVisit: row };
  assert.deepEqual(agendaCounts([row, withVisit]), agendaCounts([row, calendarEvent]));
});

// ── Wiring ────────────────────────────────────────────────────────────────────

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the restore route: permission, usage limit, the session's tenant, the rule above", () => {
  const route = read("src/app/api/appointments/[id]/calendar-time/route.ts");
  assert.match(route, /export async function POST/);
  assert.match(route, /requirePermission\("appointments\.reschedule"\)/);
  assert.match(route, /rateLimited\(/);
  assert.match(route, /restoreCalendarTime\(access\.tenantId/);
  assert.doesNotMatch(route, /req\.json/); // the time comes from the database only
  const real = read("src/lib/calendar-time-restore-sync.ts");
  assert.match(real, /tenantId, deletedAt: null/);
  assert.match(real, /restore: restoreImportedEvent/);
});

test("the range read sends the linked visit with each mismatched event, apart from the counts", () => {
  const route = read("src/app/api/appointments/route.ts");
  assert.match(route, /importVisitsFor\(/);
  const external = read("src/lib/external-calendar.ts");
  assert.match(external, /importVisitId/);
  assert.match(external, /importEventEnd/);
});

test("the card shows the fixes beside the mark, with their own texts", () => {
  const card = read("src/components/admin/appointments/AppointmentCard.tsx");
  assert.match(card, /\{\(isExternal \|\| appt\.calendarMismatch\) && mismatchFix\}/);
  // The calendar's panel puts them inside the "No coincide" explanation (#225).
  assert.match(read("src/components/admin/appointments/calendar/VisitDetail.tsx"), /\(key === "mismatch" \|\| key === "nativeMismatch"\) && mismatchFix &&/);
  const fix = read("src/components/admin/appointments/MismatchFix.tsx");
  assert.match(fix, /tm\.useCalendar\b/);
  assert.match(fix, /t\.agenda\.mismatch;/);
  assert.match(fix, /tm\.restoreCalendar\b/);
  assert.match(fix, /mismatchFixesOf\(/);
});

test("using the calendar's time goes through the same question as a drag, without other free times", () => {
  const fix = read("src/components/admin/appointments/MismatchFix.tsx");
  assert.match(fix, /<DragConfirm/);
  assert.match(fix, /offerAlternatives=\{false\}/);
  assert.match(fix, /calendarTimeMoveOf\(/);
  assert.match(fix, /calendar-time/);
  const confirm = read("src/components/admin/appointments/calendar/DragConfirm.tsx");
  assert.match(confirm, /offerAlternatives/);
});

test("Escape closes only the question on top (heard first, stopped there), also while it saves", () => {
  const hook = read("src/components/admin/appointments/calendar/useTopDialog.ts");
  assert.match(hook, /addEventListener\("keydown", onKey, true\)/);
  assert.match(hook, /event\.stopPropagation\(\);\n\s*if \(!busyRef\.current\) onCancelRef\.current\(\);/);
  assert.match(read("src/components/admin/appointments/calendar/DragConfirm.tsx"), /useTopDialog\(dialogRef, onCancel, busy\)/);
  assert.match(read("src/components/admin/appointments/MismatchFix.tsx"), /useTopDialog\(dialogRef, onCancel, busy\)/);
});

test("after a save the fixes go at once, so a second press cannot send the move again", () => {
  const fix = read("src/components/admin/appointments/MismatchFix.tsx");
  assert.match(fix, /if \(done \|\| !visit/);
  assert.equal((fix.match(/setDone\(true\)/g) ?? []).length, 2);
});
