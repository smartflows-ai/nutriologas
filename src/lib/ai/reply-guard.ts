// src/lib/ai/reply-guard.ts
// Last check of what the assistant answers: no tool names, written calls, hidden reasoning or provider names on
// screen. The prompt asks for it too, but a model does not always obey. Pure.
import { CHAT_TOOLS } from "@/lib/ai/tools";

const TOOL_NAMES = CHAT_TOOLS.map((tool) => tool.function.name);

// Never acceptable, whatever the tool results say: tool names, written calls and error payloads.
const ALWAYS: RegExp[] = [
  new RegExp(`\\b(${TOOL_NAMES.join("|")})\\b`, "i"),
  /<\/?(tool_call|tool_calls|function_call|tool_response|function)\b/i,
  /\b(default_api|functions)\.[a-z_]+/i,
  /"(tool_calls|arguments)"\s*:/i,
  /```tool_code/i,
  /"error"\s*:|tool_not_available\w*/i,
];

// Fine when the business itself uses the word (a patient called Claude, a product code).
const UNLESS_OWN: RegExp[] = [
  // Invented names with the shape of a tool ("get_best_sellers").
  /\b(get|search|list|book|cancel)_[a-z]+(_[a-z]+)*\b/,
  /\b(Claude|Anthropic|OpenAI|ChatGPT|GPT-?\d|OpenRouter|Gemini|Gemma|Llama|Nemotron|Evolution API|n8n|Baileys)\b/i,
];

export function stripReasoning(reply: string): string {
  return reply.replace(/<(think|thinking|reasoning)>[\s\S]*?(<\/\1>|$)/gi, "").trim();
}

/** The first leaked fragment, or null. */
export function findLeak(reply: string, businessText: string): string | null {
  for (const pattern of ALWAYS) {
    const match = reply.match(pattern);
    if (match) return match[0];
  }
  const own = businessText.toLowerCase();
  for (const pattern of UNLESS_OWN) {
    const matches = reply.match(new RegExp(pattern.source, `${pattern.flags}g`)) ?? [];
    const leaked = matches.find((match) => !own.includes(match.toLowerCase()));
    if (leaked) return leaked;
  }
  return null;
}
