// Messages of the open chat: the server list plus this chat's unsent bubbles (sending or failed).
// Pure, so the rule is tested (tests/chat-pending-messages.test.ts).

export interface ChatBubble {
  id?: string | null;
  content?: unknown;
  chatId?: string;
  sendState?: "sending" | "failed";
}

// One bubble per message id; the first one wins. Bubbles without an id are kept.
export function uniqueById<T extends ChatBubble>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter(message => {
    if (!message.id) return true;
    if (seen.has(message.id)) return false;
    seen.add(message.id);
    return true;
  });
}

// What the chat shows: the server list, then the unsent bubbles that belong to this chat.
export function visibleMessages<T extends ChatBubble>(server: T[], unsent: T[], chatId: string): T[] {
  return uniqueById([...server, ...unsent.filter(message => message.chatId === chatId)]);
}
