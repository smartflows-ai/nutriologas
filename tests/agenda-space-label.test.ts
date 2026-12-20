// tests/agenda-space-label.test.ts
// The agenda card names the shared space of a visit, and the form's checkboxes follow the tenant theme.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

test("the agenda list asks for the space name of the service", () => {
  const route = read("src/app/api/appointments/route.ts");
  assert.match(route, /resources: \{ select: \{ resource: \{ select: \{ name: true \} \} \} \}/);
});

test("the card shows the space as a neutral label, only when the service has one", () => {
  // #225: the label lives in the pieces shared by the list card and the calendar's panel.
  const card = read("src/components/admin/appointments/VisitParts.tsx");
  assert.match(card, /const resourceName = appt\.product\?\.resources\?\.\[0\]\?\.resource\.name;/);
  assert.match(card, /\{resourceName && \(/);
  assert.match(card, /<Layers size=\{12\}/);
  assert.doesNotMatch(card.slice(card.indexOf("Shared space of the service"), card.indexOf("Shared space of the service") + 500), /bg-primary|text-primary|#[0-9a-f]{6}/i);
  for (const place of ["src/components/admin/appointments/AppointmentCard.tsx", "src/components/admin/appointments/calendar/VisitDetail.tsx"]) {
    assert.match(read(place), /<VisitBadges appt=\{appt\}/, place);
  }
});

test("the form's checkboxes use the themed checkbox, never accent-primary alone", () => {
  const form = read("src/components/admin/appointments/AppointmentFormPanel.tsx");
  const boxes = form.match(/<input\s+type="checkbox"[\s\S]*?\/>/g) ?? [];
  assert.ok(boxes.length >= 3, "the form has its checkboxes");
  for (const box of boxes) {
    assert.match(box, /check-themed/, box.slice(0, 120));
    assert.doesNotMatch(box, /accent-primary/, box.slice(0, 120));
  }
});

test("submit checks the day and time before it builds the instant (an empty time used to throw)", () => {
  const form = read("src/components/admin/appointments/useAppointmentForm.ts");
  const guard = form.indexOf("if (!options.slot && (!time || !day))");
  const build = form.indexOf("const at = options.slot ? options.slot.iso : clinicDateTime(day, time, zone);");
  assert.ok(guard > 0 && build > guard, "the guard must come before clinicDateTime");
});

test("the 'other time' link is neutral text, not the tenant color (a pale tenant color is unreadable on white)", () => {
  const form = read("src/components/admin/appointments/AppointmentFormPanel.tsx");
  const i = form.indexOf("t.agenda.form.otherTime");
  const start = form.lastIndexOf("<button", i);
  const tag = form.slice(start, i);
  assert.doesNotMatch(tag, /text-primary/);
  assert.match(tag, /text-gray-900/);
});
