// tests/appointments-ui-wiring.test.ts
// Ticket #103: the /admin/citas screen shows each new action only to the roles that have it, keeps the tenant
// theme rules and never lets the phone of an existing visit be edited. Reads the source (no browser).
// Run with: npx tsx --test tests/appointments-ui-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string): string => readFileSync(path.join(__dirname, "..", rel), "utf8");
const PAGE = read("src/app/admin/citas/page.tsx");
const CARD = read("src/components/admin/appointments/AppointmentCard.tsx");
// #225: the panel of the calendar shows the same visit with the same buttons (src/lib/visit-actions.ts).
const DETAIL = read("src/components/admin/appointments/calendar/VisitDetail.tsx");
const PARTS = read("src/components/admin/appointments/VisitParts.tsx");
const ACTIONS = read("src/lib/visit-actions.ts");
const FORM = read("src/components/admin/appointments/AppointmentFormPanel.tsx");
const HOOK = read("src/components/admin/appointments/useAppointmentForm.ts");

test("each new action is gated by its permission", () => {
  assert.match(PAGE, /useCan\("appointments\.book"\)/);
  assert.match(PAGE, /useCan\("appointments\.reschedule"\)/);
  assert.match(PAGE, /useCan\("appointments\.delete"\)/);
  assert.match(PAGE, /useCan\("appointments\.overbook"\)/);
  assert.match(PAGE, /canBook && isBookingEnabled &&/);
  assert.match(PAGE, /\.\.\.\(canDelete \? \[\{ id: "DELETED"/);
  assert.match(PAGE, /onDelete: canDelete \? setDeleting : undefined,/);
  assert.match(PAGE, /onEdit: canEdit \? \(a\) => setFormTarget\(\{ mode: "edit", visit: a \}\) : undefined,/);
  // The list and the panel take the same props, so the same permissions.
  assert.match(PAGE, /<AppointmentCard key=\{appt\.id\} \{\.\.\.visitProps\(appt\)\} \/>/);
  assert.match(PAGE, /<VisitDetail \{\.\.\.visitProps\(appt\)\} \/>/);
});

test("only the owner gets the 'other time' option and the save-anyway step", () => {
  assert.match(FORM, /\{canOverbook && \(/);
  assert.match(HOOK, /setCanOverride\(canOverbook && !override\)/);
});

test("the phone of an existing visit is shown, never an input", () => {
  assert.match(FORM, /isEdit \? \(\s*<div className="md:col-span-2">\s*<p className=\{LABEL\}>\{t\.agenda\.form\.phone\}<\/p>/);
  // The edit body is built from the changed fields only and never carries the phone.
  const edit = HOOK.slice(HOOK.indexOf("const editBody"), HOOK.indexOf("const submit"));
  assert.ok(edit.length > 0, "editBody must exist before submit");
  assert.doesNotMatch(edit, /clientPhone/);
});

test("a deleted visit only offers Recuperar; calendar events get no edit or delete", () => {
  // One rule (src/lib/visit-actions.ts, cases in tests/visit-actions.test.ts): an event returns before any visit
  // button, a deleted visit returns with Recuperar only.
  assert.match(ACTIONS, /if \(isCalendarEvent\(visit\.source\)\) \{\s*return \[\.\.\.\(access\.canImport/);
  assert.match(ACTIONS, /if \(visit\.deletedAt\) return access\.canRestore && canOfferRestore\(at, now\) \? \["restore"\] : \[\];/);
  for (const [name, src] of [["card", CARD], ["panel", DETAIL]] as const) {
    assert.match(src, /visitActionsOf\(\s*appt,\s*\{ canNotes, canEdit: Boolean\(onEdit\), canDelete: Boolean\(onDelete\), canRestore: Boolean\(onRestore\), canImport: Boolean\(importHref\) \}/, name);
  }
  assert.match(CARD, /isDeleted \? \(\s*onRestore && has\("restore"\) &&/);
});

test("new primary buttons use the readable text color of the tenant theme", () => {
  for (const [name, src] of [["page", PAGE], ["card", CARD], ["panel", DETAIL], ["parts", PARTS], ["form", FORM]] as const) {
    assert.doesNotMatch(src, /bg-primary[^"]*text-white/, name);
  }
  // The shared button class itself follows the theme (ticket #116), so screens may use it.
  const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
  const btn = /\.btn-primary \{\s*@apply ([^;]+);/.exec(css)?.[1] ?? "";
  assert.match(btn, /text-\[color:var\(--on-primary\)\]/);
  assert.doesNotMatch(btn, /text-white/);
});

test("the create button of Citas is the shared primary button, like Servicios (ticket #116)", () => {
  assert.match(PAGE, /className="btn-primary inline-flex items-center gap-2 min-h-11 sm:min-h-0 shrink-0"\s*>\s*<Plus size=\{18\}/);
});

test("the screen texts come from the dictionaries", () => {
  for (const src of [CARD, DETAIL, PARTS, FORM]) {
    assert.doesNotMatch(src, />\s*(Nueva cita|Eliminar|Recuperar|Guardar cita)\s*</);
  }
});
