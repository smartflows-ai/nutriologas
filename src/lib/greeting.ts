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

export interface GreetingInput {
  stored: string | null | undefined;
  language: string;
  businessName: string;
  ownerName: string | null | undefined;
  privacyUrl: string;
  onFallback?: (problem: string) => void;
}

function renderGreeting(template: string, input: GreetingInput): string {
  return renderTemplate(template, {
    servicio: "",
    fecha: "",
    hora: "",
    negocio: input.businessName,
    responsable: input.ownerName,
    privacidad: input.privacyUrl,
  });
}

/**
 * The greeting the business wrote in "Mensajes al cliente" (Tenant.greetingTemplate), rendered, or null when it wrote
 * none or its text cannot be sent (an invalid tag, too long, or [Nombre del médico] while that name is empty).
 * Tags: [Nombre del negocio], [Nombre del médico] (Tenant.ownerName, as written) and [Enlace de privacidad].
 * bot/context sends it to the agent as introText; null keeps n8n's own sentence (fix/greeting-intro-own-only).
 */
export function ownGreetingText(input: GreetingInput): string | null {
  if (!input.stored || input.stored.trim() === "") return null;
  const NONE = "";
  const template = usableTemplate(input.stored, "greeting", NONE, input.onFallback);
  if (template === NONE) return null;
  if (unfilledFields(template, { ownerName: input.ownerName, hasLocation: false }).length > 0) {
    input.onFallback?.("template_needs_owner_name");
    return null;
  }
  return renderGreeting(template, input);
}

/**
 * The fixed reply to "hola" (plan saludo-responsable): the business's own greeting (ownGreetingText) or, when it has
 * none, today's default of the business language, so the text never has a gap.
 */
export function greetingText(input: GreetingInput): string {
  return ownGreetingText(input) ?? renderGreeting(customerTexts(input.language).greetingTemplate, input);
}

/** Reply for a plain greeting: the greeting from greetingText, or null when the message is not a greeting. */
export function buildGreetingReply(input: { text: string; greeting: string }): string | null {
  return isPureGreeting(input.text) ? input.greeting : null;
}
