// src/lib/chat-react.ts
// Ticket #250, rule 7: the decision of POST /api/apps/whatsapp/chats/[id]/react. Every rule is here; the database and the
// send are injected, so it is tested without either (tests/chat-react.test.ts). Real wiring: chat-react-data.ts.
//
// Order: the emoji is checked first (nothing is read for a bad body), then the chat of THIS business, then the message of
// THAT chat and business, then whether the message has a real WhatsApp id, then the send. The reaction is saved only
// after it left, so a failure never leaves a pill behind.
import type { ApiErrorCode } from "@/lib/api-errors";
import { isReactableChatJid, parseReactionEmoji, reactableKeyOf } from "@/lib/chat-react-rules";

export interface ReactableMessage {
  id: string;
  keyId: string;
  waKeyId: string | null;
  type: string;
  fromMe: boolean;
}

export interface ReactDeps {
  /** The chat of this business (the tenant is part of the query). */
  findChat(tenantId: string, chatId: string): Promise<{ id: string; remoteJid: string } | null>;
  /** The message of this chat and this business. */
  findMessage(tenantId: string, chatId: string, messageId: string): Promise<ReactableMessage | null>;
  send(args: {
    tenantId: string;
    /** The chat's own phone JID. */
    to: string;
    key: { id: string; remoteJid: string; fromMe: boolean };
    emoji: string;
  }): Promise<{ success: boolean; reason?: string; messageId?: string | null }>;
  /** Stores the business's own reaction as a row of type reaction pointing to the message. */
  save(args: { tenantId: string; chatId: string; remoteJid: string; keyId: string; targetKeyId: string; emoji: string }): Promise<void>;
  /** A key for a reaction whose send gave none back. */
  newKey(): string;
}

export type ReactResult = { ok: true; emoji: string } | { ok: false; status: number; code: ApiErrorCode };

const NOT_FOUND: ReactResult = { ok: false, status: 404, code: "whatsapp_chat_not_found" };
const UNAVAILABLE: ReactResult = { ok: false, status: 422, code: "whatsapp_react_unavailable" };

export async function reactToMessage(
  deps: ReactDeps,
  input: { tenantId: string; chatId: string; messageId: string; emoji: unknown },
): Promise<ReactResult> {
  const emoji = parseReactionEmoji(input.emoji);
  if (emoji === null) return { ok: false, status: 400, code: "whatsapp_invalid_body" };
  if (!input.tenantId || !input.chatId || !input.messageId) return NOT_FOUND;

  const chat = await deps.findChat(input.tenantId, input.chatId);
  if (!chat) return NOT_FOUND;
  const message = await deps.findMessage(input.tenantId, chat.id, input.messageId);
  if (!message) return NOT_FOUND;

  // A chat with no phone number (a hidden-number id), or a message with no real WhatsApp id: nothing is sent.
  if (!isReactableChatJid(chat.remoteJid)) return UNAVAILABLE;
  const targetKeyId = reactableKeyOf(message);
  if (!targetKeyId) return UNAVAILABLE;

  const sent = await deps.send({
    tenantId: input.tenantId,
    to: chat.remoteJid,
    key: { id: targetKeyId, remoteJid: chat.remoteJid, fromMe: message.fromMe },
    emoji,
  });
  if (!sent.success) {
    if (sent.reason === "opted_out") return { ok: false, status: 409, code: "whatsapp_chat_opted_out" };
    return { ok: false, status: 502, code: "whatsapp_react_failed" };
  }

  // The reaction already left: a failure to note it never turns the answer into an error (the echo brings the row).
  try {
    await deps.save({
      tenantId: input.tenantId,
      chatId: chat.id,
      remoteJid: chat.remoteJid,
      keyId: sent.messageId || deps.newKey(),
      targetKeyId,
      emoji,
    });
  } catch (error: unknown) {
    console.error("[whatsapp/react] saving the reaction failed", error instanceof Error ? error.name : "error");
  }
  return { ok: true, emoji };
}
