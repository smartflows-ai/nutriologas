// src/lib/ai/chat-input.ts
// The history the browser sends to the assistant. Only the person's and the assistant's text is accepted: a
// browser can never add system instructions or invented tool results. Long conversations are cut, not refused.
import type { ORMessage } from "@/lib/ai/openrouter";

export const MAX_HISTORY = 20;
export const MAX_MESSAGE_CHARS = 8000;

export function chatHistory(raw: unknown): ORMessage[] | null {
  if (!Array.isArray(raw)) return null;
  const messages = raw.flatMap((item): ORMessage[] => {
    const { role, content } = (item ?? {}) as { role?: unknown; content?: unknown };
    if (role !== "user" && role !== "assistant") return [];
    if (typeof content !== "string" || !content.trim()) return [];
    return [{ role, content: content.slice(0, MAX_MESSAGE_CHARS) }];
  });
  const recent = messages.slice(-MAX_HISTORY);
  const first = recent.findIndex((message) => message.role === "user");
  if (first < 0 || recent[recent.length - 1].role !== "user") return null;
  return recent.slice(first);
}
