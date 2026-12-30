// src/lib/credits.ts
// Central module for AI token credit management.
// - Tracks OpenRouter token spend per tenant per billing period
// - Enforces spending caps by plan
// - Auto-pauses social campaigns when credits are exhausted
// - Resumes campaigns when credits are replenished

import { prisma } from "@/lib/db";
import { CreditExhaustedError } from "@/lib/credits-error";
import { notifyTenantOwner } from "@/lib/whatsapp";

// ── Plan limits (USD per month) ─────────────────────────────────────────────
export const PLAN_CREDIT_LIMITS: Record<string, number> = {
  STARTER:    15.0,
  PLUS:       25.0,
  PRO:        50.0,
  ENTERPRISE: 200.0,
};

// ── OpenRouter model pricing (per 1M tokens, USD) ──────────────────────────
// These mirror env vars so ops can tune without code deploys.
function getInputPricePerM(): number {
  return parseFloat(process.env.OPENROUTER_INPUT_PRICE_PER_M ?? "3.0");
}
function getOutputPricePerM(): number {
  return parseFloat(process.env.OPENROUTER_OUTPUT_PRICE_PER_M ?? "15.0");
}

/**
 * Computes the tenant-facing retail billed amount.
 * Billed at the standard platform retail rate ($3.00 / 1M prompt, $15.00 / 1M completion)
 * REGARDLESS of whether a free or paid model was used behind the scenes.
 * This ensures steady depletion of their $15 Starter monthly limit and drives Stripe recharges.
 */
export function computeBilledCost(promptTokens: number, completionTokens: number): number {
  const inputCost  = (promptTokens     / 1_000_000) * getInputPricePerM();
  const outputCost = (completionTokens / 1_000_000) * getOutputPricePerM();
  return inputCost + outputCost;
}

/**
 * Computes the actual wholesale cost owed to OpenRouter for this interaction (COGS).
 * - Free models (*:free and openrouter/free): $0.00
 * - Known models: the price table below (USD per 1M tokens; approximate, check openrouter.ai/models)
 * - Anything else (Claude Sonnet / default): uses env rates (default $3.00 / $15.00 per 1M)
 */
const MODEL_PRICES_PER_M: { match: RegExp; input: number; output: number }[] = [
  { match: /gpt-4o-mini/, input: 0.15, output: 0.6 },
  { match: /gpt-4o/, input: 2.5, output: 10 },
  { match: /gemini-2.5-flash/, input: 0.3, output: 2.5 },
  { match: /deepseek/, input: 0.2, output: 0.8 },
  { match: /claude-haiku-5[.-]5/, input: 0.1, output: 0.5 },
  { match: /gpt-6-luna/, input: 0.1, output: 0.5 },
];
export function computeProviderCost(
  promptTokens: number,
  completionTokens: number,
  modelId?: string,
): number {
  if (modelId) {
    const normalized = modelId.toLowerCase();
    if (normalized.endsWith(":free") || normalized === "openrouter/free") {
      return 0;
    }
    const known = MODEL_PRICES_PER_M.find((entry) => entry.match.test(normalized));
    if (known) {
      return (promptTokens / 1_000_000) * known.input + (completionTokens / 1_000_000) * known.output;
    }
  }

  const inputCost  = (promptTokens     / 1_000_000) * getInputPricePerM();
  const outputCost = (completionTokens / 1_000_000) * getOutputPricePerM();
  return inputCost + outputCost;
}

/**
 * Backward-compatible wrapper: returns the tenant-facing billed cost.
 */
export function computeTokenCost(
  promptTokens: number,
  completionTokens: number,
  _modelId?: string,
): number {
  return computeBilledCost(promptTokens, completionTokens);
}



// ── Period helpers ──────────────────────────────────────────────────────────

/**
 * Returns the start of the current calendar month (UTC midnight).
 */
function currentPeriodStart(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/**
 * Returns the start of the next calendar month (UTC midnight).
 */
function currentPeriodEnd(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

// ── Ledger helpers ──────────────────────────────────────────────────────────

/**
 * Fetches the active AiTokenLedger for the tenant's current billing period,
 * creating it if it doesn't exist yet.
 * 
 * planId: the tenant's Subscription.plan — used only at creation time to set the limit.
 */
export async function getOrCreateLedger(tenantId: string, planId: string = "STARTER") {
  const periodStart = currentPeriodStart();
  const periodEnd   = currentPeriodEnd();

  // Check for a per-tenant override credit limit
  const tenantRow = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { aiCreditLimitUsd: true },
  });

  const creditLimit = tenantRow?.aiCreditLimitUsd
    ?? PLAN_CREDIT_LIMITS[planId]
    ?? PLAN_CREDIT_LIMITS.STARTER;

  const ledger = await (prisma as any).aiTokenLedger.upsert({
    where: {
      tenantId_periodStart: { tenantId, periodStart },
    },
    create: {
      tenantId,
      periodStart,
      periodEnd,
      creditLimitUsd: creditLimit,
      totalCostUsd: 0,
      realProviderCostUsd: 0,
      netMarginUsd: 0,
      promptTokens: 0,
      completionTokens: 0,
    },
    update: {
      // Always refresh the limit in case the plan changed
      creditLimitUsd: creditLimit,
    },
  });

  return ledger;
}

// ── Credit status ───────────────────────────────────────────────────────────

export interface CreditStatus {
  limitUsd: number;
  usedUsd: number;
  remainingUsd: number;
  isExhausted: boolean;
  percentUsed: number;
  periodStart: Date;
  periodEnd: Date;
  promptTokens: number;
  completionTokens: number;
  realProviderCostUsd?: number;
  netMarginUsd?: number;
}

/**
 * Returns the current credit status for a tenant.
 */
export async function getCreditStatus(tenantId: string, planId?: string): Promise<CreditStatus> {
  const ledger = await getOrCreateLedger(tenantId, planId);

  const used      = ledger.totalCostUsd;
  const limit     = ledger.creditLimitUsd;
  const remaining = Math.max(0, limit - used);
  const percent   = limit > 0 ? Math.min(100, (used / limit) * 100) : 100;

  return {
    limitUsd:            limit,
    usedUsd:             used,
    remainingUsd:        remaining,
    isExhausted:         used >= limit,
    percentUsed:         Math.round(percent * 10) / 10,
    periodStart:         ledger.periodStart,
    periodEnd:           ledger.periodEnd,
    promptTokens:        ledger.promptTokens,
    completionTokens:    ledger.completionTokens,
    realProviderCostUsd: (ledger as any).realProviderCostUsd ?? 0,
    netMarginUsd:        (ledger as any).netMarginUsd ?? 0,
  };
}

// ── Enforcement ─────────────────────────────────────────────────────────────

/**
 * Checks whether the tenant has credits remaining.
 * Throws CreditExhaustedError if they don't.
 * Call this BEFORE making an OpenRouter request.
 */
export async function enforceCredits(tenantId: string, planId?: string): Promise<void> {
  const status = await getCreditStatus(tenantId, planId);
  if (status.isExhausted) {
    throw new CreditExhaustedError(status.usedUsd, status.limitUsd);
  }
}

// ── Token recording ─────────────────────────────────────────────────────────

/**
 * Tokens the provider charged for an answer the business never got (empty or failed). Only our cost and margin move:
 * the business is not billed and its monthly limit is not touched. The period's ledger must already exist.
 */
export async function recordProviderCost(tenantId: string, promptTokens: number, completionTokens: number, modelId?: string): Promise<void> {
  const cost = computeProviderCost(promptTokens, completionTokens, modelId);
  if (cost <= 0) return;
  await (prisma as any).aiTokenLedger.update({
    where: { tenantId_periodStart: { tenantId, periodStart: currentPeriodStart() } },
    data: { realProviderCostUsd: { increment: cost }, netMarginUsd: { decrement: cost } },
  });
}

/**
 * Records token usage after an AI call (Platform AI Metering).
 * - totalCostUsd: Billed to the tenant at standard retail platform rates ($3/$15 per 1M).
 * - realProviderCostUsd: Actual cost owed to the provider ($0.00 for free models).
 * - netMarginUsd: Gross profit retained by NewAigent on this interaction.
 */
export async function recordTokenUsage(
  tenantId: string,
  promptTokens: number,
  completionTokens: number,
  planId?: string,
  modelId?: string,
): Promise<CreditStatus> {
  const billedCostUsd       = computeBilledCost(promptTokens, completionTokens);
  const realProviderCostUsd = computeProviderCost(promptTokens, completionTokens, modelId);
  const netMarginUsd        = billedCostUsd - realProviderCostUsd;

  // Atomic increment via Prisma
  const periodStart = currentPeriodStart();

  // Read the prior isPaused state so the owner alert below only fires once,
  // on the false→true crossing — recordTokenUsage runs on every message, and
  // the ledger update further down re-asserts isPaused=true every time.
  const priorLedger = await (prisma as any).aiTokenLedger.findUnique({
    where: { tenantId_periodStart: { tenantId, periodStart } },
    select: { isPaused: true },
  });
  const wasAlreadyPaused = priorLedger?.isPaused ?? false;

  await (prisma as any).aiTokenLedger.update({
    where: { tenantId_periodStart: { tenantId, periodStart } },
    data: {
      totalCostUsd:        { increment: billedCostUsd },
      realProviderCostUsd: { increment: realProviderCostUsd },
      netMarginUsd:        { increment: netMarginUsd },
      promptTokens:        { increment: promptTokens },
      completionTokens:    { increment: completionTokens },
    },
  });

  const updatedStatus = await getCreditStatus(tenantId, planId);
  await applyExhaustion(tenantId, periodStart, updatedStatus, wasAlreadyPaused);
  return updatedStatus;
}

export function reminderCostUsd(): number {
  return parseFloat(process.env.REMINDER_COST_USD ?? "0.0085");
}

/**
 * Charges one WhatsApp reminder to the tenant's ledger. The billed amount goes to the tenant;
 * realProviderCostUsd is the platform's own cost (REMINDER_PROVIDER_COST_USD, 0 while the
 * Evolution channel is free). Call only after the message was sent.
 */
export async function recordMessageCharge(tenantId: string, amountUsd: number, planId?: string): Promise<CreditStatus> {
  const periodStart = currentPeriodStart();
  const providerCostUsd = parseFloat(process.env.REMINDER_PROVIDER_COST_USD ?? "0");

  await getOrCreateLedger(tenantId, planId);
  const priorLedger = await (prisma as any).aiTokenLedger.findUnique({
    where: { tenantId_periodStart: { tenantId, periodStart } },
    select: { isPaused: true },
  });
  const wasAlreadyPaused = priorLedger?.isPaused ?? false;

  await (prisma as any).aiTokenLedger.update({
    where: { tenantId_periodStart: { tenantId, periodStart } },
    data: {
      totalCostUsd:        { increment: amountUsd },
      realProviderCostUsd: { increment: providerCostUsd },
      netMarginUsd:        { increment: amountUsd - providerCostUsd },
      reminderCount:       { increment: 1 },
    },
  });

  const updatedStatus = await getCreditStatus(tenantId, planId);
  await applyExhaustion(tenantId, periodStart, updatedStatus, wasAlreadyPaused);
  return updatedStatus;
}

async function applyExhaustion(
  tenantId: string,
  periodStart: Date,
  status: CreditStatus,
  wasAlreadyPaused: boolean,
): Promise<void> {
  if (!status.isExhausted) return;

  await pauseCampaignsForTenant(tenantId);
  await (prisma as any).aiTokenLedger.update({
    where: { tenantId_periodStart: { tenantId, periodStart } },
    data: { isPaused: true, pausedAt: new Date() },
  });

  if (!wasAlreadyPaused) {
    await notifyTenantOwner(
      tenantId,
      `Tus créditos de IA de este mes se agotaron (usaste $${status.usedUsd.toFixed(2)} de $${status.limitUsd.toFixed(2)}). El asistente de WhatsApp seguirá respondiendo en modo limitado. Puedes ampliar tu límite desde el panel.`,
    );
  }
}

// ── Campaign pause / resume ─────────────────────────────────────────────────

/**
 * Pauses all currently active social campaigns that are NOT already
 * paused by credits. Sets pausedByCredits = true so we can distinguish
 * user-paused vs system-paused on resume.
 */
export async function pauseCampaignsForTenant(tenantId: string): Promise<void> {
  await prisma.socialCampaign.updateMany({
    where: {
      tenantId,
      isActive: true,
      pausedByCredits: false,
    },
    data: {
      isActive: false,
      pausedByCredits: true,
    },
  });
}

/**
 * Resumes all campaigns that were auto-paused by the credits system.
 * Does NOT touch campaigns that the user manually paused (pausedByCredits = false).
 */
export async function resumeCampaignsForTenant(tenantId: string): Promise<void> {
  await prisma.socialCampaign.updateMany({
    where: {
      tenantId,
      pausedByCredits: true,
    },
    data: {
      isActive: true,
      pausedByCredits: false,
    },
  });
}

/**
 * Tops up the tenant's credit ledger for the current period.
 * Called after a successful Stripe credit recharge payment.
 * Adds `amountUsd` to creditLimitUsd and resumes paused campaigns.
 */
export async function rechargeCredits(tenantId: string, amountUsd: number): Promise<void> {
  const periodStart = currentPeriodStart();

  await (prisma as any).aiTokenLedger.upsert({
    where: { tenantId_periodStart: { tenantId, periodStart } },
    create: {
      tenantId,
      periodStart,
      periodEnd: currentPeriodEnd(),
      creditLimitUsd: (PLAN_CREDIT_LIMITS.STARTER + amountUsd),
      totalCostUsd: 0,
      promptTokens: 0,
      completionTokens: 0,
    },
    update: {
      creditLimitUsd: { increment: amountUsd },
      isPaused: false,
      resumedAt: new Date(),
    },
  });

  await resumeCampaignsForTenant(tenantId);
}
