// src/lib/chat-reactions.ts
// Ticket #250 (rules 2, 3 and 4): reactions stuck to their message and quotes with their author, over the messages that
// are loaded in the open chat. Pure and browser-safe; tests/chat-reactions.test.ts.
//
// A reaction is stored as its own row (type "reaction") that points to a message through reactionToKeyId. A message is
// found by its keyId OR by the real WhatsApp key noted on a bot reply (waKeyId).

export interface ChatMsg {
  id?: string | null;
  keyId?: string | null;
  waKeyId?: string | null;
  type?: string | null;
  content?: unknown;
  fromMe?: boolean;
  timestamp?: string | Date | null;
  reactionToKeyId?: string | null;
  quotedKeyId?: string | null;
  quotedPreview?: string | null;
  quotedFromMe?: boolean | null;
}

export interface ReactionPill {
  emoji: string;
  count: number;
  /** The business put this emoji (a person of the team, from the panel or the phone). */
  mine: boolean;
}

export type QuoteAuthor = "business" | "contact" | "unknown";

export interface QuoteView<T extends ChatMsg> {
  author: QuoteAuthor;
  /** The quoted message when it is loaded: the box can jump to it. */
  original: T | null;
  /** The short text saved with the quote; null when the connection did not carry one. */
  preview: string | null;
}

const REACTION_TYPE = "reaction";
const REACTION_PREFIX = "Reacción ";

/** The emoji of a stored reaction line ("Reacción 👍"); empty for a removed reaction. */
export function reactionEmojiOf(content: unknown): string {
  if (typeof content !== "string") return "";
  const rest = content.startsWith(REACTION_PREFIX) ? content.slice(REACTION_PREFIX.length).trim() : content.trim();
  return rest === "eliminada" ? "" : rest;
}

function timeOf(message: ChatMsg): number {
  const value = message.timestamp;
  const ms = value instanceof Date ? value.getTime() : typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isFinite(ms) ? ms : 0;
}

export interface ChatView<T extends ChatMsg> {
  /** The messages to draw, in order: reactions that are stuck to a loaded message are left out. */
  rows: T[];
  /** The pills of one message, by its id. */
  pillsOf: (messageId: string | null | undefined) => ReactionPill[];
  /** A loaded message (never a reaction) by the key a quote or a reaction points to. */
  originalOf: (key: string | null | undefined) => T | null;
}

export function groupChatMessages<T extends ChatMsg>(messages: readonly T[]): ChatView<T> {
  const byKey = new Map<string, T>();
  for (const message of messages) {
    if (message.type === REACTION_TYPE) continue;
    if (message.keyId && !byKey.has(message.keyId)) byKey.set(message.keyId, message);
    if (message.waKeyId && !byKey.has(message.waKeyId)) byKey.set(message.waKeyId, message);
  }

  // One reaction per person and message: the newest wins (a later row wins a tie).
  const newest = new Map<string, { message: T; index: number }>();
  const attached = new Set<T>();
  messages.forEach((message, index) => {
    if (message.type !== REACTION_TYPE || !message.reactionToKeyId) return;
    const target = byKey.get(message.reactionToKeyId);
    if (!target?.id) return;
    attached.add(message);
    const slot = `${target.id}|${message.fromMe ? "business" : "contact"}`;
    const current = newest.get(slot);
    if (!current || timeOf(message) >= timeOf(current.message)) newest.set(slot, { message, index });
  });

  const pills = new Map<string, ReactionPill[]>();
  for (const [slot, { message }] of Array.from(newest)) {
    const emoji = reactionEmojiOf(message.content);
    if (!emoji) continue;
    const targetId = slot.slice(0, slot.lastIndexOf("|"));
    const list = pills.get(targetId) ?? [];
    const existing = list.find((pill) => pill.emoji === emoji);
    if (existing) {
      existing.count += 1;
      existing.mine = existing.mine || !!message.fromMe;
    } else {
      list.push({ emoji, count: 1, mine: !!message.fromMe });
    }
    pills.set(targetId, list);
  }

  return {
    rows: messages.filter((message) => !attached.has(message)),
    pillsOf: (messageId) => (messageId ? (pills.get(messageId) ?? []).map((pill) => ({ ...pill })) : []),
    originalOf: (key) => (key ? (byKey.get(key) ?? null) : null),
  };
}

/**
 * The quote of a message and who wrote what it quotes. With the original loaded, its own side decides ("Tú" for the
 * business, the team and the bot: all of them are fromMe). Without it, the side saved when the message arrived
 * (quotedFromMe) decides, and when that is unknown the author stays unknown: it is never guessed.
 */
export function quoteViewOf<T extends ChatMsg>(message: T, originalOf: ChatView<T>["originalOf"]): QuoteView<T> | null {
  if (!message.quotedKeyId) return null;
  const original = originalOf(message.quotedKeyId);
  let author: QuoteAuthor = "unknown";
  if (original) author = original.fromMe ? "business" : "contact";
  else if (message.quotedFromMe === true) author = "business";
  else if (message.quotedFromMe === false) author = "contact";
  return { author, original, preview: message.quotedPreview ?? null };
}
