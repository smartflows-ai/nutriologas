// src/lib/messaging/chat-log.ts
// What the app sends to a customer on its own (reminders, "Pedir confirmación", Confirmar, moved and cancelled
// notices) is written into the chat history, so the conversation screen shows what the patient received.
// Before this, only the bot's replies (stored by the chat workflow) and the owner's panel messages (stored by their
// route) reached the history; the rest left through the provider and were never recorded.
//
// This file is the rule and the order of the writes. The database calls are injected (`ChatLogDb`), so it is tested
// without a database. Production wiring: chat-log-data.ts. Tests: tests/messaging-chat-log.test.ts.
//
// It never touches the bot switch, the pause reason or a help request: those change only when a person writes (the
// sync route reads a message stored under its provider id as an echo, so it does not count as the owner writing).
import type { MessagePurpose } from "./policy";

const JID_SUFFIX = "@s.whatsapp.net";

export type ChatLogInput = {
  tenantId: string;
  /** Digits the message went to. */
  to: string;
  text: string;
  /** The provider's message id: the key the sync route matches the provider's own copy of the message against. */
  keyId: string;
  sentAt: Date;
};

export interface ChatLog {
  record(input: ChatLogInput): Promise<void>;
}

/**
 * True for a message the app sends to a customer on its own. Replies (the bot's and the panel's) are stored by
 * their own routes, and a notice to the team is not a customer conversation.
 */
export function shouldLogInChat(request: { purpose: MessagePurpose; recipientIsTeam?: boolean }): boolean {
  if (request.recipientIsTeam) return false;
  return request.purpose === "TRANSACTIONAL" || request.purpose === "MARKETING";
}

/**
 * The JIDs a chat of this number can be stored under. A Mexican mobile number reaches the sync route as 52 + 10
 * digits or as 521 + 10 digits depending on the line, and the chat is stored as it arrived: looking under both
 * keeps one conversation per patient.
 */
export function chatJidCandidates(digits: string): string[] {
  const forms = [digits];
  if (digits.length === 13 && digits.startsWith("521")) forms.push(`52${digits.slice(3)}`);
  else if (digits.length === 12 && digits.startsWith("52")) forms.push(`521${digits.slice(2)}`);
  return forms.map((form) => `${form}${JID_SUFFIX}`);
}

export interface ChatLogDb {
  /** The chat of this business under any of these JIDs, the most recently updated first. */
  findChat(tenantId: string, jids: string[]): Promise<{ id: string; remoteJid: string } | null>;
  createChat(row: { tenantId: string; remoteJid: string; lastMessage: string; at: Date }): Promise<{ id: string; remoteJid: string }>;
  touchChat(id: string, lastMessage: string): Promise<void>;
  /** One row per business and provider id: saving the same id again does nothing. */
  saveMessage(row: { chatId: string; tenantId: string; remoteJid: string; keyId: string; content: string; sentAt: Date }): Promise<void>;
}

export async function recordSentMessage(db: ChatLogDb, input: ChatLogInput): Promise<void> {
  const jids = chatJidCandidates(input.to);
  const existing = await db.findChat(input.tenantId, jids);
  const chat =
    existing ??
    (await db.createChat({ tenantId: input.tenantId, remoteJid: jids[0], lastMessage: input.text, at: input.sentAt }));
  if (existing) await db.touchChat(chat.id, input.text);
  await db.saveMessage({
    chatId: chat.id,
    tenantId: input.tenantId,
    remoteJid: chat.remoteJid,
    keyId: input.keyId,
    content: input.text,
    sentAt: input.sentAt,
  });
}
