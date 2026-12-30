// src/lib/ai/openrouter.ts
// Resilient OpenRouter client with prioritized model cascade fallback.
// Automatically falls over to the next model in the stack if a provider is busy, rate-limited, or unavailable.

import { CHAT_TOOLS, type OpenRouterTool } from "./tools";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
// Without a limit a saturated free model leaves the person waiting for minutes; past it the next model is asked.
const MODEL_TIMEOUT_MS = 30_000;
// Slower than this is written to the server log with the model, to know which one to move down the list.
const SLOW_MODEL_MS = 10_000;

export interface ORMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: {
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }[];
  tool_call_id?: string;
  name?: string;
}

export interface CascadeResult {
  data: any;
  modelUsed: string;
  promptTokens: number;
  completionTokens: number;
  attempts: { model: string; status: number | string; error?: string }[];
}

/**
 * Provider routing preferences sent with every request.
 * data_collection "deny" excludes providers that store prompts or may train on them.
 * Zero data retention (zdr) is opt-in: it can leave a model with no endpoint, so it is enabled only by
 * OPENROUTER_REQUIRE_ZDR=true.
 */
export function providerPreferences(): { data_collection: "deny"; zdr?: boolean } {
  const prefs: { data_collection: "deny"; zdr?: boolean } = { data_collection: "deny" };
  if (process.env.OPENROUTER_REQUIRE_ZDR === "true") prefs.zdr = true;
  return prefs;
}

/**
 * Returns the prioritized stack of models to try in order.
 */
export function getModelStack(): string[] {
  const envModels = process.env.OPENROUTER_MODELS;
  if (envModels) {
    const list = envModels
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean);
    if (list.length > 0) return list;
  }
  if (process.env.OPENROUTER_MODEL) {
    return [process.env.OPENROUTER_MODEL.trim()];
  }
  return [
    "anthropic/claude-sonnet-4.5",
    "openai/gpt-4o",
    "google/gemini-2.5-pro",
  ];
}

/**
 * Executes an OpenRouter chat completion request with automatic cascade fallback.
 * 
 * Strategy:
 * 1. OpenRouter Native Fallback: Sends the remaining model stack in the `models` array.
 * 2. Application Loop: If the primary request returns HTTP 429, 500, 502, 503, or 504,
 *    it catches the error and immediately retries with the next model in the stack.
 */
export async function callOpenRouterWithCascade(
  messages: ORMessage[],
  systemPrompt: string,
  options: {
    maxTokens?: number;
    tools?: OpenRouterTool[];
    timeoutMs?: number;
    /** Time limit of the whole question: once it is over, no other model is asked. */
    signal?: AbortSignal;
    /** Tokens spent on an answer that was thrown away: the provider charges them. */
    onWasted?: (usage: { model: string; promptTokens: number; completionTokens: number }) => void;
  } = {},
): Promise<CascadeResult> {
  const modelStack = getModelStack();
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured.");
  }

  const maxTokens = options.maxTokens ?? 2048;
  const attempts: { model: string; status: number | string; error?: string }[] = [];

  for (let i = 0; i < modelStack.length; i++) {
    const currentModel = modelStack[i];
    // Remaining models for OpenRouter's internal fallback router
    const fallbackList = modelStack.slice(i);

    const started = Date.now();
    try {
      const res = await fetch(OPENROUTER_URL, {
        method: "POST",
        signal: options.signal
          ? AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs ?? MODEL_TIMEOUT_MS)])
          : AbortSignal.timeout(options.timeoutMs ?? MODEL_TIMEOUT_MS),
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": process.env.NEXTAUTH_URL ?? "http://localhost:3000",
          "X-Title": "NewAigent CRM",
        },
        body: JSON.stringify({
          model: currentModel,
          models: fallbackList,
          provider: providerPreferences(),
          max_tokens: maxTokens,
          tools: options.tools ?? CHAT_TOOLS,
          tool_choice: "auto",
          messages: [
            { role: "system", content: systemPrompt },
            ...messages,
          ],
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        attempts.push({ model: currentModel, status: res.status, error: errText.slice(0, 200) });

        // 402 = insufficient credits on paid model → cascade to next (likely free) model
        // 429 = rate limit, 5xx = server errors → all retryable
        // 404 = no endpoint of this model matches the data policy (provider.data_collection): try the next model
        const retryableStatuses = [402, 404, 429, 500, 502, 503, 504];
        if (retryableStatuses.includes(res.status) && i < modelStack.length - 1) {
          console.warn(`[OpenRouter] Model "${currentModel}" failed with HTTP ${res.status} — trying next model in cascade.`);
          continue;
        }

        // Non-retryable error (400, 401, 403) or last model in stack
        throw new Error(`OpenRouter error (${currentModel}) HTTP ${res.status}: ${errText}`);
      }


      const data = await res.json();
      const modelUsed = data.model ?? currentModel;
      const promptTokens = data.usage?.prompt_tokens ?? 0;
      const completionTokens = data.usage?.completion_tokens ?? 0;

      const elapsed = Date.now() - started;
      if (elapsed > SLOW_MODEL_MS) console.warn(`[OpenRouter] Model "${modelUsed}" took ${Math.round(elapsed / 1000)} s.`);

      const message = data.choices?.[0]?.message;
      if (message && !message.content?.trim() && !message.tool_calls?.length && i < modelStack.length - 1) {
        console.warn(`[OpenRouter] Model "${modelUsed}" answered nothing — trying next model in cascade.`);
        attempts.push({ model: modelUsed, status: "empty" });
        options.onWasted?.({ model: modelUsed, promptTokens, completionTokens });
        continue;
      }

      attempts.push({ model: modelUsed, status: "ok" });

      return {
        data,
        modelUsed,
        promptTokens,
        completionTokens,
        attempts,
      };
    } catch (err: any) {
      if (i < modelStack.length - 1 && !options.signal?.aborted) {
        console.warn(`[OpenRouter] Model "${currentModel}" gave no answer after ${Math.round((Date.now() - started) / 1000)} s: ${err.message}`);
        attempts.push({ model: currentModel, status: "error", error: err.message });
        continue;
      }
      throw err;
    }
  }

  throw new Error("All models in OpenRouter cascade failed.");
}
