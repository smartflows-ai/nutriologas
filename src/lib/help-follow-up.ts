// src/lib/help-follow-up.ts
// Whether a patient's message asks again about being attended ("¿ya me contestaron?", "nadie me responde", "sigo
// esperando"). On a chat marked handled, only such a message may reopen a help request: a message about something else
// (hours, a booking, a question) stays with the team's own pace. Pure: the text is normalized (no accents, lowercase)
// and matched against a short list of Spanish forms. A miss means "not a follow-up": nothing reopens.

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
