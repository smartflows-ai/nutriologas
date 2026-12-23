// src/lib/help-state.ts
// A chat's help state. It opens with a reason, goes up in priority, never goes down, and is cleared when somebody
// handles it. Pure: each call returns a new object, the I/O code only hands it to Prisma.
import { HELP_PRIORITY, isReasonEnabled, priorityOf, type HelpReason } from "@/lib/help-reasons";
import { isAttentionFollowUp } from "@/lib/help-follow-up";

export interface HelpState {
  readonly reason: HelpReason | null;
  readonly priority: number;
  readonly requestedAt: Date | null;
}

export const NO_HELP: HelpState = { reason: null, priority: HELP_PRIORITY.NONE, requestedAt: null };

export interface RaiseResult {
  readonly state: HelpState;
  /** True when the responder must be told: a new request, or one that went up in priority. */
  readonly notify: boolean;
}

export function raiseHelp(state: HelpState, reason: HelpReason, now: Date): RaiseResult {
  if (!isReasonEnabled(reason)) return { state, notify: false };
  const priority = priorityOf(reason);
  if (state.priority === HELP_PRIORITY.NONE) {
    return { state: { reason, priority, requestedAt: now }, notify: true };
  }
  if (priority > state.priority) {
    return { state: { reason, priority, requestedAt: state.requestedAt }, notify: true };
  }
  // Same or lower priority: nothing changes and nobody is told again. The same object comes back, so the caller saves
  // nothing, and a reason the server raised (booking_limit, unsupported_media...) stays final even when the 15-minute
  // job raises another reason of the same priority (see help-already-raised.ts).
  return { state, notify: false };
}

/**
 * Whether a customer message should be flagged on the chat as "wrote again". An open request with nobody in charge is
 * flagged at once. On a chat marked handled, only a message written after it was marked that asks again whether they
 * were attended is flagged: a message about something else leaves the chat quiet until they ask.
 */
export function customerWroteAboutHelp(
  chat: { priority: number; takenAt: Date | null; resolvedAt: Date | null },
  inboundAt: Date,
  text: string | null | undefined,
): boolean {
  if (chat.takenAt) return false;
  if (chat.priority > HELP_PRIORITY.NONE) return true;
  return shouldReopenHelp(chat.resolvedAt, inboundAt) && isAttentionFollowUp(text);
}

export function resolveHelp(_state: HelpState): HelpState {
  return NO_HELP;
}

/**
 * Detect if a customer re-engaged after a chat was marked handled.
 * Returns true if: chat was resolved AND customer wrote AFTER it was resolved.
 * This signals a re-raise of the help request with potential escalation.
 */
export function shouldReopenHelp(resolvedAt: Date | null, customerWroteAt: Date | null): boolean {
  if (!resolvedAt || !customerWroteAt) return false;
  return customerWroteAt > resolvedAt;
}

const MS_PER_MINUTE = 60 * 1000;

/**
 * The customer's last message has no reply. Medium once it waits `minutes`, high once it waits twice as long,
 * and nothing before that.
 */
export function unansweredReason(now: Date, lastInboundAt: Date, minutes: number): "unanswered" | "unanswered_long" | null {
  const waited = now.getTime() - lastInboundAt.getTime();
  if (waited >= 2 * minutes * MS_PER_MINUTE) return "unanswered_long";
  if (waited >= minutes * MS_PER_MINUTE) return "unanswered";
  return null;
}
