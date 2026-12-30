// src/lib/bot-turn.ts
// One reply per turn (plan fix/bot-un-solo-turno). Which customer messages the bot answers, when, and which ids it
// marks as answered. Pure: no I/O. The route /bot/pending reads the messages and the lock; the lock lives in
// bot-turn-data.ts.
//
// Rules:
// - Only customer text counts: a reaction, a placeholder ("[Imagen]") or a message from the business is not input.
// - "Pending" = customer input after the last message a PERSON of the business wrote, not answered yet, and at most 15
//   minutes old (an old message is not answered days later).
// - Quiet window: the newest pending message must be QUIET_SECONDS old before anyone answers, so a customer who types
//   in several bursts gets one reply.
// - Only the run of the newest message answers, with every pending message at once. Earlier runs skip.
// - While another reply holds the lock the run waits for it to end, then checks again.

export const QUIET_SECONDS = 8;
/** Longest a lock may hold. A reply that never reaches sync releases the chat by itself after this. */
export const LOCK_SECONDS = 150;
/**
 * While another reply holds the lock, a waiting run checks again every LOCK_POLL_SECONDS. The lock is freed when that
 * reply is stored (whatsapp/sync), so waiting for its expiry would cost the whole LOCK_SECONDS for nothing.
 */
export const LOCK_POLL_SECONDS = 2;
/**
 * Waits before a run gives up. The no-reply alert takes over after that. 60 waits of 2 s cover a reply of two minutes
 * (the slowest reply measured was 87 s), so a normal reply never ends a waiting run.
 */
export const MAX_WAITS = 60;
/** Pending window: a customer message older than this is not answered any more. */
export const PENDING_MINUTES = 15;
/** Answered ids kept per chat. Enough for any real burst; older ids are never needed again. */
export const MAX_ANSWERED_IDS = 50;

export interface TurnMessage {
  keyId: string;
  content: string;
  type: string;
  fromMe: boolean;
  timestamp: Date;
}

const PLACEHOLDER = /^\[/;
const REACTION_TEXT = /^Reacci/;

/** Customer text the bot may answer: not a reaction, not a placeholder, not a file, not the business's own. */
export function isReplyInput(m: TurnMessage): boolean {
  if (m.fromMe) return false;
  if (m.type === "reaction") return false;
  if (REACTION_TEXT.test(m.content)) return false;
  if (PLACEHOLDER.test(m.content)) return false;
  return m.content.trim() !== "";
}

/**
 * Customer input waiting for an answer, in time order. `messages` may be in any order and may include every chat of
 * the contact; `answered` holds the keyIds already answered.
 */
export function pendingInput(messages: readonly TurnMessage[], answered: ReadonlySet<string>, now: Date): TurnMessage[] {
  const sorted = [...messages].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  let lastHuman = -Infinity;
  for (const m of sorted) {
    if (m.fromMe && !m.keyId.startsWith("bot-") && !REACTION_TEXT.test(m.content)) {
      lastHuman = m.timestamp.getTime();
    }
  }
  const floor = now.getTime() - PENDING_MINUTES * 60_000;
  return sorted.filter(
    (m) =>
      isReplyInput(m) &&
      !answered.has(m.keyId) &&
      m.timestamp.getTime() > lastHuman &&
      m.timestamp.getTime() >= floor,
  );
}

export type TurnDecision =
  | { action: "answer"; covers: string[] }
  | { action: "wait"; waitSeconds: number }
  | { action: "skip" };

/**
 * What this run does. `keyId` is the message this run was started for. `lockedUntil` is the end of another reply's
 * lock, or null. `waits` is how many times this run already waited.
 */
export function decideTurn(input: {
  pending: readonly TurnMessage[];
  keyId: string;
  now: Date;
  lockedUntil: Date | null;
  waits: number;
}): TurnDecision {
  const { pending, keyId, now, lockedUntil, waits } = input;
  if (pending.length === 0) return { action: "skip" };
  if (waits >= MAX_WAITS) return { action: "skip" };

  if (lockedUntil && lockedUntil.getTime() > now.getTime()) {
    const untilExpiry = Math.max(1, Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000));
    return { action: "wait", waitSeconds: Math.min(LOCK_POLL_SECONDS, untilExpiry) };
  }

  const newest = pending[pending.length - 1];
  const quietLeft = newest.timestamp.getTime() + QUIET_SECONDS * 1000 - now.getTime();
  if (quietLeft > 0) return { action: "wait", waitSeconds: Math.ceil(quietLeft / 1000) };

  if (newest.keyId !== keyId) return { action: "skip" };
  return { action: "answer", covers: pending.map((m) => m.keyId) };
}

/** A chat's pause, as the route reads it: the bot switch and why it is off. */
export interface PauseFact {
  botEnabled: boolean;
  botPausedReason: string | null;
  helpRequestedAt: Date | null;
}

/**
 * Whether the bot may answer this contact, and the cut-off for what it may answer. A pause caused only by a file the
 * bot cannot read (`unsupported_media`) does not silence the texts the patient wrote BEFORE that file: they still get
 * one answer. Texts after it stay with the team. Any other pause (a person writing, a hand-off, opt-out) closes the
 * window, as before.
 */
export function answerWindowOf(chats: readonly PauseFact[]): { open: boolean; before: Date | null } {
  const paused = chats.filter((chat) => !chat.botEnabled);
  if (paused.length === 0) return { open: true, before: null };
  const onlyFiles = paused.every((chat) => chat.botPausedReason === "unsupported_media" && chat.helpRequestedAt !== null);
  if (!onlyFiles) return { open: false, before: null };
  const firstFile = Math.min(...paused.map((chat) => chat.helpRequestedAt!.getTime()));
  return { open: true, before: new Date(firstFile) };
}

/** Pending input written before the cut-off (or all of it when there is no cut-off). */
export function beforeCutOff(pending: readonly TurnMessage[], before: Date | null): TurnMessage[] {
  if (!before) return [...pending];
  return pending.filter((m) => m.timestamp.getTime() < before.getTime());
}

/** The answered ids after this turn, newest last, capped at MAX_ANSWERED_IDS. */
export function withAnswered(current: readonly string[], added: readonly string[]): string[] {
  const merged = [...current.filter((id) => !added.includes(id)), ...added];
  return merged.slice(-MAX_ANSWERED_IDS);
}
