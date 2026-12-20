// tests/visit-panel.test.ts
// Ticket #225 (owner, 2026-12-20): the calendar's visit panel reads from top to bottom with its buttons at the foot,
// and "Cancelar" asks "¿Cancelar la cita?" first, in the list and in the panel. Rules and wiring (no browser).
// Run with: npx tsx --test tests/visit-panel.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { whenLineOf } from "../src/lib/visit-when";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const ZONE = "America/Monterrey";
const UNITS = { minute: "min", hour: "h", day: "d" };
const PAGE = read("src/app/admin/citas/page.tsx");
const CARD = read("src/components/admin/appointments/AppointmentCard.tsx");
const DETAIL = read("src/components/admin/appointments/calendar/VisitDetail.tsx");
const ASK = read("src/components/admin/appointments/CancelVisitConfirm.tsx");

test("the when line: day, the whole range and the length, on the business clock", () => {
  const line = whenLineOf({ appointmentDate: "2026-12-23T17:30:00Z", durationMinutes: 60 }, "es-MX", ZONE, "Todo el día", UNITS);
  assert.match(line, /23 de dic de 2026/);
  assert.match(line, /11:30\s?a\.\s?m\./);
  assert.match(line, /12:30\s?p\.\s?m\./);
  assert.match(line, /· 1 h$/);
});

test("an all-day event says Todo el día and never an hour (its stored T09:00Z is not a start)", () => {
  const one = whenLineOf(
    { appointmentDate: "2026-12-24T09:00:00Z", durationMinutes: 1440, allDay: { start: "2026-12-24", endExclusive: "2026-12-25" } },
    "es-MX",
    ZONE,
    "Todo el día",
    UNITS,
  );
  assert.match(one, /24 de dic de 2026 · Todo el día$/);
  assert.doesNotMatch(one, /\d:\d\d/);
  const span = whenLineOf(
    { appointmentDate: "2026-12-24T09:00:00Z", durationMinutes: 2880, allDay: { start: "2026-12-24", endExclusive: "2026-12-26" } },
    "es-MX",
    ZONE,
    "Todo el día",
    UNITS,
  );
  assert.match(span, /24 de dic de 2026 – .*25 de dic de 2026 · Todo el día$/);
});

test("the calendar opens the panel, the list keeps its card, both with the same props", () => {
  assert.match(PAGE, /renderVisit=\{detailFor\}/);
  assert.match(PAGE, /\{filteredAppointments\.map\(cardFor\)\}/);
  assert.match(PAGE, /const visitProps = \(appt: AppointmentItem\): VisitViewProps => \(\{/);
});

test("the panel: Cancelar and Eliminar apart in the content, the main buttons at a foot that never covers it", () => {
  assert.match(DETAIL, /const tiers = panelActionsOf\(keys, appt, now\);/);
  const danger = DETAIL.indexOf("tiers.danger.map");
  const foot = DETAIL.indexOf("sticky bottom-0");
  assert.ok(danger > 0 && foot > danger, "the danger row sits in the content, before the foot");
  // On a short screen (a phone turned sideways) the foot follows the content; it keeps the safe-area inset.
  assert.match(DETAIL, /sticky bottom-0 \[@media\(max-height:560px\)\]:static/);
  assert.match(DETAIL, /pb-\[max\(0\.75rem,env\(safe-area-inset-bottom\)\)\]/);
  // MismatchFix's questions are position: fixed; no ancestor may create a containing block for them.
  for (const src of [DETAIL, read("src/components/admin/appointments/calendar/VisitSheet.tsx")]) {
    assert.doesNotMatch(src, /\b(transform|translate-|scale-|rotate-|filter|blur-|backdrop-)/);
  }
});

test("Cancelar never acts at once: the page opens the question; only Sí, cancelar sends CANCELLED", () => {
  assert.match(PAGE, /if \(status !== "CANCELLED"\) return void updateStatus\(id, status\);/);
  assert.match(PAGE, /if \(visit\) setCancelAsk\(visit\);/);
  assert.match(PAGE, /onStatus: onStatusAsked,/);
  assert.equal(PAGE.match(/updateStatus\(id, "CANCELLED"\)/g)?.length, 1, "one place sends the cancellation");
  assert.match(PAGE, /<CancelVisitConfirm[\s\S]*?onConfirm=\{\(\) => \{[\s\S]*?void updateStatus\(id, "CANCELLED"\)/);
  // The list and the panel press the same onStatus, so they reach the same question.
  for (const src of [CARD, DETAIL]) assert.match(src, /onClick=\{\(\) => onStatus\(appt\.id, "CANCELLED"\)\}/);
});

test("the question: one send per tap, focus on No, regresar, Escape only closes it and not while saving", () => {
  assert.match(ASK, /useTopDialog\(dialogRef, onCancel, busy\);/);
  assert.match(ASK, /if \(sentRef\.current \|\| busy\) return;\s*sentRef\.current = true;\s*onConfirm\(\);/);
  assert.match(ASK, /data-main\s+disabled=\{busy\}\s+onClick=\{onCancel\}/);
  assert.match(ASK, /\{tc\.no\}/);
  assert.match(ASK, /\{busy \? t\.agenda\.cancelling : tc\.yes\}/);
  // No button here is called only "Cancelar".
  assert.doesNotMatch(ASK, /t\.agenda\.(cancel|form\.cancel)\}/);
  assert.match(ASK, /onClick=\{\(\) => !busy && onCancel\(\)\}/);
});

test("the WhatsApp line comes from the server, with the rule of notifyCancelledFromPanel", () => {
  assert.match(ASK, /\{visit\.cancelNotice === true && \(/);
  const route = read("src/app/api/appointments/route.ts");
  assert.match(route, /const cancelledNoticeOn = noticeEnabled\(policyRow, "cancelled"\);/);
  assert.match(route, /cancelNotice: cancelNoticeOf\(a, whatsappPermissionOf\(a, patientKeyOf\(a\.customerPhone\), optedOutKeys\), cancelledNoticeOn\),/);
  assert.match(route, /cancelledNoticeEnabled: true/);
  const sender = read("src/lib/reminder-actions.ts");
  assert.match(sender, /if \(!visit\?\.customerPhone \|\| !noticeEnabled\(visit, "cancelled"\)\) return false;/);
});

test("both languages have the panel and the question", () => {
  for (const file of ["src/i18n/es.ts", "src/i18n/en.ts"]) {
    const dict = read(file);
    for (const key of ["detail: {", "allDay:", "cancelAsk: {", "whatsapp:", "yes:", "no:"]) assert.ok(dict.includes(key), `${file} ${key}`);
  }
  assert.match(read("src/i18n/es.ts"), /yes: "Sí, cancelar",\s*no: "No, regresar",/);
});

test("the cancel question and the notes open with the rows of the view on screen, never a stale list read", () => {
  assert.match(PAGE, /const shownRows = isList \? items : calendarItems;/);
  assert.match(PAGE, /const visit = shownRows\.find\(\(a\) => a\.id === id\);/);
  assert.match(PAGE, /const noteVisit = editingNotesId \? shownRows\.find\(\(a\) => a\.id === editingNotesId\) \?\? null : null;/);
  assert.doesNotMatch(PAGE, /\[\.\.\.items, \.\.\.calendarItems\]/);
});
