// tests/import-mobile-guard.test.ts
// Ticket #207: the import screen works on any phone, tablet or touch screen, in any browser and at any width (also a
// phone in "desktop mode" and a narrow desktop window), and looks as approved with a mouse on a wide screen. The rule
// is keyed to the input, not to one device: anything but a fine pointer on a wide screen gets 16 px fields (no zoom on
// focus) and 44 px targets. Reads the source; the layout itself is checked on screen.
// Run with: npx tsx --test tests/import-mobile-guard.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(__dirname, "..");
const DIR = "src/components/admin/import";
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");
const screens = ["ImportScreen.tsx", "ImportRows.tsx", "ImportFilters.tsx", "ImportRangePicker.tsx"].map((name) => ({
  name,
  source: read(`${DIR}/${name}`),
}));

const DESK = "[@media(pointer:fine)_and_(min-width:640px)]";

test("the touch rule is keyed to a fine pointer on a wide screen, written whole so Tailwind sees it", async () => {
  const touch = await import("../src/components/admin/import/touch");
  assert.equal(touch.FIELD_TEXT, `text-base ${DESK}:text-sm`);
  assert.equal(touch.TOUCH_TARGET, `min-h-11 ${DESK}:min-h-0`);
  // Tailwind finds classes by reading the source: the strings must appear whole, never built from pieces.
  const source = read(`${DIR}/touch.ts`);
  assert.ok(source.includes(`"text-base ${DESK}:text-sm"`));
  assert.ok(source.includes(`"min-h-11 ${DESK}:min-h-0"`));
});

test("every field of the screen takes the 16 px rule (no zoom on focus on a phone)", () => {
  for (const { name, source } of screens) {
    assert.doesNotMatch(source, /className="input\b/, `${name} has a field without FIELD_TEXT`);
    const fields = source.match(/className=\{`input\b[^`]*`\}/g) ?? [];
    fields.forEach((field) => assert.match(field, /\$\{FIELD_TEXT\}/, `${name}: ${field}`));
  }
});

test("chips, checkboxes and small buttons take the 44 px rule", () => {
  const filters = screens.find((s) => s.name === "ImportFilters.tsx")!.source;
  const range = screens.find((s) => s.name === "ImportRangePicker.tsx")!.source;
  const rows = screens.find((s) => s.name === "ImportRows.tsx")!.source;
  assert.match(filters, /const chipClass = [\s\S]*?\$\{TOUCH_TARGET\}/);
  assert.match(filters, /function CheckRow[\s\S]*?\$\{TOUCH_TARGET\}/);
  assert.match(range, /const chipClass = [\s\S]*?\$\{TOUCH_TARGET\}/);
  assert.match(rows, /TOUCH_HIT/, "the row checkbox has a 44 px hit area");
  // The hit area is an invisible layer, never padding: padding moved the box out of line with the date on desktop.
  const touch = read(`${DIR}/touch.ts`);
  assert.match(touch, /TOUCH_HIT = "relative before:absolute before:-inset-3 before:content-\[''\]"/);
});

test("the dial list grows with its text instead of wrapping it (16 px on a wide touch screen)", () => {
  const rows = screens.find((s) => s.name === "ImportRows.tsx")!.source;
  assert.match(rows, /input w-auto min-w-24 shrink-0 px-2 \$\{FIELD_TEXT\}/);
});

test("the event's date can wrap on a narrow screen", () => {
  const rows = screens.find((s) => s.name === "ImportRows.tsx")!.source;
  assert.doesNotMatch(rows, /(?<![\w:-])whitespace-nowrap/);
});

test("pinch zoom is never blocked", () => {
  const files = readdirSync(path.join(ROOT, "src/app"), { recursive: true }).map(String);
  const layouts = files.filter((file) => /layout\.tsx$/.test(file)).map((file) => read(`src/app/${file}`));
  layouts.forEach((layout) => assert.doesNotMatch(layout, /user-scalable|maximum-scale|userScalable|maximumScale/));
  screens.forEach(({ source }) => assert.doesNotMatch(source, /user-scalable|maximum-scale|touch-action:\s*none/));
});
