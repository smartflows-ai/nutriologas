// src/lib/chat-react-rules.ts
// Ticket #250, rule 7: what the panel may react to, and with what. Pure and browser-safe (the screen and the route share
// it). Tests: tests/chat-react-rules.test.ts.

/** The six reactions the panel offers, in the order of the row. The emoji is the content that is sent. */
export const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;

const VARIATION_SELECTOR = /\uFE0F/g;
const bare = (emoji: string) => emoji.replace(VARIATION_SELECTOR, "");

/**
 * The emoji to send: one of the six in its canonical form, or "" to remove the reaction. Anything else is null (refuse).
 * A heart with or without its variation selector is the same heart; no other normalisation is done, so nothing the
 * client sends beyond the six can reach the connection.
 */
export function parseReactionEmoji(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value === "") return "";
  return REACTION_EMOJIS.find((emoji) => bare(emoji) === bare(value) && value.length <= emoji.length) ?? null;
}

/** Ids the app makes up for its own rows: they are not WhatsApp ids, so a reaction cannot point to them. */
const MADE_UP_KEY = /^(bot-|out-|owner-|local-)/;

/**
 * The WhatsApp id a reaction to this message must carry, or null when the message cannot be reacted to: a reaction
 * itself, or a row that only has an id the app made up (a bot reply whose real key was not noted yet, "out-", "owner-").
 */
export function reactableKeyOf(message: { keyId?: string | null; waKeyId?: string | null; type?: string | null }): string | null {
  if (message.type === "reaction") return null;
  const own = message.keyId;
  if (own && !MADE_UP_KEY.test(own)) return own;
  return message.waKeyId ? message.waKeyId : null;
}

/** Only a chat stored under a phone JID can be reacted to: a hidden-number chat has no number to send to. */
export function isReactableChatJid(jid: string | null | undefined): boolean {
  if (typeof jid !== "string" || !jid.endsWith("@s.whatsapp.net")) return false;
  return jid.replace("@s.whatsapp.net", "").replace(/\D/g, "").length >= 8;
}

/** The content line stored for a reaction (the same words whatsapp/sync stores): "Reacción 👍" or "Reacción eliminada". */
export function reactionLineOf(emoji: string): string {
  return emoji ? `Reacción ${emoji}` : "Reacción eliminada";
}
