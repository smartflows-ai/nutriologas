// src/lib/chat-react-data.ts
// The real database and send behind chat-react.ts (ticket #250). Every query carries the business of the session. The
// rules are tested in tests/chat-react.test.ts; this file is the thin I/O.
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { sendWhatsAppReaction } from "@/lib/whatsapp";
import { REACTION_MESSAGE_TYPE } from "@/lib/chat-unread";
import { reactionLineOf } from "@/lib/chat-react-rules";
import type { ReactDeps } from "@/lib/chat-react";

export const realReactDeps: ReactDeps = {
  async findChat(tenantId, chatId) {
    return prisma.whatsAppChat.findFirst({ where: { id: chatId, tenantId }, select: { id: true, remoteJid: true } });
  },
  async findMessage(tenantId, chatId, messageId) {
    return prisma.whatsAppMessage.findFirst({
      where: { id: messageId, chatId, tenantId },
      select: { id: true, keyId: true, waKeyId: true, type: true, fromMe: true },
    });
  },
  async send({ tenantId, to, key, emoji }) {
    return sendWhatsAppReaction({ tenantId, to, key, emoji });
  },
  // The business's own reaction, saved after it left. One row per business and WhatsApp id: the echo of the same
  // reaction (same key) does nothing. It does not touch the chat's last message, the unread count or the bot switch.
  async save({ tenantId, chatId, remoteJid, keyId, targetKeyId, emoji }) {
    await prisma.whatsAppMessage.upsert({
      where: { tenantId_keyId: { tenantId, keyId } },
      update: {},
      create: {
        chatId,
        tenantId,
        remoteJid,
        keyId,
        content: reactionLineOf(emoji),
        fromMe: true,
        type: REACTION_MESSAGE_TYPE,
        reactionToKeyId: targetKeyId,
      },
    });
  },
  newKey: () => `react-${randomUUID()}`,
};
