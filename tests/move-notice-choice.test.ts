// tests/move-notice-choice.test.ts
// Ticket #225 (owner, 2026-12-20): moving a visit asks whether to tell the patient by WhatsApp. A checkbox, checked
// on open, in the drag question, in "Usar la hora de tu calendario" and in the "Editar" form when the time changes.
// Only an explicit "no" skips the notice: a request without the choice behaves as before.
// Run with: npx tsx --test tests/move-notice-choice.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { wantsMoveNotice, withNoticeChoice } from "../src/lib/move-notice-choice";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("only an explicit no skips the notice", () => {
  assert.equal(wantsMoveNotice({ appointmentDate: "2026-12-23T19:15:00.000Z" }), true);
  assert.equal(wantsMoveNotice({ notifyPatient: true }), true);
  assert.equal(wantsMoveNotice({ notifyPatient: false }), false);
  // Anything that is not the boolean false keeps the notice (a broken value never silences a patient by accident).
  for (const value of ["false", 0, null, "no"]) assert.equal(wantsMoveNotice({ notifyPatient: value }), true);
  assert.equal(wantsMoveNotice(null), true);
});

test("the choice is added to the request only when the box is unchecked", () => {
  const body = { appointmentDate: "2026-12-23T19:15:00.000Z" };
  assert.deepEqual(withNoticeChoice(body, true), body);
  assert.deepEqual(withNoticeChoice(body, false), { ...body, notifyPatient: false });
  assert.deepEqual(body, { appointmentDate: "2026-12-23T19:15:00.000Z" }); // not mutated
});

test("the route sends the move notice only when wanted", () => {
  const route = read("src/app/api/appointments/[id]/route.ts");
  assert.match(route, /body\.appointmentDate !== undefined && wantsMoveNotice\(body\)/);
});

test("the move question turns the WhatsApp line into a checkbox, checked on open, also for a picked free time", () => {
  const confirm = read("src/components/admin/appointments/calendar/DragConfirm.tsx");
  assert.match(confirm, /const \[notify, setNotify\] = useState\(true\)/);
  assert.match(confirm, /type="checkbox"[\s\S]{0,200}checked=\{notify\}/);
  assert.match(confirm, /withNoticeChoice\(\{ \.\.\.body, override \}, notify \|\| !lines\.whatsapp\)/);
});

test("the Editar form shows the same checkbox when the time changes and the notice would be tried", () => {
  const hook = read("src/components/admin/appointments/useAppointmentForm.ts");
  assert.match(hook, /const \[notifyPatient, setNotifyPatient\] = useState\(true\)/);
  assert.match(hook, /visit\?\.dragNotices\?\.whatsapp === true/);
  assert.match(hook, /withNoticeChoice\(/);
  const panel = read("src/components/admin/appointments/AppointmentFormPanel.tsx");
  assert.match(panel, /f\.moveNoticeAt === "time" && <MoveNoticeCheck/);
  assert.match(panel, /t\.agenda\.form\.notifyPatient\b/);
});

test("back at the original day and time the checkbox hides, and the choice is sent only with a new time", () => {
  const hook = read("src/components/admin/appointments/useAppointmentForm.ts");
  assert.match(hook, /const timeChanged = time !== "" && \(day !== original\?\.day \|\| time !== original\?\.time\);/);
  assert.match(hook, /const asked = body\.appointmentDate !== undefined && noticeTried;/);
  assert.match(hook, /withNoticeChoice\(\{ \.\.\.body, override \}, notifyPatient \|\| !asked\)/);
});

test("unchecking says the reminders stay as they are (a reminder may still go out), in both places", () => {
  assert.match(read("src/components/admin/appointments/calendar/DragConfirm.tsx"), /!notify && <p[^>]*>\{t\.agenda\.form\.remindersUnchanged\}/);
  assert.match(read("src/components/admin/appointments/AppointmentFormPanel.tsx"), /!checked && <p[^>]*>\{t\.agenda\.form\.remindersUnchanged\}/);
});

test("the choice is not an edit by itself: it stays out of the edit keys", () => {
  assert.doesNotMatch(read("src/lib/panel-appointments.ts"), /EDIT_KEYS = \[[^\]]*notifyPatient/);
});

test("a refusal that offers free times shows the checkbox beside them, even when only the service changed", () => {
  const hook = read("src/components/admin/appointments/useAppointmentForm.ts");
  assert.match(hook, /!original \|\| !noticeTried \? null : offersAlternatives \? "refusal" : timeChanged \? "time" : null/);
  const panel = read("src/components/admin/appointments/AppointmentFormPanel.tsx");
  assert.match(panel, /<AlternativesPicker[^\n]*\/>\}\n\s*\{f\.moveNoticeAt === "refusal" && <MoveNoticeCheck/);
});
