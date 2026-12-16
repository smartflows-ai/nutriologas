// src/lib/greeting.ts
// The bot's greeting: a plain greeting gets a fixed reply (no model call), and the bot introduces itself
// again when nobody (bot or owner) wrote to the contact in the last hours. Pure functions, no I/O.
import { customerTexts, renderTemplate, usableTemplate } from "@/lib/reminder-messages";
import { unfilledFields } from "@/lib/reminder-template-rules";

/** Silence after which the bot introduces itself again. */
export const INTRO_WINDOW_HOURS = 12;
const INTRO_WINDOW_MS = INTRO_WINDOW_HOURS * 60 * 60 * 1000;

// Normalized greetings (lowercase, no accents, no punctuation).
const GREETINGS = new Set([
  "hola",
  "hey",
  "hi",
  "hello",
  "buenas",
  "buen dia",
  "buenos dias",
  "buenas tardes",
  "buenas noches",
  "que tal",
  "hola buenas",
]);

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** True when the whole message is only a greeting ("hola", "buenas tardes!"). A question or a request is not. */
export function isPureGreeting(text: string): boolean {
  if (/[?¿]/.test(text)) return false;
  const normalized = normalize(text);
  if (!normalized || normalized.split(" ").length > 3) return false;
  return GREETINGS.has(normalized);
}

/** Introduce again when no message in the chat (from the bot or the owner) is newer than the window. */
export function introRequired(lastOutgoingAt: Date | null, now: Date = new Date()): boolean {
  if (!lastOutgoingAt) return true;
  return now.getTime() - lastOutgoingAt.getTime() >= INTRO_WINDOW_MS;
}

/**
 * The assistant's greeting, ready to send (plan saludo-responsable): the business's own text from "Mensajes al
 * cliente" (Tenant.greetingTemplate) when it can be sent, otherwise the default of the business language. Tags:
 * [Nombre del negocio], [Nombre del médico] (Tenant.ownerName, as written) and [Enlace de privacidad]. A stored text
 * that names the person in charge while that name is empty falls back to the default, so it never has a gap.
 * It is both the fixed reply to "hola" and the agent's introduction (bot/context sends it as introText).
 */
export function greetingText(input: {
  stored: string | null | undefined;
  language: string;
  businessName: string;
  ownerName: string | null | undefined;
  privacyUrl: string;
  onFallback?: (problem: string) => void;
}): string {
  const fallback = customerTexts(input.language).greetingTemplate;
  let template = usableTemplate(input.stored, "greeting", fallback, input.onFallback);
  if (template !== fallback && unfilledFields(template, { ownerName: input.ownerName, hasLocation: false }).length > 0) {
    input.onFallback?.("template_needs_owner_name");
    template = fallback;
  }
  return renderTemplate(template, {
    servicio: "",
    fecha: "",
    hora: "",
    negocio: input.businessName,
    responsable: input.ownerName,
    privacidad: input.privacyUrl,
  });
}

/** Reply for a plain greeting: the business's greeting (greetingText), or null when the message is not a greeting. */
export function buildGreetingReply(input: { text: string; greeting: string }): string | null {
  return isPureGreeting(input.text) ? input.greeting : null;
}
