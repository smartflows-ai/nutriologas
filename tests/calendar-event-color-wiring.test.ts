// tests/calendar-event-color-wiring.test.ts
// The event color reaches every place that writes a color in Google (plan importadas-mover-google §C). These paths call
// Google and the database, so this test reads the source, like the other wiring tests. Rules: calendar-event-color.test.ts.
// Run with: npx tsx --test tests/calendar-event-color-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(__dirname, "..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

function sourceFiles(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir)).flatMap((name) => {
    const rel = path.join(dir, name);
    if (statSync(path.join(ROOT, rel)).isDirectory()) return sourceFiles(rel);
    return /\.(ts|tsx)$/.test(name) ? [rel] : [];
  });
}
const SRC = sourceFiles("src").map((file) => ({ file, code: read(file) }));
const callersOf = (name: string) =>
  SRC.filter(({ code }) => new RegExp(`\\b${name}\\(`).test(code.replace(new RegExp(`export (async )?function ${name}\\(`, "g"), "")))
    .map(({ file }) => file)
    .sort();

const SYNC = read("src/lib/calendar-sync.ts");
const GOOGLE = read("src/lib/google-calendar.ts");
const CORE = read("src/lib/calendar-cancel-sync-core.ts");
const ROUTE = read("src/app/api/apps/calendar/settings/route.ts");

test("create: Google gets the chosen color; every new event goes through syncCalendarCreate", () => {
  assert.match(GOOGLE, /\.\.\.\(event\.colorId \? \{ colorId: event\.colorId \} : \{\}\)/);
  // With its mark, or an own color carried from the event it replaces (plan color-de-cita).
  assert.match(SYNC, /const \{ eventColorId \} = await calendarColorsFor\(tenantId\);\s*const color = createColorOf\(input\.ownColorId \?\? null, eventColorId\);[\s\S]{0,700}colorId: color\.colorId,\s*privateMarks: color\.private,/);
  // New visit, restore after a delete, and an event rebuilt on a change of modality or email.
  assert.deepEqual(callersOf("syncCalendarCreate"), [
    "src/lib/appointments-panel-service.ts",
    "src/lib/appointments-service.ts",
    // "Crear el evento de nuevo" (#245, D6): a person's press makes the event again, with the visits' color as any new one.
    "src/lib/calendar-native-recreate-sync.ts",
  ]);
  assert.equal((read("src/lib/appointments-service.ts").match(/syncCalendarCreate\(/g) ?? []).length, 2);
  // The old n8n route is the known gap (plan §0, "Conocido").
  assert.deepEqual(callersOf("createCalendarEvent"), [
    "src/app/api/internal/calendar/create-event/route.ts",
    "src/lib/calendar-sync.ts",
  ]);
});

test("confirmed: one computation (chosen, else the brand skipping the other two); unconfirm returns to the event color", () => {
  // The rule computes it; the sync paints it and the window names it with the same function (v12).
  assert.deepEqual(callersOf("googleColorIdFor"), ["src/lib/calendar-event-color.ts"]);
  assert.deepEqual(callersOf("confirmedColorFor"), [
    "src/components/admin/apps/CalendarCancelSettings.tsx",
    // The agenda fills a confirmed visit with the same color the sync paints (plan colores-cita-espejo, part C).
    "src/lib/agenda-state-color.ts",
    // The paint on confirm moved out of calendar-sync.ts into its core (plan colores-cita-espejo); the one-time brush
    // asks the same function for the confirmed color.
    "src/lib/calendar-confirmed-paint-core.ts",
    "src/lib/calendar-repaint-core.ts",
    // The panel's "Color" leaves it out and goes back to it (plan color-de-cita).
    "src/lib/visit-own-color-core.ts",
    "src/lib/visit-own-color.ts",
  ]);
  const PAINT = read("src/lib/calendar-confirmed-paint-core.ts");
  assert.match(PAINT, /const ours = confirmedColorFor\(mark\.primaryColor, colors\);/);
  // The same paint, except over a respected own color (plan color-de-cita).
  assert.match(PAINT, /confirmColorPatch\(marks, ours, mark\.confirmed, ctx\)/);
});

test("reopen: the chosen color replaces our cancel paint", () => {
  assert.match(CORE, /const eventColorId = await deps\.eventColor\(tenantId\);/);
  assert.match(CORE, /reopenPaintPatch\(paintStateOf\(event\), addEmail, eventColorId, beforeMode, original\)/);
});

test("settings: the three colors saved together; the cancel time only moves when the cancel setting changes", () => {
  assert.match(ROUTE, /calendarSettingsInput\(body, \{\s+\.\.\.stored,\s+handColors: handColorsOf\(connection\.metadata\),/);
  assert.match(ROUTE, /sameCancelSetting\(stored\.cancel, input\.setting\)/);
  assert.match(ROUTE, /withConfirmedColor\(withEventColor\(withCancel, input\.eventColorId\), input\.confirmedColorId\)/);
  // The hand-colors switch is saved with them and never moves the cancel time (plan color-de-cita).
  assert.match(ROUTE, /withHandColors\(\s*withConfirmedColor/);
  // The brand color comes from the session's business only.
  assert.match(ROUTE, /brandColor: await brandColorOf\(access\.tenantId\)/);
  assert.doesNotMatch(ROUTE, /cancelColorClash|googleColorIdFor/);
});

test("window (v11): saves on selection, no Save button; one save at a time; a stale count never decides", () => {
  const WINDOW = read("src/components/admin/apps/CalendarCancelSettings.tsx");
  assert.doesNotMatch(WINDOW, /copy\.save\b/);
  assert.match(WINDOW, /if \(!isLatestReply\(request, latest\.current\)\) return;/);
  assert.match(WINDOW, /if \(inFlight\.current\) \{\s*queued\.current = next;/);
  assert.match(WINDOW, /const decision = saveDecision\(before, next, count\);/);
  // A failed save goes back to the stored value and says why, in the window.
  assert.match(WINDOW, /setShown\(stored\.current\);\s*setStatus\(\{ kind: "error", message: result\.message \}\);/);
  assert.match(WINDOW, /aria-live="polite"\s*>\s*\{statusIcon\}\s*<span>\{statusText\}<\/span>/);
  // Look (/impeccable): swatches are real radios with the color's name; the chosen card and swatch use the primary.
  assert.match(WINDOW, /aria-label=\{label\}\s*className="peer sr-only"/);
  assert.match(WINDOW, /checked \? "border-primary"/);
  // Theme tokens only: no palette color (red is kept for errors) and no hex in a class.
  assert.doesNotMatch(WINDOW, /\b(green|blue|amber|purple|emerald|indigo|pink)-\d{2,3}\b/);
  assert.doesNotMatch(WINDOW, /className="[^"]*#[0-9a-fA-F]{3,6}/);
  // The next choice and "No" start from what the server will hold once the saves in flight land.
  assert.match(WINDOW, /const before = expected\.current;/);
  assert.match(WINDOW, /setShown\(expected\.current\);/);
});

test("\"Colores de citas\" (D7 reversed, 23-dic): a window over Apps, two columns on wide screens, one on phones", () => {
  const WINDOW = read("src/components/admin/apps/CalendarCancelSettings.tsx");
  // A window on top of the page: portaled to the body with the base font, the page behind stays still, Esc closes it.
  assert.match(WINDOW, /createPortal\(/);
  assert.match(WINDOW, /document\.body,?\s*\);/);
  assert.match(WINDOW, /fontFamily: "var\(--font-family-base\), system-ui, sans-serif"/);
  assert.match(WINDOW, /fixed inset-0/);
  assert.match(WINDOW, /role="dialog"\s+aria-modal="true"\s+aria-labelledby="calendar-cancel-title"/);
  assert.match(WINDOW, /document\.body\.style\.overflow = "hidden";/);
  assert.match(WINDOW, /if \(e\.key === "Escape"\) onClose\(\);/);
  // It fits the screen (dvh where supported) and scrolls inside, so it never grows the page (#257).
  assert.match(WINDOW, /max-h-\[92vh\] supports-\[height:100dvh\]:max-h-\[92dvh\]/);
  assert.match(WINDOW, /flex-1 min-h-0 px-4 sm:px-6 py-5 overflow-y-auto overscroll-contain/);
  // "Guardando... / Guardado" lives in the bottom bar next to Cerrar: no empty line under the intro (the 40px gap).
  assert.doesNotMatch(WINDOW, /min-h-5/);
  assert.match(WINDOW, /border-t[^"]*">\s*<p[\s\S]*?aria-live="polite"[\s\S]*?\{t\.common\.close\}/);
  // Wide screens: the two colors on the left, "Al cancelar una cita" on the right; phones: one column that wraps.
  assert.match(WINDOW, /space-y-6 md:space-y-0 md:grid md:grid-cols-2/);
  assert.match(WINDOW, /min-w-0 md:pr-8/);
  // Every swatch and button stays a 44px target on phones.
  assert.match(WINDOW, /relative h-11 w-11 flex items-center justify-center/);
  assert.match(WINDOW, /min-h-11 sm:min-h-0/);
  // The business page no longer holds it.
  assert.doesNotMatch(read("src/app/admin/negocio/page.tsx"), /CalendarCancelSettings/);
});
