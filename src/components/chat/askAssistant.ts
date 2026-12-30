// The request of one question to the assistant, turned into the message to show.
import type { Translations } from "@/i18n/types";
import { translateApiError } from "@/i18n/validation";
import type { ChatMessage } from "@/lib/assistant/chat-storage";

/** A little more than the server's own limit, so its answer arrives first. */
const REQUEST_TIMEOUT_MS = 65_000;

export interface AskResult {
  message: ChatMessage;
  exhausted?: boolean;
  creditStatus?: unknown;
}

export async function askAssistant(history: ChatMessage[], t: Translations): Promise<AskResult> {
  const failed = (content: string): AskResult => ({ message: { role: "assistant", content, failed: true } });
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history.map(({ role, content }) => ({ role, content })) }),
      // Older phones lack AbortSignal.timeout: they wait without a limit rather than failing every question.
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(REQUEST_TIMEOUT_MS) : undefined,
    });
    if (res.status === 402) return { ...failed(t.assistantUi.creditsLimitMsg), exhausted: true };
    const data = await res.json();
    if (!res.ok) return failed(translateApiError(t, data.error) || t.crm.assistant.chat.error);
    return { message: { role: "assistant", content: data.reply }, creditStatus: data.creditStatus };
  } catch {
    return failed(t.crm.assistant.chat.error);
  }
}
