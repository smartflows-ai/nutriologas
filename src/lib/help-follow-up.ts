// src/lib/help-follow-up.ts
// Which patient messages reopen the help alert of a chat marked handled. reopensHandledChat is the rule: any written
// message does, and only noise stays quiet (an acknowledgement, a reaction, a file alone). isAttentionFollowUp
// recognizes a message that asks again about being attended ("¿ya me contestaron?", "nadie me responde", "sigo
// esperando"); such a phrase is text like any other, so it reopens too. Pure: the text is normalized (no accents,
// lowercase) and matched against short lists of Spanish forms.

// Only a question counts for this form: "¿ya me contestaron?". A thank-you or a report ("gracias, ya me atendieron")
// says the opposite and must not reopen the request.
const QUESTION_PATTERN = /\b(ya|todavia|aun|sigo|seguimos)\b[^.?!]*\b(me|nos)\s+(contesto|contestaron|respondio|respondieron|atendio|atendieron|llamo|llamaron|escribio|escribieron|ayudo|ayudaron)\b/;

const FOLLOW_UP_PATTERNS: readonly RegExp[] = [
  // "no me respondió", "nadie me atiende", "ya nadie me contesta" (no present "llama": "no me llama la atención" is an idiom)
  /\b(no|nadie|ya\s+nadie)\s+(me|nos)\s+(contesta|contesto|contestaron|responde|respondio|respondieron|atiende|atendio|atendieron|llamo|llamaron|escribe|escribio|escribieron|ayuda|ayudo|ayudaron)\b/,
  // "sigo esperando", "seguimos sin respuesta"
  /\b(sigo|seguimos)\s+(esperando|sin\s+respuesta|sin\s+contestacion|sin\s+atencion)\b/,
  // "¿hay alguien?", "¿alguien me puede atender?", "¿alguien?"
  /\b(hay\s+alguien|alguien\s+(me|nos)\s+(puede|pueden)\s+(atender|contestar|responder|ayudar)|alguien\s*\?)/,
];

function normalize(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// A follow-up is a short message; capping the input keeps the patterns fast on a very long one.
const MAX_CHECKED_LENGTH = 500;

export function isAttentionFollowUp(text: string | null | undefined): boolean {
  if (!text) return false;
  const normalized = normalize(text.slice(0, MAX_CHECKED_LENGTH));
  const isQuestion = normalized.includes("?") || normalized.includes("¿");
  if (isQuestion && QUESTION_PATTERN.test(normalized)) return true;
  return FOLLOW_UP_PATTERNS.some((pattern) => pattern.test(normalized));
}

// A reaction or a file alone arrives as a placeholder ("Reacción: ...", "[Imagen]"): there is nothing to answer.
const PLACEHOLDER_PATTERN = /^(Reacci|\[)/;

// Words that, alone, only close a conversation ("gracias", "ok, perfecto", "va", "listo"). One word outside this list
// makes the message a real one, so "ok pero necesito cambiar mi cita" is never noise.
const ACKNOWLEDGEMENT_WORDS: ReadonlySet<string> = new Set([
  "gracias", "muchas", "mil", "ok", "okay", "okey", "va", "vale", "listo", "lista", "perfecto", "perfecta", "enterado",
  "enterada", "entendido", "entendida", "de", "acuerdo", "excelente", "genial", "bueno", "sale", "super", "muy", "bien",
  "hasta", "luego", "saludos",
]);

function isAcknowledgement(text: string): boolean {
  // Text characters: Latin letters and digits (accents are already gone), and other scripts (Greek to Hangul). Anything
  // else (emoji, signs, spaces) only separates words.
  const words = normalize(text.slice(0, MAX_CHECKED_LENGTH)).split(/[^a-z0-9\u0370-\u1fff\u3040-\ud7ff]+/).filter(Boolean);
  // No words at all (a lone emoji or sign) says nothing the team needs to read. A number ("10:30") or a word in another
  // script is a real message: it is not in the list.
  return words.every((word) => ACKNOWLEDGEMENT_WORDS.has(word));
}

/**
 * Whether a patient's message may reopen the help alert of a chat marked handled. Any written message does, a
 * follow-up phrase included ("¿ya me atendieron?"); only noise is left out: an acknowledgement alone, a reaction, a
 * file alone or an empty message. A real message must never be lost, so a doubt answers true.
 */
export function reopensHandledChat(text: string | null | undefined): boolean {
  if (!text || !text.trim()) return false;
  if (PLACEHOLDER_PATTERN.test(text)) return false;
  return !isAcknowledgement(text);
}
