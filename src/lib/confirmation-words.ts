// src/lib/confirmation-words.ts
// Recognizes a clear "sí" in a customer's reply. Pure, no I/O.
// Lives outside the route file: Next.js route files may only export route handlers and config.

const CONFIRM_WORDS = /^(si|confirmo|confirmada|confirmado|ok|okay|de acuerdo|claro|perfecto|va|sale|dale|sip|simon|listo|yes|yep|yeah|sure)\b/;
const NOT_A_CONFIRMATION = /\b(no|cancel|cambi|mover|reagend|otra|otro|despues|luego|pero)/;
const MAX_WORDS = 5;

/** A thumbs-up, OK or check emoji (any skin tone) and nothing else: a yes in a chat. */
// Built with RegExp so the unicode flag is not checked against the project's compile target.
const CONFIRM_EMOJI_ONLY = new RegExp("^[\\s\\u{1F44D}\\u{1F44C}\\u{2705}\\u{1F3FB}-\\u{1F3FF}\\u{FE0F}]+$", "u");
const CONFIRM_EMOJI = new RegExp("[\\u{1F44D}\\u{1F44C}\\u{2705}]", "u");

/** A short reply that clearly says yes and nothing about changing or cancelling. */
export function isClearConfirmation(text: string): boolean {
  if (/[?¿]/.test(text)) return false;
  if (CONFIRM_EMOJI_ONLY.test(text)) return CONFIRM_EMOJI.test(text);
  const normalized = text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized || normalized.split(" ").length > MAX_WORDS) return false;
  if (NOT_A_CONFIRMATION.test(normalized)) return false;
  return CONFIRM_WORDS.test(normalized);
}
