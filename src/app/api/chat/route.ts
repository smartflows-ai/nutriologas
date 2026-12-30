// src/app/api/chat/route.ts
// Usa OpenRouter con API compatible con OpenAI — sin SDK de Anthropic
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { toolsFor, isToolAllowed } from "@/lib/ai/tools";
import { getVerticalProfile } from "@/lib/vertical-profile";
import { executeTool } from "@/lib/ai/execute-tool";
import { buildSystemPrompt } from "@/lib/ai/system-prompt";
import { enforceCredits, recordTokenUsage, recordProviderCost, getOrCreateLedger } from "@/lib/credits";
import { CreditExhaustedError } from "@/lib/credits-error";
import { prisma } from "@/lib/db";
import { apiError } from "@/lib/api-errors";

import { callOpenRouterWithCascade } from "@/lib/ai/openrouter";
import { chatHistory } from "@/lib/ai/chat-input";
import { runChatTurn } from "@/lib/ai/chat-turn";
import { getLocaleServer, getTranslationServer } from "@/i18n/server";
import { languageRule } from "@/lib/ai/language-rule";

// The whole question, however many models and tool rounds it takes; the platform allows the function a bit more.
const QUESTION_TIMEOUT_MS = 55_000;
export const maxDuration = 60;

type Usage = { model: string; promptTokens: number; completionTokens: number };

async function recordUnbilled(tenantId: string, spent: Usage[]) {
  for (const usage of spent) {
    try {
      await recordProviderCost(tenantId, usage.promptTokens, usage.completionTokens, usage.model);
    } catch (e) {
      console.error("[chat] Failed to record provider cost:", e);
    }
  }
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return apiError("unauthorized", 401);

  const tenantId = (session.user as any).tenantId as string;
  const role = (session.user as any).role;
  if (role !== "ADMIN") return apiError("forbidden", 403);

  // The screen is closed to a business with the assistant off; the request is too.
  const assistant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { isAssistantEnabled: true } });
  if (!assistant?.isAssistantEnabled) return apiError("forbidden", 403);

  // ── Resolve tenant plan for credit limit lookup ──────────────────────────
  const sub = await prisma.subscription.findUnique({
    where: { tenantId },
    select: { plan: true },
  });
  const planId = (sub?.plan as string) ?? "STARTER";

  // Ensure ledger exists for this period
  await getOrCreateLedger(tenantId, planId);

  // ── Credit enforcement: block if exhausted ───────────────────────────────
  try {
    await enforceCredits(tenantId, planId);
  } catch (err) {
    if (err instanceof CreditExhaustedError) {
      return Response.json(
        {
          error: "credit_exhausted",
          usedUsd: err.usedUsd,
          limitUsd: err.limitUsd,
        },
        { status: 402 },
      );
    }
    throw err;
  }

  const body = await req.json().catch(() => null);
  const history = chatHistory(body?.messages);
  if (!history) return apiError("validation_failed", 400);

  const systemPrompt = `${await buildSystemPrompt(tenantId)}\n\n${languageRule(getLocaleServer())}`;
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: {
      name: true,
      businessInfo: true,
      vertical: true,
      isBookingEnabled: true,
      products: { where: { isActive: true, deletedAt: null }, select: { name: true } },
    },
  });
  const profile = getVerticalProfile(tenant?.vertical, tenant?.isBookingEnabled ?? false);
  const tools = toolsFor(profile);
  const t = getTranslationServer();

  const signal = AbortSignal.timeout(QUESTION_TIMEOUT_MS);
  const answered: Usage[] = [];
  const wasted: Usage[] = [];

  try {
    const turn = await runChatTurn(history, {
      complete: async (messages) => {
        const result = await callOpenRouterWithCascade(messages, systemPrompt, { tools, signal, onWasted: (usage) => wasted.push(usage) });
        answered.push({ model: result.modelUsed, promptTokens: result.promptTokens, completionTokens: result.completionTokens });
        return result;
      },
      // Tenant isolation: the business always comes from the session.
      runTool: (name, args) => executeTool(name, args, tenantId),
      isAllowed: (name) => isToolAllowed(name, profile),
      businessText: [tenant?.name, tenant?.businessInfo, ...(tenant?.products.map((p) => p.name) ?? [])].filter(Boolean).join("\n"),
      fallback: t.assistantUi.unclearReply,
    });

    // ── Record token usage atomically and capture updated creditStatus ─────
    let updatedCreditStatus = null;
    if (turn.promptTokens > 0 || turn.completionTokens > 0) {
      try {
        updatedCreditStatus = await recordTokenUsage(tenantId, turn.promptTokens, turn.completionTokens, planId, turn.modelUsed);
      } catch (e) {
        console.error("[chat] Failed to record token usage:", e);
      }
    }

    await recordUnbilled(tenantId, wasted);

    return Response.json({ reply: turn.reply, modelUsed: "Newy AI", creditStatus: updatedCreditStatus });
  } catch (err) {
    // The provider's error text stays in the server log: it names the provider.
    console.error("[api/chat] Error during chat completion:", err);
    // Calls that did answer before the failure were charged by the provider all the same.
    await recordUnbilled(tenantId, [...answered, ...wasted]);
    return apiError("assistant_unavailable", 502);
  }
}
