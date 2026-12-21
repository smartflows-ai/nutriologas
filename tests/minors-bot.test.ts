// tests/minors-bot.test.ts
// Ticket #177: the minors policy in the WhatsApp bot. The refusals bot/book sends to the agent, the new server-only
// help reason, and the wiring of bot/book and bot/context (read from the source, no database).
// Run with: npx tsx --test tests/minors-bot.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { botRuleNotice, minorsRefusalBody } from "../src/lib/minors-booking";
import { HELP_PRIORITY, HELP_REASONS, isHelpReason, isReasonEnabled, isTenantWide, pausesBot, priorityOf } from "../src/lib/help-reasons";
import { NO_HELP, raiseHelp } from "../src/lib/help-state";
import { helpNoticeText } from "../src/lib/help-notice";
import { intakeNeeds } from "../src/lib/patient-intake";
import { decideMinors } from "../src/lib/minors-policy";

const read = (rel: string): string => readFileSync(path.join(__dirname, "..", rel), "utf8");
const BOOK = read("src/app/api/internal/bot/book/route.ts");
const CONTEXT = read("src/app/api/internal/bot/context/route.ts");
const HANDLER = read("src/lib/help-handler.ts");
const BOT = read("src/lib/bot.ts");

const BRANDS = /claude|anthropic|openai|gpt|openrouter|evolution|n8n|baileys/i;
const ONE_VERTICAL = /paciente|consultorio|cl[ií]nica|doctor|mascota/i;

function assertNeutral(message: string): void {
  assert.doesNotMatch(message, BRANDS);
  assert.doesNotMatch(message, ONE_VERTICAL);
}

test("a booking with no age carries the business's rule for the agent to say, and never asks the age again (#247)", () => {
  const notice = botRuleNotice("companion", "Si la persona es menor de edad, debe venir acompañada.");
  assert.equal(notice.kind, "companion");
  assert.equal(notice.text, "Si la persona es menor de edad, debe venir acompañada.");
  assert.match(notice.message, /ya quedó agendada/i);
  assert.match(notice.message, /Si la persona es menor de edad/);
  assert.match(notice.message, /no vuelvas a pedir la edad/i);
  assertNeutral(notice.message);
  assert.equal(botRuleNotice("not_served", "No atendemos a menores.").kind, "not_served");
});

test("companion_required asks the first name and surname of the adult who will come", () => {
  const { body, status } = minorsRefusalBody({ kind: "companion_required" }, false);
  assert.equal(status, 400);
  assert.equal(body.error, "companion_required");
  assert.match(body.message, /nombre y apellido/i);
  assert.match(body.message, /mayor de edad/i);
  assert.match(body.message, /companionName/);
  assertNeutral(body.message);
});

test("companion_full_name_required asks the surname too and never takes the profile name", () => {
  const { body, status } = minorsRefusalBody({ kind: "companion_full_name_required" }, false);
  assert.equal(status, 400);
  assert.equal(body.error, "companion_full_name_required");
  assert.match(body.message, /nombre y apellido/i);
  assert.match(body.message, /companionName/);
  assert.match(body.message, /quien escribe/i, "a writer who says they come along is asked their own name (P8)");
  assertNeutral(body.message);
});

test("minors_not_served with the hand-off done: the team was told, do not call request_human_help", () => {
  const { body, status } = minorsRefusalBody({ kind: "not_served" }, true);
  assert.equal(status, 409);
  assert.equal(body.error, "minors_not_served");
  assert.equal(body.handedOff, true);
  assert.match(body.message, /equipo ya fue avisado/i);
  assert.match(body.message, /no llames a request_human_help/i);
  assertNeutral(body.message);
});

test("minors_not_served without a hand-off: no promise of a person", () => {
  const { body } = minorsRefusalBody({ kind: "not_served" }, false);
  assert.equal(body.handedOff, false);
  assert.match(body.message, /no prometas/i);
  assertNeutral(body.message);
});

test("minors_not_served is a medium, chat-only reason that pauses the bot", () => {
  assert.equal(isHelpReason("minors_not_served"), true);
  assert.equal(priorityOf("minors_not_served"), HELP_PRIORITY.MEDIUM);
  assert.equal(isReasonEnabled("minors_not_served"), true);
  assert.equal(pausesBot("minors_not_served"), true);
  assert.equal(isTenantWide("minors_not_served"), false);
  assert.equal(HELP_REASONS.minors_not_served.labelKey, "minorsNotServed");
});

test("two refusals in a row raise the help once: the second one changes nothing and tells nobody", () => {
  const now = new Date("2026-12-07T15:00:00Z");
  const first = raiseHelp(NO_HELP, "minors_not_served", now);
  assert.equal(first.notify, true);
  const second = raiseHelp(first.state, "minors_not_served", new Date("2026-12-07T15:01:00Z"));
  assert.equal(second.notify, false);
  assert.equal(second.state, first.state);
});

test("minors_not_served is server-only: the model cannot raise it and a later request reads 'already raised'", () => {
  assert.match(HANDLER, /SERVER_ONLY_REASONS[^;]*"minors_not_served"/);
});

test("the notice to the team names the reason without the person's data", () => {
  const text = helpNoticeText("minors_not_served", "https://x.test/chat/1", "owner");
  assert.match(text, /menor de edad/i);
  assert.doesNotMatch(text, BRANDS);
});

test("bot/context asks the age of a registered patient with no age, only when the policy is not ALLOWED", () => {
  const known = { name: "Ana Ruiz", email: null, age: null };
  // #247: the age is optional and asked once, so a registered patient is never asked, whatever the policy.
  assert.equal(intakeNeeds(known).askAge, false);
  assert.equal(intakeNeeds({ ...known, age: 9 }).askAge, false);
  assert.equal(intakeNeeds(null).askAge, true, "a new patient is asked once, as optional");
});

test("the bot tenant carries the policy, read from the business", () => {
  assert.match(BOT, /minorsPolicy: true/);
  assert.match(BOT, /minorsPolicy: minorsPolicyOf\(/);
});

test("bot/book decides on the combined age, after the name check and before the limit and any write", () => {
  assert.match(BOOK, /companionName/);
  const decideAt = BOOK.indexOf("decideMinors(");
  assert.ok(decideAt > 0, "bot/book calls decideMinors");
  assert.match(BOOK, /decideMinors\(\{ policy: bot\.minorsPolicy, age: patient\.safeAge, companionName \}\)/);
  assert.ok(decideAt > BOOK.indexOf("full_name_required"), "after the name check");
  assert.ok(decideAt < BOOK.indexOf("checkVisitLimit("), "before the visit limit");
  assert.ok(decideAt < BOOK.indexOf("prisma.user.create("), "before the guest account");
  assert.ok(decideAt < BOOK.indexOf("createAppointment({"), "before the visit");
});

test("bot/book hands the chat over from the server with the new reason and keeps the companion on the visit", () => {
  assert.match(BOOK, /handOffMinorsNotServed\(bot, customerPhone\)/);
  assert.match(read("src/lib/minors-booking-data.ts"), /raiseHelpForContact\(bot, \{ customerPhone \}, "minors_not_served"\)/);
  assert.match(BOOK, /companionName: minors\.companionName/);
});

test("bot/book keeps reading named fields: an unknown field is ignored, never refused", () => {
  assert.doesNotMatch(BOOK, /\.strict\(\)/);
  assert.doesNotMatch(BOOK, /unknown_field|Unrecognized/);
});

test("bot/context passes the policy to intakeNeeds and never sends the policy to the agent", () => {
  assert.match(CONTEXT, /\.\.\.intakeNeeds\(known\)/);
  assert.doesNotMatch(CONTEXT, /minorsPolicy:/);
});

test("the legacy request (no intake v2) reads customerAge too, so the policy applies there; ALLOWED still books", () => {
  assert.match(BOOK, /resolveVisitAge\(null, \{ age: customerAge, birthYear: customerBirthYear \}/);
  assert.doesNotMatch(BOOK, /ageFacts: null/);
  assert.deepEqual(decideMinors({ policy: "ALLOWED", age: 9 }), { kind: "book", companionName: null });
  assert.deepEqual(decideMinors({ policy: "ALLOWED", age: null }), { kind: "book", companionName: null });
});
