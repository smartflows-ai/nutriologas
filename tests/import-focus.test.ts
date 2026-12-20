// Ticket #225 (owner, 2026-12-20): "Importar" on an agenda event opens the import screen on that event, marked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { filtersShowing, focusPage, importLinkOf, parseImportFocus, MAX_EVENT_ID_LENGTH } from "../src/lib/import-focus";
import { withAutoTicks } from "../src/lib/import-auto-tick";

const ZONE = "America/Monterrey";
const NOW = new Date("2026-12-20T18:00:00Z");

test("a real day inside the import's limits and an event id give a focus", () => {
  assert.deepEqual(parseImportFocus("2026-12-17", "abc123", NOW, ZONE), { day: "2026-12-17", eventId: "abc123" });
});

test("bad or out-of-limit values open the screen as always", () => {
  assert.equal(parseImportFocus("2026-02-30", "abc", NOW, ZONE), null);
  assert.equal(parseImportFocus("17-12-2026", "abc", NOW, ZONE), null);
  assert.equal(parseImportFocus("2024-12-17", "abc", NOW, ZONE), null);
  assert.equal(parseImportFocus("2028-12-17", "abc", NOW, ZONE), null);
  assert.equal(parseImportFocus("2026-12-17", "", NOW, ZONE), null);
  assert.equal(parseImportFocus("2026-12-17", "x".repeat(MAX_EVENT_ID_LENGTH + 1), NOW, ZONE), null);
  assert.equal(parseImportFocus(undefined, "abc", NOW, ZONE), null);
  assert.equal(parseImportFocus("2026-12-17", ["a", "b"], NOW, ZONE), null);
});

test("the page the event is on, or none when the list does not show it", () => {
  const ids = Array.from({ length: 45 }, (_, i) => `e${i}`);
  assert.equal(focusPage(ids, "e0", 20), 0);
  assert.equal(focusPage(ids, "e20", 20), 1);
  assert.equal(focusPage(ids, "e44", 20), 2);
  assert.equal(focusPage(ids, "missing", 20), null);
});

test("the filters open to show a series without phone, an all-day row or a row already in Citas", () => {
  const base = { showAllDay: false, showSeries: false, onlyPending: true, onlyColors: new Set<string>() };
  assert.equal(filtersShowing(base, { hidden: null }, false), base);
  assert.equal(filtersShowing(base, { hidden: "series" }, false).showSeries, true);
  assert.equal(filtersShowing(base, { hidden: "all_day" }, false).showAllDay, true);
  assert.equal(filtersShowing(base, { hidden: null }, true).onlyPending, false);
});

test("opened from one event, only that row ticks itself; without it, every ready row of the page", () => {
  const rows = ["a", "b", "c"].map((eventId) => ({ eventId, isPast: false, state: "ready" as const, onPage: true }));
  assert.deepEqual(Array.from(withAutoTicks(new Set(), rows, new Set(), "b")), ["b"]);
  assert.deepEqual(Array.from(withAutoTicks(new Set(), rows, new Set())).sort(), ["a", "b", "c"]);
  assert.equal(withAutoTicks(new Set(), rows, new Set(), "zzz").size, 0);
  const incomplete = [{ eventId: "b", isPast: false, state: "incomplete" as const, onPage: true }];
  assert.equal(withAutoTicks(new Set(), incomplete, new Set(), "b").size, 0);
});

const event = {
  source: "google",
  status: "IN_CALENDAR",
  externalEventId: "ev_1",
  appointmentDate: "2026-12-17T22:00:00.000Z",
  onPrimary: true,
};

test("Importar leads to the event's business day on the import screen", () => {
  assert.equal(importLinkOf(event, NOW, ZONE), "/admin/citas/importar?day=2026-12-17&event=ev_1");
});

test("Importar does not show where the import cannot take the event", () => {
  assert.equal(importLinkOf({ ...event, allDay: { start: "2026-12-17", endExclusive: "2026-12-18" } }, NOW, ZONE), null);
  assert.equal(importLinkOf({ ...event, source: "microsoft" }, NOW, ZONE), null);
  assert.equal(importLinkOf({ ...event, status: "CANCELLED_IN_CALENDAR" }, NOW, ZONE), null);
  assert.equal(importLinkOf({ ...event, importMismatch: true }, NOW, ZONE), null);
  assert.equal(importLinkOf({ ...event, importLinked: true }, NOW, ZONE), null);
  assert.equal(importLinkOf({ ...event, onPrimary: false }, NOW, ZONE), null);
  assert.equal(importLinkOf({ ...event, onPrimary: undefined }, NOW, ZONE), null);
  assert.equal(importLinkOf({ ...event, externalEventId: null }, NOW, ZONE), null);
  assert.equal(importLinkOf({ ...event, appointmentDate: "2028-06-01T18:00:00.000Z" }, NOW, ZONE), null);
  assert.equal(importLinkOf({ ...event, source: "native", status: "PENDING" }, NOW, ZONE), null);
});

test("an id with symbols travels encoded", () => {
  assert.match(importLinkOf({ ...event, externalEventId: "a b&c" }, NOW, ZONE) ?? "", /event=a\+b%26c$/);
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

test("wiring: the agenda card offers the link only to who may import, and the import screen opens on it", () => {
  const page = read("src/app/admin/citas/page.tsx");
  const card = read("src/components/admin/appointments/AppointmentCard.tsx");
  const importPage = read("src/app/admin/citas/importar/page.tsx");
  const screen = read("src/components/admin/import/ImportScreen.tsx");
  const hook = read("src/components/admin/import/useImportTable.ts");
  const calendar = read("src/lib/external-calendar.ts");
  assert.match(page, /importHref: canImport && importAvailable \? importLinkOf\(appt, new Date\(\), zone\) : null,/);
  // Only for an event, and only with somewhere to lead (src/lib/visit-actions.ts), in the list and the panel.
  assert.match(read("src/lib/visit-actions.ts"), /if \(isCalendarEvent\(visit\.source\)\) \{\s*return \[\.\.\.\(access\.canImport \? \(\["import"\] as const\) : \[\]\)/);
  assert.match(card, /\{importHref && has\("import"\) && \(/);
  assert.match(read("src/components/admin/appointments/calendar/VisitDetail.tsx"), /case "import":\s*return importHref \? \(/);
  assert.match(importPage, /focusDay=\{single\(searchParams\.day\)\} focusEvent=\{single\(searchParams\.event\)\}/);
  assert.match(screen, /parseImportFocus\(focusDay, focusEvent, new Date\(\), zone\)/);
  assert.match(screen, /filtersShowing\(current, focusRow\.row/);
  // The filters open for the event once; afterwards they are the person's (arch review, #225).
  assert.match(screen, /if \(!focusRow \|\| filteredToFocus\.current\) return;\s*filteredToFocus\.current = true;/);
  assert.match(screen, /focusPage\(visible\.map/);
  assert.match(screen, /focusMissing &&/);
  assert.match(hook, /withAutoTicks\(current, rows, untickedByHand, focusId\)/);
  // A new read or other dates bring the normal rule back.
  assert.match(hook, /reload: \(\) => \{\s*setFocusId\(null\);/);
  assert.match(hook, /loadRange: \(dates: \{ from: string; to: string \}\) => \{\s*setFocusId\(null\);/);
  // The event id is compared with the rows read, never shown.
  assert.doesNotMatch(screen, /\{focusEvent\}|\{focusId\}<|>\s*\{table\.focusId\}/);
  // The import reads only the main calendar: the agenda says which events are there.
  assert.match(calendar, /onPrimary: isPrimaryCalendar\(item\._calendarId, primaryCalEmail\),/);
});
