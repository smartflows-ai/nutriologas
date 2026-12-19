// src/lib/chat-unread.ts
// New messages per WhatsApp chat (plan importadas-mover-google, W2; owner, 2026-12-19). One count per chat for the
// whole team (WhatsAppChat.unreadCount, no SQL). Only a customer's new written message adds one; a reply written by a
// person of the business (not the bot, not the app) clears it, as in WhatsApp; opening the chat on a visible, focused
// page clears it too. Pure and browser-safe.

export const UNREAD_BADGE_MAX = 99;
/** WhatsAppMessage.type of a stored reaction (set by whatsapp/sync): a reaction is not a message to read. */
export const REACTION_MESSAGE_TYPE = "reaction";

export interface IncomingMessage {
  readonly fromMe: boolean;
  readonly isReaction: boolean;
  /** Stored for the first time now (a repeat of the same WhatsApp id is not new). */
  readonly isNew: boolean;
  /** Written by a person of the business from the phone or WhatsApp Web: not the bot, not an app message. */
  readonly personWrote: boolean;
}

export function unreadChange(message: IncomingMessage): "increment" | "reset" | "none" {
  if (message.isReaction || !message.isNew) return "none";
  if (!message.fromMe) return "increment";
  return message.personWrote ? "reset" : "none";
}

/** The badge: nothing at 0, the number, "99+" above 99. */
export function unreadBadgeText(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return "";
  return count > UNREAD_BADGE_MAX ? `${UNREAD_BADGE_MAX}+` : String(Math.floor(count));
}

/**
 * Where the "N mensajes no leídos" line goes: above the first of the last N customer messages; -1 for none.
 * Reactions are skipped, as in the count.
 */
export function unreadDividerIndex(messages: readonly { fromMe: boolean; type?: string }[], unread: number): number {
  if (unread <= 0 || messages.length === 0) return -1;
  let seen = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (!messages[i].fromMe && messages[i].type !== REACTION_MESSAGE_TYPE) seen++;
    if (seen === unread) return i;
  }
  return 0;
}

/** A reception PC left open on a chat must not clear it for everyone: only a visible, focused page marks it read. */
export function mayMarkRead(page: { visibility: string; focused: boolean }): boolean {
  return page.visibility === "visible" && page.focused;
}
