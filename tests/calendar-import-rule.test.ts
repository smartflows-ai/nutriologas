// tests/calendar-import-rule.test.ts
// Ticket #189 part 1: an imported visit is a copy of an event that already lives in the business's Google Calendar.
// The app never writes to that calendar for it, hides the event so the visit shows once, and shows the event again
// only when someone changed it in Google after the import (drift). Pure rules, no database, no network.
// Run with: npx tsx --test tests/calendar-import-rule.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  BUSINESS_IMPORT_CONSENT,
  IMPORT_CHANNEL,
  NOT_IMPORTED,
  calendarStateOf,
  driftedImportEvents,
  hasDrifted,
  hiddenImportEvents,
  importReminderSentAt,
  isImported,
  linkClearOnDelete,
  mismatchedImportEvents,
  newCustomersWhere,
} from "../src/lib/calendar-import-rule";

const CREATED = new Date("2026-12-01T18:00:00.000Z");
const START = new Date("2026-12-10T16:00:00.000Z"); // 10:00 in Mexico City
const END = new Date("2026-12-10T16:30:00.000Z");

const visit = { createdAt: CREATED, appointmentDate: START, durationMinutes: 30 };
const event = (overrides: Record<string, unknown> = {}) => ({
  id: "evt-1",
  status: "confirmed",
  updated: "2026-11-28T10:00:00.000Z",
  start: { dateTime: START.toISOString() },
  end: { dateTime: END.toISOString() },
  ...overrides,
});

test("names: the channel and the consent source are the ones the plan fixed", () => {
  assert.equal(IMPORT_CHANNEL, "IMPORT");
  assert.equal(BUSINESS_IMPORT_CONSENT, "BUSINESS_IMPORT");
});

test("isImported: only the IMPORT channel; null and the other channels are not", () => {
  assert.equal(isImported({ bookingChannel: "IMPORT" }), true);
  for (const channel of ["WHATSAPP", "WEB", "PANEL", null, undefined]) {
    assert.equal(isImported({ bookingChannel: channel }), false, String(channel));
  }
});

test("NOT_IMPORTED keeps the visits with no channel (older rows): a plain NOT would drop them", () => {
  assert.deepEqual(NOT_IMPORTED, { OR: [{ bookingChannel: null }, { bookingChannel: { not: "IMPORT" } }] });
});

test("drift: an event not touched in Google after the import is not drift, even if the visit moved", () => {
  assert.equal(hasDrifted(visit, event()), false);
  const moved = { ...visit, appointmentDate: new Date("2026-12-11T16:00:00.000Z") };
  assert.equal(hasDrifted(moved, event()), false);
});

test("drift: edited in Google after the import with the same times is not drift (a title or color change)", () => {
  assert.equal(hasDrifted(visit, event({ updated: "2026-12-02T10:00:00.000Z" })), false);
});

test("drift: moved in Google after the import is drift", () => {
  const later = event({
    updated: "2026-12-02T10:00:00.000Z",
    start: { dateTime: "2026-12-10T18:00:00.000Z" },
    end: { dateTime: "2026-12-10T18:30:00.000Z" },
  });
  assert.equal(hasDrifted(visit, later), true);
});

test("drift: a longer event after the import is drift (end differs)", () => {
  const longer = event({ updated: "2026-12-02T10:00:00.000Z", end: { dateTime: "2026-12-10T17:00:00.000Z" } });
  assert.equal(hasDrifted(visit, longer), true);
});

test("drift: cancelled in Google after the import is drift", () => {
  assert.equal(hasDrifted(visit, event({ updated: "2026-12-02T10:00:00.000Z", status: "cancelled" })), true);
});

test("drift: a missing or unreadable updated time is never drift (nothing to compare)", () => {
  assert.equal(hasDrifted(visit, event({ updated: undefined, start: { dateTime: "2026-12-10T18:00:00.000Z" } })), false);
  assert.equal(hasDrifted(visit, event({ updated: "not a date", start: { dateTime: "2026-12-10T18:00:00.000Z" } })), false);
});

// The calendar rules (owner, 30-nov: "manda el calendario"): an event is hidden only when it is the exact double of
// a live imported visit. Any other event of the calendar holds its hour and shows in the agenda.
const live = { status: "CONFIRMED", deletedAt: null };
const link = (id: string, overrides: Record<string, unknown> = {}) => ({
  externalProvider: "GOOGLE" as const,
  externalEventId: id,
  ...visit,
  ...live,
  ...overrides,
});
const hiddenOf = (events: unknown[], links: unknown[]) =>
  Array.from(hiddenImportEvents("GOOGLE", events, links as Parameters<typeof hiddenImportEvents>[2]));

test("hidden events: the exact double of a live imported visit is hidden, so the hour counts once", () => {
  assert.deepEqual(hiddenOf([event(), event({ id: "evt-3" })], [link("evt-1")]), ["GOOGLE:evt-1"]);
});

test("hidden events: an imported visit cancelled in the app leaves its event holding the hour", () => {
  assert.deepEqual(hiddenOf([event()], [link("evt-1", { status: "CANCELLED" })]), []);
});

test("hidden events: an imported visit deleted in the app leaves its event holding the hour", () => {
  assert.deepEqual(hiddenOf([event()], [link("evt-1", { deletedAt: new Date("2026-12-05T10:00:00.000Z") })]), []);
});

test("hidden events: moved in the app, the event holds the old hour (the visit holds the new one)", () => {
  const moved = link("evt-1", { appointmentDate: new Date("2026-12-11T16:00:00.000Z") });
  assert.deepEqual(hiddenOf([event()], [moved]), []);
});

test("hidden events: a longer or shorter visit than its event is not a double", () => {
  assert.deepEqual(hiddenOf([event()], [link("evt-1", { durationMinutes: 60 })]), []);
});

test("hidden events: attended or no-show at the same hour is still the same visit, hidden", () => {
  assert.deepEqual(hiddenOf([event()], [link("evt-1", { status: "COMPLETED" })]), ["GOOGLE:evt-1"]);
  assert.deepEqual(hiddenOf([event()], [link("evt-1", { status: "NO_SHOW" })]), ["GOOGLE:evt-1"]);
});

test("hidden events: moved in Google to another hour, the event shows and holds its new hour", () => {
  const later = event({
    updated: "2026-12-02T10:00:00.000Z",
    start: { dateTime: "2026-12-10T18:00:00.000Z" },
    end: { dateTime: "2026-12-10T18:30:00.000Z" },
  });
  assert.deepEqual(hiddenOf([later], [link("evt-1")]), []);
});

test("hidden events: an event cancelled in Google is not a double (it holds no hour: busy times skip it)", () => {
  assert.deepEqual(hiddenOf([event({ status: "cancelled" })], [link("evt-1")]), []);
});

test("hidden events: a color or title change in Google after a move in the app is not mistaken for anything", () => {
  const moved = link("evt-1", { appointmentDate: new Date("2026-12-11T16:00:00.000Z") });
  const recolored = event({ updated: "2026-12-03T10:00:00.000Z" });
  assert.deepEqual(hiddenOf([recolored], [moved]), []);
});

test("hidden events: a link of the other provider never hides a Google event with the same id", () => {
  assert.deepEqual(hiddenOf([event()], [link("evt-1", { externalProvider: "MICROSOFT" })]), []);
});

test("no burst: a reminder moment already past at import is marked sent, so nothing goes out", () => {
  const now = new Date("2026-12-10T08:00:00.000Z");
  // Lead 24 h: the reminder was due at 2026-12-09 16:00, before the import.
  assert.deepEqual(importReminderSentAt(START, now, 24 * 60), now);
});

test("no burst: a past visit is marked sent too", () => {
  const now = new Date("2026-12-20T08:00:00.000Z");
  assert.deepEqual(importReminderSentAt(START, now, 60), now);
});

test("no burst: a reminder still ahead stays unsent and goes out at its normal time", () => {
  const now = new Date("2026-12-01T08:00:00.000Z");
  assert.equal(importReminderSentAt(START, now, 24 * 60), null);
});

test("no burst: the reminder moment itself counts as already due", () => {
  const due = new Date(START.getTime() - 60 * 60_000);
  assert.deepEqual(importReminderSentAt(START, due, 60), due);
});

test("calendar state: imported beats the link check; a link means synced; no link with a calendar means not synced", () => {
  assert.equal(calendarStateOf({ bookingChannel: "IMPORT", externalEventId: "evt-1" }, true), "imported");
  assert.equal(calendarStateOf({ bookingChannel: "IMPORT", externalEventId: null }, true), "imported");
  assert.equal(calendarStateOf({ bookingChannel: "PANEL", externalEventId: "evt-1" }, true), "synced");
  assert.equal(calendarStateOf({ bookingChannel: "PANEL", externalEventId: null }, false), "synced");
  assert.equal(calendarStateOf({ bookingChannel: null, externalEventId: null }, true), "not_synced");
});

test("new customers: people whose live visits are all imported are left out; deleted visits do not count", () => {
  const since = new Date("2026-12-01T00:00:00.000Z");
  assert.deepEqual(newCustomersWhere("t1", { gte: since }), {
    tenantId: "t1",
    role: "CUSTOMER",
    createdAt: { gte: since },
    NOT: {
      appointments: {
        some: { deletedAt: null },
        every: { OR: [{ deletedAt: { not: null } }, { bookingChannel: "IMPORT" }] },
      },
    },
  });
});

test("new customers: without a date filter there is no createdAt key", () => {
  assert.equal("createdAt" in newCustomersWhere("t1"), false);
});

test("drifted events: only the imported events changed in Google after the import", () => {
  const links = [
    link("evt-1"),
    link("evt-2"),
  ];
  const events = [
    event(),
    event({ id: "evt-2", updated: "2026-12-02T10:00:00.000Z", status: "cancelled" }),
    event({ id: "evt-3", updated: "2026-12-02T10:00:00.000Z", start: { dateTime: "2026-12-10T18:00:00.000Z" } }),
  ];
  assert.deepEqual(Array.from(driftedImportEvents("GOOGLE", events, links as Parameters<typeof driftedImportEvents>[2])), ["GOOGLE:evt-2"]);
});

test("label 'No coincide con la cita' (owner, Q28): a live imported visit whose event is at another time", () => {
  const link = (overrides: Record<string, unknown> = {}) => ({
    ...visit,
    externalProvider: "GOOGLE" as const,
    externalEventId: "evt-1",
    status: "PENDING",
    deletedAt: null,
    ...overrides,
  });
  const moved = { appointmentDate: new Date(START.getTime() + 7 * 86_400_000) };
  const keys = (events: any[], links: any[]) => Array.from(mismatchedImportEvents("GOOGLE", events, links));
  // The visit moved in the app, the event stayed behind: labelled.
  assert.deepEqual(keys([event()], [link(moved)]), ["GOOGLE:evt-1"]);
  // Only the duration differs: labelled too.
  assert.deepEqual(keys([event()], [link({ durationMinutes: 45 })]), ["GOOGLE:evt-1"]);
  // The exact double: no label (it is hidden anyway).
  assert.deepEqual(keys([event()], [link()]), []);
  // A deleted or cancelled visit, or an event cancelled in Google: no label.
  assert.deepEqual(keys([event()], [link({ ...moved, deletedAt: new Date() })]), []);
  assert.deepEqual(keys([event()], [link({ ...moved, status: "CANCELLED" })]), []);
  assert.deepEqual(keys([event({ status: "cancelled" })], [link(moved)]), []);
  // An event no visit links: no label.
  assert.deepEqual(keys([event({ id: "evt-9" })], [link(moved)]), []);
  // Attended or no-show at another time still count as live (the same as the exact double rule).
  assert.deepEqual(keys([event()], [link({ ...moved, status: "COMPLETED" })]), ["GOOGLE:evt-1"]);
});

test("delete: an imported visit keeps its link; any other visit has it cleared", () => {
  assert.deepEqual(linkClearOnDelete({ bookingChannel: "IMPORT" }), {});
  for (const channel of ["PANEL", "WHATSAPP", "WEB", null]) {
    assert.deepEqual(linkClearOnDelete({ bookingChannel: channel }), { externalProvider: null, externalEventId: null });
  }
});

test("the link key matches the one calendar-sync.ts builds", async () => {
  const { readFileSync } = await import("node:fs");
  const sync = readFileSync(new URL("../src/lib/calendar-sync.ts", import.meta.url), "utf8");
  assert.match(sync, /return `\$\{provider\}:\$\{eventId\}`;/);
});
