// Plan colores-cita-espejo, part C (#255; owner D6, D10): the agenda paints each visit with the color of its state.
// With Google: the Google color of the state, or the visit's own color. Without Google: the brand's tones.
// Run: npx tsx --test tests/agenda-state-color.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { GOOGLE_EVENT_COLORS, textOnGoogleColor } from "../src/lib/calendar-color";
import { NO_COLORS, type CalendarColors } from "../src/lib/calendar-event-color";
import {
  BRAND_ONLY,
  agendaColorsFrom,
  agendaColorsOf,
  parseAgendaColors,
  stateFillOf,
  type AgendaColors,
} from "../src/lib/agenda-state-color";

const PINK = "#ffaca3";
// The business chose Pavo real for its visits, Albahaca for confirmed ones and keeps cancelled ones in Tomate.
const CHOSEN: CalendarColors = { cancel: { mode: "keep", colorId: "11" }, eventColorId: "7", confirmedColorId: "10" };
const GOOGLE: AgendaColors = agendaColorsFrom(CHOSEN, PINK);

test("with Google, each state takes the Google color the business chose for it", () => {
  assert.deepEqual(GOOGLE, { google: true, scheduledColorId: "7", confirmedColorId: "10", cancelledColorId: "11" });
  const id = (look: Parameters<typeof stateFillOf>[0]) => {
    const fill = stateFillOf(look, GOOGLE, null);
    return fill.kind === "google" ? fill.colorId : null;
  };
  assert.equal(id("scheduled"), "7");
  // Google has no fourth state color: "Esperando respuesta" shares the visits' color (icon and word tell them apart).
  assert.equal(id("waiting"), "7");
  assert.equal(id("confirmed"), "10");
  assert.equal(id("cancelled"), "11");
});

test("with Google, the fill carries Google's tone and a readable text color", () => {
  const fill = stateFillOf("confirmed", GOOGLE, null);
  assert.equal(fill.kind, "google");
  if (fill.kind !== "google") return;
  assert.equal(fill.hex, GOOGLE_EVENT_COLORS["10"]);
  assert.equal(fill.text, textOnGoogleColor("10"));
});

test("no confirmed color chosen: the one Google paints, the tone nearest to the brand", () => {
  const colors = agendaColorsFrom({ ...CHOSEN, confirmedColorId: null }, PINK);
  // Pink is Flamenco (4) in Google, as the confirm paints it.
  assert.equal(colors.confirmedColorId, "4");
  // No brand color either: no Google color for confirmed, the brand's tone instead.
  const none = agendaColorsFrom({ ...CHOSEN, confirmedColorId: null }, null);
  assert.equal(none.confirmedColorId, null);
  assert.deepEqual(stateFillOf("confirmed", none, null), { kind: "brand" });
});

test("\"Sin color\" for the visits: scheduled and waiting fall back to the brand's soft tone", () => {
  const colors = agendaColorsFrom({ ...CHOSEN, eventColorId: null }, PINK);
  assert.equal(colors.scheduledColorId, null);
  assert.deepEqual(stateFillOf("scheduled", colors, null), { kind: "brand" });
  assert.deepEqual(stateFillOf("waiting", colors, null), { kind: "brand" });
});

test("cancel with \"Eliminar\": the event is gone, so the cancelled visit is the brand's gray", () => {
  const colors = agendaColorsFrom({ ...CHOSEN, cancel: { mode: "delete" } }, PINK);
  assert.equal(colors.cancelledColorId, null);
  assert.deepEqual(stateFillOf("cancelled", colors, null), { kind: "brand" });
});

test("the visit's own color wins on an active visit, never on a cancelled one", () => {
  for (const look of ["scheduled", "waiting", "confirmed"] as const) {
    const fill = stateFillOf(look, GOOGLE, "3");
    assert.equal(fill.kind === "google" ? fill.colorId : null, "3", look);
  }
  const cancelled = stateFillOf("cancelled", GOOGLE, "3");
  assert.equal(cancelled.kind === "google" ? cancelled.colorId : null, "11");
  // An unknown own color is ignored: the state color stays.
  const odd = stateFillOf("scheduled", GOOGLE, "99");
  assert.equal(odd.kind === "google" ? odd.colorId : null, "7");
});

test("attended, no-show, calendar events and deleted rows keep their neutral look, with or without Google", () => {
  for (const look of ["completed", "no_show", "in_calendar", "cancelled_in_calendar", "deleted"] as const) {
    assert.deepEqual(stateFillOf(look, GOOGLE, "3"), { kind: "brand" }, look);
    assert.deepEqual(stateFillOf(look, BRAND_ONLY, null), { kind: "brand" }, look);
  }
});

test("without Google, every state is the brand's tone, even with an own color left over", () => {
  for (const look of ["scheduled", "waiting", "confirmed", "cancelled"] as const) {
    assert.deepEqual(stateFillOf(look, BRAND_ONLY, "3"), { kind: "brand" }, look);
  }
  assert.deepEqual(agendaColorsOf(false, { eventColorId: "7" }, PINK), BRAND_ONLY);
});

test("agendaColorsOf reads the Google connection's settings like the paint does", () => {
  const metadata = { cancelEventMode: "keep", cancelColorId: "8", eventColorId: "2", confirmedColorId: "9" };
  assert.deepEqual(agendaColorsOf(true, metadata, PINK), { google: true, scheduledColorId: "2", confirmedColorId: "9", cancelledColorId: "8" });
  // Connected with nothing chosen: the calendar's own color, the brand tone for confirmed, cancel deletes.
  assert.deepEqual(agendaColorsOf(true, null, PINK), agendaColorsFrom(NO_COLORS, PINK));
  assert.deepEqual(agendaColorsOf(true, null, PINK), { google: true, scheduledColorId: null, confirmedColorId: "4", cancelledColorId: null });
});

test("the screen trusts only Google's ids from the answer; anything else is the brand", () => {
  assert.deepEqual(parseAgendaColors(undefined), BRAND_ONLY);
  assert.deepEqual(parseAgendaColors("x"), BRAND_ONLY);
  assert.deepEqual(parseAgendaColors({ google: "yes" }), BRAND_ONLY);
  assert.deepEqual(
    parseAgendaColors({ google: true, scheduledColorId: "7", confirmedColorId: "#ff0000", cancelledColorId: 11 }),
    { google: true, scheduledColorId: "7", confirmedColorId: null, cancelledColorId: null },
  );
});

/** WCAG contrast ratio of two "#rrggbb" colors. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, b2] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("the text on each of Google's 11 colors reads at 4.5:1 or more (WCAG AA)", () => {
  assert.equal(Object.keys(GOOGLE_EVENT_COLORS).length, 11);
  for (const [id, hex] of Object.entries(GOOGLE_EVENT_COLORS)) {
    const text = textOnGoogleColor(id);
    assert.ok(text, id);
    const ratio = contrast(hex, text as string);
    assert.ok(ratio >= 4.5, `${id} ${hex} on ${text}: ${ratio.toFixed(2)}`);
  }
  assert.equal(textOnGoogleColor("12"), null);
});
