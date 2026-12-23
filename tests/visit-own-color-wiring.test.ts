// tests/visit-own-color-wiring.test.ts
// Where the visit's own color is read, painted and shown (plan color-de-cita v3). Reads the source.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");
const ROUTE = read("src/app/api/appointments/[id]/calendar-color/route.ts");
const SYNC = read("src/lib/visit-own-color-sync.ts");
const AGENDA = read("src/app/api/appointments/route.ts");
const EXTERNAL = read("src/lib/external-calendar.ts");
const DETAIL = read("src/components/admin/appointments/calendar/VisitDetail.tsx");
const PICKER = read("src/components/admin/appointments/VisitColorPicker.tsx");
const BLOCK = read("src/components/admin/appointments/calendar/CalendarEventBlock.tsx");
const PAGE = read("src/app/admin/citas/page.tsx");
const WINDOW = read("src/components/admin/apps/CalendarCancelSettings.tsx");
const PANEL_SERVICE = read("src/lib/appointments-panel-service.ts");

test("route: who may move visits, a rate limit, a checked body; the visit and its event come from the database", () => {
  assert.match(ROUTE, /requirePermission\("appointments\.reschedule"\)/);
  assert.match(ROUTE, /rateLimited\(`calendar-color:\$\{access\.tenantId\}`/);
  assert.match(ROUTE, /colorChoiceInput\(body\)/);
  assert.match(ROUTE, /setOwnColor\(access\.tenantId, params\.id, input\.colorId, new Date\(\)\)/);
  assert.doesNotMatch(ROUTE, /externalEventId/);
  assert.match(SYNC, /where: \{ id: visitId, tenantId, deletedAt: null \}/);
});

test("agenda read: the colors are read before linked events are hidden, primary calendar only; Google not read, no color", () => {
  assert.match(EXTERNAL, /return \{\s*items: await withoutImportedEvents\(tenantId, google\),\s*eventMarks: primaryEventMarks\(google\),/);
  assert.match(EXTERNAL, /if \(!event\?\.onPrimary\) return \[\];/);
  assert.match(AGENDA, /if \(eventMarks\) formattedNative = await withCalendarColors\(tenantId, formattedNative, eventMarks\);[\s\S]{0,400}dropLinkedExternal\(fetched/);
  assert.match(AGENDA, /row\.externalProvider === "GOOGLE" && row\.externalEventId \? eventMarks\.get\(row\.externalEventId\)/);
});

test("a rebuilt event keeps the own color: it is read before the old event is deleted", () => {
  assert.match(PANEL_SERVICE, /const ownColorId = await ownColorToCarry\(tenantId, visit\);\s*const removed = await syncCalendarDelete\(tenantId, visit\);/);
  assert.match(PANEL_SERVICE, /syncCalendarCreate\(tenantId, \{ \.\.\.event, bookingChannel: visit\.bookingChannel, ownColorId \}\)/);
});

test("panel: 'Color' only for an active visit still to come, read from Google, for roles that may move it", () => {
  assert.match(PAGE, /onColorChanged: canEdit \? refresh : undefined,/);
  assert.match(DETAIL, /\(appt\.status === "PENDING" \|\| appt\.status === "CONFIRMED"\) &&\s*new Date\(appt\.appointmentDate\)\.getTime\(\) > now\.getTime\(\);/);
  assert.match(DETAIL, /\{canPaint && colorView && onColorChanged && <VisitColorPicker/);
});

test("picker: a radio group whose choices say their names; one tap saves; the error is said on screen", () => {
  assert.match(PICKER, /role="radiogroup"/);
  assert.match(PICKER, /role="radio"\s*aria-checked=\{checked\}\s*aria-label=\{label\}/);
  assert.match(PICKER, /<span>\{label\}<\/span>/);
  assert.match(PICKER, /toast\.error\(translateApiError\(t, data\.error\) \|\| copy\.failed\)/);
  assert.match(PICKER, /min-h-11/);
  assert.doesNotMatch(PICKER, /\b(green|blue|amber|purple|emerald|indigo|pink)-\d{2,3}\b/);
});

test("calendar block: the dot never replaces the status; its name reaches the tooltip and screen readers", () => {
  assert.match(BLOCK, /const tip = \[word, name, service, colorText, mismatchText\]\.filter\(Boolean\)\.join\(" · "\);/);
  assert.match(BLOCK, /\{colorText && <span className="sr-only">\{colorText\}<\/span>\}/);
  assert.match(BLOCK, /<Icon size=\{11\}[^>]*\/>\s*\{ownColor && <OwnColorDot/);
});

test("settings window: the hand-colors switch saves on change like the colors", () => {
  assert.match(WINDOW, /<SettingSwitch\s+titleId="hand-colors-title"[\s\S]{0,300}onChange=\{\(on\) => void choose\(withHandColorsChoice\(shown, on\)\)\}/);
  assert.match(WINDOW, /role="switch"/);
  assert.match(WINDOW, /handColorsRespected: next\.handColors === true/);
});

test("texts: Spanish and English for the color row and the switch", () => {
  for (const lang of ["es", "en"]) {
    const file = read(`src/i18n/${lang}.ts`);
    for (const key of ["ownColor: {", "handColorsTitle:", "handColorsDesc:", "calendar_color_gone:", "calendar_color_failed:"]) {
      assert.ok(file.includes(key), `${lang} ${key}`);
    }
  }
});
