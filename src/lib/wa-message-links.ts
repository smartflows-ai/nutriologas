// src/lib/wa-message-links.ts
// Ticket #250: what a WhatsApp message says about OTHER messages. A quote (the message it answers) and a reaction (the
// message it is stuck to). Read by whatsapp/sync from the event the workflow forwards. Pure, no I/O.
//
// Where the quote lives is inferred, not seen in a run (2026-12-22): WhatsApp puts `contextInfo` inside the message
// type (extendedTextMessage, imageMessage...), and the connection may also copy it to `data.contextInfo`. Both places
// are read, the one inside the message first.

import { messageContentOf, unwrapWaMessage } from "@/lib/wa-message-content";

/** Longest preview of a quoted message that is stored (WhatsAppMessage.quotedPreview, VARCHAR(200)). */
export const QUOTE_PREVIEW_MAX = 200;

export interface MessageLinks {
  /** WhatsApp id of the message this one answers. */
  quotedKeyId: string | null;
  /** Short text of the quoted message: its text, its caption or the marker of its file type. */
  quotedPreview: string | null;
  /** Who wrote the quoted message: true the business, false the contact, null when it cannot be told. */
  quotedFromMe: boolean | null;
  /** WhatsApp id of the message a reaction is stuck to (also set when the reaction was removed). */
  reactionToKeyId: string | null;
}

const NO_LINKS: MessageLinks = { quotedKeyId: null, quotedPreview: null, quotedFromMe: null, reactionToKeyId: null };

type Part = Record<string, unknown>;

function asPart(value: unknown): Part | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Part) : null;
}

function textOf(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

/** The contextInfo that carries a quote, from inside the message (its own type first) or from outside it. */
function quoteContextOf(message: Part, outer: unknown): Part | null {
  const types = ["extendedTextMessage", ...Object.keys(message).filter((key) => key !== "extendedTextMessage" && key !== "reactionMessage")];
  for (const type of types) {
    const context = asPart(asPart(message[type])?.contextInfo);
    if (context && textOf(context.stanzaId)) return context;
  }
  const outside = asPart(outer);
  return outside && textOf(outside.stanzaId) ? outside : null;
}

function lastTenDigits(jid: string | null | undefined, suffix: string): string | null {
  if (typeof jid !== "string" || !jid.endsWith(suffix)) return null;
  const digits = jid.slice(0, -suffix.length).replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
}

const PHONE_SUFFIX = "@s.whatsapp.net";

/**
 * Who wrote the quoted message. The author's number is compared with the chat's number (last ten digits, so the 52 and
 * 521 forms of a Mexican number are the same): the same number is the contact, another phone number is the business.
 * An author that is not a phone number (a hidden-number id) or no author at all cannot be told: never guessed.
 */
function quotedFromMeOf(participant: unknown, chatJid: string): boolean | null {
  const author = lastTenDigits(typeof participant === "string" ? participant : null, PHONE_SUFFIX);
  const contact = lastTenDigits(chatJid, PHONE_SUFFIX);
  if (!author || !contact) return null;
  return author !== contact;
}

function previewOf(quoted: unknown): string | null {
  const part = asPart(quoted);
  if (!part || Object.keys(part).length === 0) return null;
  const text = messageContentOf(part);
  return Array.from(text).slice(0, QUOTE_PREVIEW_MAX).join("");
}

/**
 * The quote and the reaction link of a message. `message` is `data.message`, `outerContext` is `data.contextInfo`
 * (may be absent) and `chatJid` is the JID the chat is stored under.
 */
export function messageLinksOf(message: unknown, outerContext: unknown, chatJid: string): MessageLinks {
  const inner = unwrapWaMessage(message).message;
  const links: MessageLinks = { ...NO_LINKS };

  const reactionKey = asPart(asPart(inner.reactionMessage)?.key);
  const reactionTo = textOf(reactionKey?.id);
  if (reactionTo) links.reactionToKeyId = reactionTo;

  const context = quoteContextOf(inner, outerContext);
  if (context) {
    links.quotedKeyId = textOf(context.stanzaId);
    links.quotedPreview = previewOf(context.quotedMessage);
    links.quotedFromMe = quotedFromMeOf(context.participant, chatJid);
  }
  return links;
}

/**
 * The echo of a bot reply carries the real WhatsApp key; the bot stored its reply under a `bot-` key. The real key is
 * noted on that row (once), so a reaction or a quote that points to it finds the message. Null: nothing to write.
 */
export function echoPatchOf(botRow: { waKeyId: string | null }, echoKeyId: string): { waKeyId: string } | null {
  if (!echoKeyId || botRow.waKeyId) return null;
  return { waKeyId: echoKeyId };
}
