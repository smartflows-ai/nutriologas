// src/lib/ai/chat-turn.ts
// One question to the assistant: the model, its tool calls and the output guard. The model and the tools are
// injected, so this is tested without a network or a database.
import type { CascadeResult, ORMessage } from "@/lib/ai/openrouter";
import { findLeak, stripReasoning } from "@/lib/ai/reply-guard";

const MAX_TOOL_ROUNDS = 5;
const REWRITE_REQUEST =
  "Reescribe tu respuesta anterior en lenguaje normal para el dueño del negocio. No escribas nombres de funciones, código, JSON ni nombres de proveedores. Si necesitas datos, usa tus herramientas sin mencionarlas.";

export interface ChatTurnDeps {
  complete: (history: ORMessage[]) => Promise<Pick<CascadeResult, "data" | "modelUsed" | "promptTokens" | "completionTokens">>;
  runTool: (name: string, args: Record<string, unknown>) => Promise<string>;
  isAllowed: (name: string) => boolean;
  /** Names and texts of the business: they are never read as a leak. */
  businessText: string;
  /** What is answered when no clean reply could be obtained. */
  fallback: string;
}

function parseArgs(raw: string | undefined): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw || "{}");
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function runChatTurn(messages: ORMessage[], deps: ChatTurnDeps) {
  let history = messages;
  let promptTokens = 0;
  let completionTokens = 0;
  let modelUsed = "";
  let businessText = deps.businessText;

  /** Asks the model and runs every tool it requests, whatever finish reason it reports. */
  const answer = async (): Promise<string> => {
    for (let round = 0; ; round++) {
      const result = await deps.complete(history);
      modelUsed = result.modelUsed;
      promptTokens += result.promptTokens;
      completionTokens += result.completionTokens;

      const message = result.data.choices?.[0]?.message;
      const calls: NonNullable<ORMessage["tool_calls"]> = message?.tool_calls ?? [];
      if (calls.length === 0 || round >= MAX_TOOL_ROUNDS) return stripReasoning(message?.content ?? "");

      const results = await Promise.all(
        calls.map(async (call): Promise<ORMessage> => {
          const name = call.function.name;
          // Server-side guard: a tool outside this business's set is refused, whatever the model asks.
          const content = deps.isAllowed(name)
            ? await deps.runTool(name, parseArgs(call.function.arguments))
            : JSON.stringify({ error: "tool_not_available_for_business" });
          if (deps.isAllowed(name)) businessText += `\n${content}`;
          return { role: "tool", tool_call_id: call.id, name, content };
        }),
      );
      history = [...history, { role: "assistant", content: message.content ?? null, tool_calls: calls }, ...results];
    }
  };

  let reply = await answer();
  if (reply && findLeak(reply, businessText)) {
    history = [...history, { role: "assistant", content: reply }, { role: "user", content: REWRITE_REQUEST }];
    reply = await answer();
  }
  const leak = reply ? findLeak(reply, businessText) : null;
  if (!reply || leak) {
    // Server log only: without the reason a "could not answer" cannot be diagnosed.
    console.warn(`[chat-turn] No clean reply from "${modelUsed}": ${leak ? `leaked "${leak}"` : "empty answer"}.`);
    reply = deps.fallback;
  }

  return { reply, modelUsed, promptTokens, completionTokens };
}
