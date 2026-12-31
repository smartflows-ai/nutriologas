// With two or more visits to confirm, only the one the customer points at is confirmed.
// Run: npx tsx --test tests/confirmation-choice.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { isQuestionAbout, parseChoice, whichVisitQuestion } from "../src/lib/confirmation-choice";
import { visitsConfirmedByReaction } from "../src/lib/reaction-confirm";
import { askDeadline } from "../src/lib/confirmation-state";
import { es } from "../src/i18n/es";
import { en } from "../src/i18n/en";

const VISITS = [
  { date: "lunes, 9 de noviembre", time: "10:00 a.m.", service: "Consulta" },
  { date: "lunes, 9 de noviembre", time: "4:00 p.m.", service: "Consulta" },
  { date: "viernes, 13 de noviembre", time: "10:00 a.m.", service: "Baño", who: "Luna" },
];

for (const [language, texts] of [["es", es.customerMessages], ["en", en.customerMessages]] as const) {
  test(`${language}: the question lists every visit and is recognised as about them, not about others`, () => {
    const question = whichVisitQuestion(VISITS, texts);
    assert.match(question, /^1\. |\n1\. /);
    assert.match(question, /3\. viernes/);
    assert.ok(isQuestionAbout(question, VISITS, texts));
    // One was added, moved or cancelled since: the numbers no longer mean the same.
    assert.ok(!isQuestionAbout(question, [VISITS[0], { ...VISITS[1], time: "5:00 p.m." }, VISITS[2]], texts));
    assert.ok(!isQuestionAbout(question, [VISITS[1], VISITS[0], VISITS[2]], texts));
    assert.ok(!isQuestionAbout("Gracias, te esperamos", VISITS, texts));
    assert.ok(!isQuestionAbout(null, VISITS, texts));
  });
}

test("an answer names one, all, or nothing", () => {
  for (const [answer, expected] of [
    ["1", [0]], ["2.", [1]], ["la 3", [2]], ["El 2", [1]], ["#1", [0]], ["cita 2", [1]], ["number 3", [2]],
    ["todas", [0, 1, 2]], ["TODAS", [0, 1, 2]], ["las dos", [0, 1, 2]], ["all", [0, 1, 2]],
    ["4", null], ["0", null], ["si", null], ["sí", null], ["1 y 2", null], ["no puedo la 1", null], ["a las 10", null], ["", null],
  ] as const) {
    assert.deepEqual(parseChoice(answer, 3), expected, answer);
  }
});

const AT = new Date("2026-11-08T16:00:00.000Z");
const asked = (id: string, iso: string) => ({
  id, appointmentDate: new Date(iso), confirmationRequestedAt: AT, confirmationDeadlineAt: null,
  customerConfirmedAt: null, autoReleasedAt: null, timeSetAt: null,
});
const two = [asked("a", "2026-11-09T16:00:00.000Z"), asked("b", "2026-11-09T22:00:00.000Z")];
const labelsOf = (v: { id: string }) => (v.id === "a" ? VISITS[0] : VISITS[1]);
const react = (content: string | null) =>
  visitsConfirmedByReaction({ emoji: "👍", target: { fromMe: true, timestamp: AT, content }, visits: two, labelsOf }).map((v) => v.id);

test("a thumbs up on one of two requests sent in the same run confirms only the visit that message names", () => {
  assert.deepEqual(react("Tu cita: lunes, 9 de noviembre, 4:00 p.m."), ["b"]);
  assert.deepEqual(react("Tu cita: lunes, 9 de noviembre, 10:00 a.m."), ["a"]);
  assert.deepEqual(react("¿Confirmas tu cita?"), [], "the message does not say which: none");
  assert.deepEqual(react(null), []);
  assert.deepEqual(react("Tu cita: lunes, 9 de noviembre, 7:00 p.m."), []);
});

test("a deadline is stated only when the visit can be released at it", () => {
  const settings = { confirmationRequired: true, autoReleaseEnabled: true, confirmationDeadlineMinutes: 120, timeZone: "America/Mexico_City", quietHoursStartMin: 0, quietHoursEndMin: 0 };
  const appointmentDate = new Date("2026-11-09T18:00:00.000Z");
  const now = new Date("2026-11-08T18:00:00.000Z");
  const ask = (over: Partial<typeof settings> = {}, imported = false, at = now) =>
    askDeadline({ settings: { ...settings, ...over }, appointmentDate, now: at, imported })?.toISOString() ?? null;
  assert.equal(ask(), "2026-11-09T16:00:00.000Z");
  assert.equal(ask({ autoReleaseEnabled: false }), null);
  assert.equal(ask({ confirmationRequired: false }), null);
  assert.equal(ask({}, true), null);
  assert.equal(ask({}, false, new Date("2026-11-09T15:50:00.000Z")), null, "10 minutes are not enough to answer");
});
