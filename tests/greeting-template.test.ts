// tests/greeting-template.test.ts
// Plan "saludo-responsable" v3 (owner, 15-dic): the WhatsApp assistant's greeting is a text the business writes in
// "Mensajes al cliente", like the reminder texts, with three tags: [Nombre del negocio], [Nombre del médico] and
// [Enlace de privacidad]. Left empty, today's greeting goes out. The privacy link is one more tag the business
// controls (owner's decision). The same rendered text is the fixed reply to "hola" and the agent's introduction.
// Run: npx tsx --test tests/greeting-template.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { buildGreetingReply, greetingText, ownGreetingText } from "../src/lib/greeting";
import { saveIssues, templateIssues, unfilledFields } from "../src/lib/reminder-template-rules";
import { firstCustomerTextProblem } from "../src/lib/customer-text-validation";

const URL = "https://consultorio-sol.example/privacidad";
const base = { language: "es", businessName: "Consultorio Sol", ownerName: "Dra. Luz Pérez", privacyUrl: URL };

test("empty field: today's greeting, word for word, with the privacy notice", () => {
  for (const stored of [null, undefined, "", "   "]) {
    assert.equal(
      greetingText({ ...base, stored }),
      `Hola, soy el asistente de WhatsApp de *Consultorio Sol*. ¿En qué te puedo ayudar?\n\nAviso de privacidad: ${URL}`,
    );
  }
});

test("empty field in English: today's English greeting", () => {
  assert.equal(
    greetingText({ ...base, language: "en", stored: null }),
    `Hi, I'm the WhatsApp assistant for *Consultorio Sol*. How can I help you?\n\nPrivacy notice: ${URL}`,
  );
});

test("the business's own text, with the person in charge exactly as written (title included)", () => {
  assert.equal(
    greetingText({ ...base, stored: "Hola, soy el asistente de WhatsApp de *[Nombre del médico]*. ¿En qué te puedo ayudar?" }),
    "Hola, soy el asistente de WhatsApp de *Dra. Luz Pérez*. ¿En qué te puedo ayudar?",
  );
});

test("the privacy link only goes out when the text uses its tag", () => {
  const withLink = greetingText({ ...base, stored: "Hola, te atiende el asistente de [Nombre del negocio].\nPrivacidad: [Enlace de privacidad]" });
  assert.equal(withLink, `Hola, te atiende el asistente de Consultorio Sol.\nPrivacidad: ${URL}`);
  const without = greetingText({ ...base, stored: "Hola, soy el asistente de [Nombre del negocio]." });
  assert.ok(!without.includes(URL));
});

test("English tags are accepted too", () => {
  assert.equal(
    greetingText({ ...base, language: "en", stored: "Hi, I'm the assistant for *[Owner name]*. [Privacy link]" }),
    `Hi, I'm the assistant for *Dra. Luz Pérez*. ${URL}`,
  );
});

test("a long name (80 characters) and another vertical go out whole", () => {
  const long = "Dr. " + "Juan Carlos de la Fuente Villaseñor".padEnd(76, "x");
  assert.equal(long.length, 80);
  const text = greetingText({ ...base, businessName: "Taller Ruiz", ownerName: long, stored: "Hola, soy el asistente de [Nombre del médico], de [Nombre del negocio]." });
  assert.equal(text, `Hola, soy el asistente de ${long}, de Taller Ruiz.`);
});

test("a stored text that uses the person in charge while that name is empty: the default goes out, never a gap", () => {
  const reasons: string[] = [];
  const text = greetingText({ ...base, ownerName: "  ", stored: "Hola, soy el asistente de *[Nombre del médico]*.", onFallback: (r) => reasons.push(r) });
  assert.ok(text.startsWith("Hola, soy el asistente de WhatsApp de *Consultorio Sol*."), text);
  assert.deepEqual(reasons, ["template_needs_owner_name"]);
});

test("a stored text with a tag the greeting cannot use: the default goes out", () => {
  const text = greetingText({ ...base, stored: "Hola, tu cita es el [Fecha]." });
  assert.ok(text.startsWith("Hola, soy el asistente de WhatsApp de *Consultorio Sol*."), text);
});

test("save rules: the greeting accepts only the business, the person in charge and the privacy link", () => {
  assert.deepEqual(saveIssues("Hola, soy [Nombre del negocio], [Nombre del médico]. [Enlace de privacidad]", "greeting"), []);
  assert.deepEqual(templateIssues("Hola [Nombre], tu cita es el [Fecha].", "greeting"), [
    { code: "template_tag_not_in_greeting", fragments: ["[Nombre]", "[Fecha]"] },
  ]);
  assert.equal(templateIssues("Hola [Inventado]", "greeting")[0].code, "template_unknown_tag");
  assert.equal(saveIssues("Hola, soy [Nombre del negocio]..", "greeting")[0].code, "template_double_period");
});

test("save rules: the privacy link is only for the greeting", () => {
  for (const kind of ["reminder", "confirmation", "cancellation"] as const) {
    const issues = templateIssues("Recordatorio en [Nombre del negocio]. [Enlace de privacidad]", kind);
    assert.ok(issues.some((i) => i.code === "template_privacy_link_greeting_only" && i.fragments[0] === "[Enlace de privacidad]"), kind);
  }
});

test("save rules: [Nombre del médico] in the greeting needs the name filled in (same rule as the reminders)", () => {
  assert.deepEqual(unfilledFields("Hola, soy [Nombre del médico].", { ownerName: "", hasLocation: false }), ["responsable"]);
  assert.deepEqual(unfilledFields("Hola, soy [Nombre del médico].", { ownerName: "Juan", hasLocation: false }), []);
});

test("wiring: one text for both introductions, saved in 'Mensajes al cliente'", () => {
  const bot = readFileSync("src/lib/bot.ts", "utf8");
  assert.match(bot, /greeting: greetingText\(greetingInput\)/);
  assert.match(bot, /introText: ownGreetingText\(greetingInput\)/);
  const route = readFileSync("src/app/api/internal/bot/context/route.ts", "utf8");
  assert.match(route, /buildGreetingReply\(\{[^}]*greeting: bot\.greeting/);
  assert.match(route, /introText: bot\.introText,/);
  assert.match(route, /tenantName: bot\.tenantName,/);
  const settings = readFileSync("src/app/api/tenants/reminders/route.ts", "utf8");
  assert.match(settings, /greetingTemplate: templateField,/);
  // The screen edits the greeting like any other text: one piece of the model, saved on its own through the same route.
  const model = readFileSync("src/components/admin/whatsapp/messages/messages-model.ts", "utf8");
  assert.match(model, /field: "greetingTemplate", kind: "greeting"/);
  const tab = readFileSync("src/components/admin/whatsapp/messages/MessagesTab.tsx", "utf8");
  assert.match(tab, /\[field\]: value/);
  // The two-option version is gone.
  assert.equal(existsSync("src/lib/bot-intro.ts"), false);
  assert.doesNotMatch(readFileSync("prisma/schema.prisma", "utf8"), /BotIntroName/);
});

test("length: the greeting has the same 600-character limit as the other texts (it ends up inside the agent's prompt)", () => {
  const long = "Hola, soy [Nombre del negocio]. " + "x".repeat(600);
  assert.equal(templateIssues(long, "greeting")[0].code, "template_too_long");
  assert.deepEqual(templateIssues("Hola, soy [Nombre del negocio].".padEnd(600, "."), "greeting").filter((i) => i.code === "template_too_long"), []);
  // A longer text stored before the check (or written around it) is never sent: the default goes out.
  const reasons: string[] = [];
  const text = greetingText({ ...base, stored: long, onFallback: (r) => reasons.push(r) });
  assert.ok(text.startsWith("Hola, soy el asistente de WhatsApp de *Consultorio Sol*."), text);
  assert.deepEqual(reasons, ["template_too_long"]);
  // The save route checks the greeting with the other texts through the shared firstCustomerTextProblem
  // (src/lib/customer-text-validation.ts, since 99af82d): a long greeting is refused there, before anything is saved.
  assert.equal(firstCustomerTextProblem({ greetingTemplate: long }), "template_too_long");
  const settings = readFileSync("src/app/api/tenants/reminders/route.ts", "utf8");
  assert.match(settings, /const problem = firstCustomerTextProblem\(data\);\s*if \(problem\) return apiError\(/);
});

test("the fixed reply to 'hola' is the business's greeting, or today's when it wrote none", () => {
  const route = readFileSync("src/app/api/internal/bot/context/route.ts", "utf8");
  assert.match(route, /buildGreetingReply\(\{ text, greeting: bot\.greeting \}\)/);
});

// fix/greeting-intro-own-only (owner, 16-dic, "Ajustar antes de publicar"): the agent gets introText only when the
// business wrote its own greeting and it can be sent. Without one, n8n keeps today's sentence (tenantName and
// privacyUrl), so a live business never starts introducing itself with "¿En qué te puedo ayudar?".
test("introText: no own greeting (empty, blank, invalid or owner name missing) means none, and 'hola' is today's", () => {
  const today = "Hola, soy el asistente de WhatsApp de *Consultorio Sol*. ¿En qué te puedo ayudar?\n\nAviso de privacidad: " + URL;
  const cases = [
    { stored: null },
    { stored: "   " },
    { stored: "Hola, tu cita es el [Fecha]." },
    { stored: "Hola, soy el asistente de *[Nombre del médico]*.", ownerName: "" },
  ];
  for (const c of cases) {
    const input = { ...base, ...c };
    assert.equal(ownGreetingText(input), null, JSON.stringify(c));
    assert.equal(buildGreetingReply({ text: "hola", greeting: greetingText(input) }), today, JSON.stringify(c));
  }
});

test("introText: an own greeting is the rendered text, and 'hola' answers with that same text", () => {
  const input = { ...base, stored: "Hola, soy el asistente de *[Nombre del médico]*.\nPrivacidad: [Enlace de privacidad]" };
  const own = "Hola, soy el asistente de *Dra. Luz Pérez*.\nPrivacidad: " + URL;
  assert.equal(ownGreetingText(input), own);
  assert.equal(greetingText(input), own);
  assert.equal(buildGreetingReply({ text: "hola", greeting: greetingText(input) }), own);
  // A business that wrote exactly today's text still counts as its own greeting.
  const copy = { ...base, stored: "Hola, soy el asistente de WhatsApp de *[Nombre del negocio]*. ¿En qué te puedo ayudar?" };
  assert.equal(ownGreetingText(copy), "Hola, soy el asistente de WhatsApp de *Consultorio Sol*. ¿En qué te puedo ayudar?");
});
