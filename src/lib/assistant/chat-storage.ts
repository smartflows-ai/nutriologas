// src/lib/assistant/chat-storage.ts
// The assistant conversation kept in this browser tab (sessionStorage). Pure: the storage is passed in.

export const CHAT_STORAGE_PREFIX = "newy-chat:";
export const MAX_STORED_MESSAGES = 40;

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  /** The answer could not be obtained: shown with "retry" and never sent back as history. */
  failed?: boolean;
}

export function chatStorageKey(tenantId: string, userId: string): string {
  return `${CHAT_STORAGE_PREFIX}${tenantId}:${userId}`;
}

export function trimChat(messages: readonly ChatMessage[]): ChatMessage[] {
  return messages.slice(-MAX_STORED_MESSAGES);
}

function isMessage(value: unknown): value is ChatMessage {
  const message = value as ChatMessage | null;
  return (message?.role === "user" || message?.role === "assistant") && typeof message.content === "string";
}

export function parseStoredChat(raw: string | null): ChatMessage[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? trimChat(parsed.filter(isMessage)) : [];
  } catch {
    return [];
  }
}

export function clearStoredChats(storage: Pick<Storage, "length" | "key" | "removeItem">): void {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(CHAT_STORAGE_PREFIX)) keys.push(key);
  }
  keys.forEach((key) => storage.removeItem(key));
}
