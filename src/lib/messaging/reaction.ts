// src/lib/messaging/reaction.ts
// Ticket #250, rule 7: a reaction sent from the panel goes through the SAME policy as a reply to a customer (the three
// switches, the risk state, the opt-out of the patient, the idempotency key and the outbox row), but it is NEVER held.
// A message held for quiet hours is sent later as a text by drainHeld; a reaction has no text, so if the policy would
// hold it, it is blocked instead and nothing waits. The outbox row of a reaction keeps no body and no recipient, so the
// drain can never pick it up. No direct I/O: the store, the gateway and the clock are injected.
// Tests: tests/messaging-reaction.test.ts.

import { decide, type PolicyResult } from "./policy";
import { isRetryable, statusAfterFailure, type AttemptError } from "./delivery";
import type { Gateway, OutboxStore } from "./service";

/** The message a reaction is stuck to, as the connection names it. */
export type ReactionKey = { id: string; remoteJid: string; fromMe: boolean };

export type SendReactionOutcome = { ok: true; messageId: string | null } | { ok: false; error: AttemptError };

export interface ReactionGateway extends Gateway {
  sendReaction(tenantId: string, to: string, key: ReactionKey, emoji: string): Promise<SendReactionOutcome>;
}

export type ReactionRequest = {
  tenantId: string;
  /** Digits of the recipient. */
  to: string;
  key: ReactionKey;
  /** The emoji, or "" to remove the reaction. */
  emoji: string;
  /** One key per tap: the same key never sends twice. */
  idempotencyKey: string;
};

export type ReactionOutcome =
  | { status: "SENT"; messageId: string | null; duplicate: boolean }
  | { status: "FAILED"; reason: string; duplicate: boolean }
  | { status: "UNKNOWN"; duplicate: boolean }
  | { status: "BLOCKED"; decision: string; duplicate: boolean };

export type ReactionDeps = {
  store: OutboxStore;
  gateway: ReactionGateway;
  now: () => Date;
  /** Only tests replace this, to prove that a policy that would hold a message never holds a reaction. */
  decideFn?: (input: Parameters<typeof decide>[0]) => PolicyResult;
};

/** One attempt only: a retry is a new tap, with a new key. */
const REACTION_MAX_ATTEMPTS = 1;

function recipientKeyOf(to: string): string {
  return `***${to.slice(-4)}`;
}

export async function sendReactionOutbound(req: ReactionRequest, deps: ReactionDeps): Promise<ReactionOutcome> {
  const decideFn = deps.decideFn ?? decide;

  const existing = await deps.store.find(req.tenantId, req.idempotencyKey);
  if (existing && existing.status === "SENT") return { status: "SENT", messageId: null, duplicate: true };
  if (existing && existing.status === "UNKNOWN") return { status: "UNKNOWN", duplicate: true };
  if (existing && existing.status === "FAILED" && existing.attempts >= existing.maxAttempts) {
    return { status: "FAILED", reason: "attempts_exhausted", duplicate: true };
  }

  const ctx = await deps.gateway.context(req.tenantId, req.to);
  const verdict = decideFn({
    purpose: "CUSTOMER_REPLY",
    killSwitch: ctx.killSwitch,
    riskState: ctx.riskState,
    optedOut: ctx.optedOut,
    consent: "YES",
    mode: ctx.mode,
    quietHours: ctx.quietHours,
    urgent: false,
    recipientIsTeam: false,
  });

  // Blocked, or held: a reaction is never held. Either way the row keeps no recipient and no text.
  if (verdict.stopped || verdict.decision === "DEFER_QUIET_HOURS") {
    if (existing) {
      await deps.store.update(existing.id, { status: "BLOCKED", policyDecision: verdict.decision, recipient: null, body: null, scheduledAt: null });
    } else {
      await deps.store.create({
        tenantId: req.tenantId,
        recipientKey: recipientKeyOf(req.to),
        recipient: null,
        purpose: "CUSTOMER_REPLY",
        idempotencyKey: req.idempotencyKey,
        status: "BLOCKED",
        policyDecision: verdict.decision,
        scheduledAt: null,
        body: null,
        maxAttempts: REACTION_MAX_ATTEMPTS,
      });
    }
    return { status: "BLOCKED", decision: verdict.decision, duplicate: existing !== null };
  }

  // The row is written before the call, so a crash in the middle leaves a trace. It has no schedule, no text and no
  // recipient: nothing can send it later.
  const row =
    existing ??
    (await deps.store.create({
      tenantId: req.tenantId,
      recipientKey: recipientKeyOf(req.to),
      recipient: null,
      purpose: "CUSTOMER_REPLY",
      idempotencyKey: req.idempotencyKey,
      status: "QUEUED",
      policyDecision: verdict.decision,
      scheduledAt: null,
      body: null,
      maxAttempts: REACTION_MAX_ATTEMPTS,
    }));
  await deps.store.update(row.id, { attempts: row.attempts + 1, policyDecision: verdict.decision });

  const result = await deps.gateway.sendReaction(req.tenantId, req.to, req.key, req.emoji);
  if (result.ok) {
    await deps.store.update(row.id, { status: "SENT", providerMessageId: result.messageId, sentAt: deps.now(), lastError: null, recipient: null, body: null });
    await deps.gateway.recordAttempt(req.tenantId, { ok: true });
    return { status: "SENT", messageId: result.messageId, duplicate: false };
  }

  const status = statusAfterFailure(result.error);
  // A missing setup gives the attempt back; every other failure closes the row (a retry is a new tap).
  const gaveBack = result.error.kind === "unavailable" && isRetryable(result.error);
  await deps.store.update(row.id, { status, attempts: gaveBack ? row.attempts : row.attempts + 1, lastError: result.error.kind, recipient: null, body: null, scheduledAt: null });
  await deps.gateway.recordAttempt(req.tenantId, { ok: false, error: result.error });
  if (status === "UNKNOWN") return { status: "UNKNOWN", duplicate: false };
  return { status: "FAILED", reason: result.error.kind, duplicate: false };
}
