// Plan colores-cita-espejo, parts C and D (#255): how the screens are wired to the rule of agenda-state-color.ts and to
// the owner's decisions D5, D6, D7 and D10. The rule itself is tested in agenda-state-color.test.ts.
// Run: npx tsx --test tests/appointment-colors-ui-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
const STYLE = read("src/components/admin/appointments/statusStyle.ts");
const BLOCK = read("src/components/admin/appointments/calendar/CalendarEventBlock.tsx");
const LEGEND = read("src/components/admin/appointments/calendar/CalendarLegend.tsx");
const PARTS = read("src/components/admin/appointments/VisitParts.tsx");
const CALENDAR = read("src/components/admin/appointments/calendar/AgendaCalendar.tsx");
const RANGE = read("src/components/admin/appointments/calendar/useAgendaRange.ts");
const CITAS = read("src/app/admin/citas/page.tsx");
const ROUTE = read("src/app/api/appointments/route.ts");
const SETTINGS = read("src/components/admin/apps/CalendarCancelSettings.tsx");
const REPAINT = read("src/components/admin/apps/CalendarRepaint.tsx");
const NEGOCIO = read("src/app/admin/negocio/page.tsx");
const APPS = read("src/app/admin/apps/page.tsx");

const UI_FILES = {
  "statusStyle.ts": STYLE,
  "CalendarEventBlock.tsx": BLOCK,
  "CalendarLegend.tsx": LEGEND,
  "VisitParts.tsx": PARTS,
  "CalendarCancelSettings.tsx": SETTINGS,
  "CalendarRepaint.tsx": REPAINT,
};

test("D10: without Google the tones come from the brand; no fixed red, no palette color, no hex in a class", () => {
  assert.doesNotMatch(STYLE, /\bred-\d{2,3}\b/);
  assert.doesNotMatch(STYLE, /STATUS_STYLE/);
  assert.match(STYLE, /scheduled: \{ block: SOFT_BLOCK/);
  assert.match(STYLE, /SOFT_BLOCK = "bg-primary\/15 /);
  assert.match(STYLE, /confirmed: \{[\s\S]*?block: "bg-primary [^"]*text-\[color:var\(--on-primary\)\]/);
  assert.match(STYLE, /cancelled: \{ block: GRAY_BLOCK, swatch: GRAY_SWATCH, chip: GRAY_CHIP, icon: X, label: "statusCancelled", struck: true \}/);
  for (const [file, code] of Object.entries(UI_FILES)) {
    assert.doesNotMatch(code, /\b(green|blue|amber|purple|emerald|indigo|pink|rose|teal|sky)-\d{2,3}\b/, file);
    assert.doesNotMatch(code, /className=\{?[`"][^`"]*#[0-9a-fA-F]{3,6}/, file);
    // No text-white on a primary fill: the brand's own readable text.
    assert.doesNotMatch(code, /bg-primary [^"`]*text-white/, file);
  }
});

test("D6: with Google the block, the legend and the chip take Google's tone in an inline style, from one rule", () => {
  assert.match(STYLE, /return \{ className: GOOGLE_EDGE\[part\], style: \{ backgroundColor: fill\.hex, color: fill\.text \} \};/);
  assert.match(BLOCK, /const fill = useStateFill\(look, ownColor\);/);
  assert.match(BLOCK, /const paint = paintOf\(look, fill, "block"\);/);
  assert.equal((BLOCK.match(/\$\{paint\.className\}`\} style=\{paint\.style\}/g) ?? []).length, 2);
  assert.match(LEGEND, /paintOf\(look, stateFillOf\(look, colors, null\), "swatch"\)/);
  // The chip of the list and the panel uses the calendar's look, icon and the visit's own color.
  assert.match(PARTS, /const look = lookOf\(\{ \.\.\.appt, deletedAt: null \}\);/);
  assert.match(PARTS, /paintOf\(look, stateFillOf\(look, colors, appt\.calendarColor\?\.colorId \?\? null\), "chip"\)/);
});

test("the icon and the word of the state stay beside the color (color is never the only signal)", () => {
  assert.match(BLOCK, /<Icon size=\{11\}/);
  assert.match(BLOCK, /<span className="sr-only">\{word\}<\/span>/);
  assert.match(PARTS, /<LookIcon size=\{12\} className="shrink-0" aria-hidden="true" \/>/);
  assert.match(LEGEND, /<Icon size=\{10\} \/>/);
});

test("the module goes together: the page and the calendar hand the answer's colors to every piece", () => {
  assert.match(RANGE, /colors: parseAgendaColors\(d\.agendaColors\)/);
  assert.match(CALENDAR, /<AgendaColorsProvider value=\{data\?\.colors \?\? outerColors\}>/);
  assert.match(CITAS, /setAgendaColors\(parseAgendaColors\(data\.agendaColors\)\);/);
  assert.match(CITAS, /<AgendaColorsProvider value=\{agendaColors\}>/);
});

test("the agenda's colors: read only, this business's Google connection, nothing but the colors", () => {
  assert.match(ROUTE, /const agendaColors = await agendaColorsFor\(tenantId\);/);
  assert.match(ROUTE, /where: \{ tenantId_provider: \{ tenantId, provider: "GOOGLE" \} \},\s*select: \{ metadata: true \},/);
  assert.match(ROUTE, /return agendaColorsOf\(connection !== null, connection\?\.metadata \?\? null, tenant\?\.theme\?\.primaryColor \?\? null\);/);
  // Both answers carry it (the calendar's range and the list's page).
  assert.equal((ROUTE.match(/^\s+agendaColors,$/gm) ?? []).length, 2);
  // The field never carries the connection's secrets.
  const fn = ROUTE.slice(ROUTE.indexOf("async function agendaColorsFor"));
  assert.doesNotMatch(fn.slice(0, fn.indexOf("\n}\n")), /accessToken|refreshToken|email|connectedByUserId/);
});

test("D7 reversed (23-dic): \"Colores de citas\" is the window of Apps -> Google again; the business page has none", () => {
  // Apps opens the window from the Google card, and ?cancelSettings=1 opens it again (the agenda's link).
  assert.match(APPS, /import CalendarCancelSettings from "@\/components\/admin\/apps\/CalendarCancelSettings";/);
  assert.match(APPS, /const \[cancelSettingsOpen, setCancelSettingsOpen\] = useState\(false\);/);
  assert.match(APPS, /get\("cancelSettings"\) === "1"\) setCancelSettingsOpen\(true\);/);
  assert.match(APPS, /onClick=\{\(\) => setCancelSettingsOpen\(true\)\}/);
  assert.match(APPS, /\{cancelSettingsOpen && <CalendarCancelSettings onClose=\{\(\) => setCancelSettingsOpen\(false\)\} \/>\}/);
  // The agenda's icon leads to the window, not to the business page.
  assert.match(CITAS, /href="\/admin\/apps\?cancelSettings=1"/);
  // Nothing of the colors is left in the business page: no section, no icon, no jump to an anchor.
  for (const [name, source] of [["apps", APPS], ["citas", CITAS], ["negocio", NEGOCIO]] as const) {
    assert.doesNotMatch(source, /BUSINESS_COLORS_|business-colors-link|colores-citas/, `${name} still points to the old section`);
  }
  assert.doesNotMatch(NEGOCIO, /CalendarCancelSettings|colorsSection/);
  assert.equal(existsSync(join(process.cwd(), "src/lib/business-colors-link.ts")), false);
  // The button, the agenda's icon and the window's title say the same (owner, 23-dic).
  const es = read("src/i18n/es.ts");
  const block = es.slice(es.indexOf("cancelSettings: {"));
  assert.match(block, /^\s+open: "Colores de citas",\n\s+title: "Colores de citas",/m);
});

test("the window opens only with Google and for an administrator: any other answer is the load error", () => {
  // Apps shows the button on the Google card only, Apps is ADMIN only, and the agenda's icon needs both: the views
  // "connect your Google" and "only an administrator" had no way in, so they and their texts are gone.
  assert.match(SETTINGS, /if \(!res\.ok\) throw new Error\(String\(res\.status\)\);/);
  assert.doesNotMatch(SETTINGS, /no_google|read_only|noGoogleText|noGoogleLink|readOnlyText/);
  for (const file of ["src/i18n/es.ts", "src/i18n/en.ts", "src/i18n/types.ts"]) {
    assert.doesNotMatch(read(file), /\b(colorsSection|colorsSectionDesc|noGoogleText|noGoogleLink|readOnlyText)\b/, file);
  }
  assert.match(SETTINGS, /<CalendarLegend looks=\{PREVIEW_LOOKS\} title=\{copy\.previewTitle\} \/>/);
});

test("D8: the switch \"Pintar también mis citas importadas\" saves like the others, off when missing", () => {
  assert.match(SETTINGS, /paintImported: reply\.paintImported === true,/);
  assert.match(SETTINGS, /paintImported: next\.paintImported === true,/);
  assert.match(SETTINGS, /<SettingSwitch\s+titleId="paint-imported-title"[\s\S]{0,300}onChange=\{\(on\) => void choose\(withPaintImportedChoice\(shown, on\)\)\}/);
});

test("D9: the brush counts first and paints only after \"Sí, pintar\"; the codes are translated", () => {
  assert.match(REPAINT, /const res = await fetch\(REPAINT_URL, \{ cache: "no-store" \}\);/);
  // The only POST is in paint(), and paint() is only reached from the "Sí, pintar" button of the question.
  assert.equal((REPAINT.match(/method: "POST"/g) ?? []).length, 1);
  assert.match(REPAINT, /onClick=\{\(\) => void paint\(\)\} className=\{PRIMARY\}>\s*\{copy\.repaintYes\}/);
  assert.match(REPAINT, /onClick=\{\(\) => void count\(\)\}/);
  assert.match(REPAINT, /translateApiError\(t, reply\?\.error\) \?\? copy\.repaintError/);
  // Nothing left to paint: no "Sí" at all.
  assert.match(REPAINT, /\{state\.count\.total > 0 && \(/);
  // The screen says when more are left (at most 150 per press).
  assert.match(REPAINT, /fill\(copy\.repaintLeft, \{ count: state\.left \}\)/);
  for (const code of ["calendar_repaint_google_required", "calendar_repaint_rate_limited", "calendar_repaint_failed"]) {
    for (const lang of ["es", "en", "types"]) assert.match(read(`src/i18n/${lang}.ts`), new RegExp(`\\b${code}:`), `${lang} ${code}`);
  }
});

test("white label and no emojis in the new texts", () => {
  const texts = [read("src/i18n/es.ts"), read("src/i18n/en.ts")]
    .map((code) => code.slice(code.indexOf("        previewTitle:"), code.indexOf("        repaintError:") + 200))
    .join("\n");
  assert.doesNotMatch(texts, /Claude|Anthropic|OpenAI|GPT|OpenRouter|Evolution|n8n|Baileys/);
  assert.doesNotMatch(texts, new RegExp("\\p{Extended_Pictographic}", "u"));
});

// Browser view of 22-dic: three fixes found by looking at the screens.
test("on a Google tone the block's second lines are not faded (an 80% line fell under 4.5:1 on Basil and Peacock)", () => {
  assert.match(BLOCK, /const faded = fill\.kind === "google" \? "" : /);
  assert.doesNotMatch(BLOCK, /className="[^"]*\bopacity-\d{2}\b/);
  assert.match(BLOCK, /agenda-event-service truncate \$\{faded/);
});
