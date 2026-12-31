// src/lib/reaction-confirm.ts
// A customer's thumbs-up (or OK / check) reaction confirms the visit whose confirmation request it is stuck to.
// Pure: no database, no network. The I/O lives in whatsapp/sync.
import { isClearConfirmation } from "@/lib/confirmation-words";
import { confirmationState, type ConfirmationFacts } from "@/lib/confirmation-state";

/** Our own confirmation request and the reaction are matched within this window (the echo can arrive late). */
export const REQUEST_MATCH_MS = 2 * 60_000;

/**
 * A heart on our request counts as a yes too (owner's decision, 2026-12-29). Only as a REACTION: as a written text
 * the heart is not a confirmation (`isClearConfirmation` is unchanged, so `bot/confirm` does not read it as a yes).
 */
const HEART_REACTIONS = new Set(["\u2764\uFE0F", "\u2764"]);

/** A yes reaction: a thumbs-up, OK, check or heart emoji. A removed reaction (empty text) and any other emoji do not. */
export function reactionIsYes(emoji: string | null | undefined): boolean {
  if (typeof emoji !== "string" || emoji.trim() === "") return false;
  const trimmed = emoji.trim();
  if (HEART_REACTIONS.has(trimmed)) return true;
  return isClearConfirmation(emoji);
}

/**
 * The visits a reaction confirms. Only a reaction to OUR message that asked for the confirmation (sent at the time the
 * visit was asked, within REQUEST_MATCH_MS), and only the visits still waiting. Anything else confirms nothing.
 */
export function visitsConfirmedByReaction<T extends ConfirmationFacts & { id: string; appointmentDate: Date }>(input: {
  emoji: string | null | undefined;
  target: { fromMe: boolean; timestamp: Date; content?: string | null } | null;
  visits: readonly T[];
  /** The visit's date and time as written to the customer, to tell apart visits asked at the same moment. */
  labelsOf?: (visit: T) => { date: string; time: string };
}): T[] {
  if (!reactionIsYes(input.emoji)) return [];
  if (!input.target || !input.target.fromMe) return [];
  const targetTime = input.target.timestamp.getTime();
  const asked = input.visits.filter((visit) => {
    if (confirmationState(visit) !== "waiting") return false;
    const asked = visit.confirmationRequestedAt;
    if (!asked) return false;
    return Math.abs(new Date(asked).getTime() - targetTime) <= REQUEST_MATCH_MS;
  });
  // The job asks several visits of one customer in the same run: the reacted message says which one it is about.
  const content = input.target.content ?? "";
  if (!input.labelsOf || !/\d{1,2}:\d{2}/.test(content)) return asked.length === 1 ? asked : [];
  const named = asked.filter((visit) => {
    const { date, time } = input.labelsOf!(visit);
    return content.includes(date) && content.includes(time);
  });
  return named.length === 1 ? named : [];
}
