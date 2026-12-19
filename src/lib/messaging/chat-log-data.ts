// src/lib/messaging/chat-log-data.ts
// The real database calls behind chat-log.ts. Every query is limited by tenantId. The rule and the order of the
// writes are tested in tests/messaging-chat-log.test.ts; this file is the thin I/O.
import { prisma } from "@/lib/db";
import { recordSentMessage, type ChatLog, type ChatLogDb } from "./chat-log";

const prismaChatLogDb: ChatLogDb = {
  async findChat(tenantId, jids) {
    return prisma.whatsAppChat.findFirst({
      where: { tenantId, remoteJid: { in: jids } },
      orderBy: { updatedAt: "desc" },
      select: { id: true, remoteJid: true },
    });
  },
  async createChat(row) {
    return prisma.whatsAppChat.create({
      data: { tenantId: row.tenantId, remoteJid: row.remoteJid, lastMessage: row.lastMessage, updatedAt: row.at },
      select: { id: true, remoteJid: true },
    });
  },
  async touchChat(id, lastMessage) {
    await prisma.whatsAppChat.update({ where: { id }, data: { lastMessage } });
  },
  async saveMessage(row) {
    await prisma.whatsAppMessage.upsert({
      where: { tenantId_keyId: { tenantId: row.tenantId, keyId: row.keyId } },
      update: {},
      create: {
        chatId: row.chatId,
        tenantId: row.tenantId,
        remoteJid: row.remoteJid,
        keyId: row.keyId,
        content: row.content,
        fromMe: true,
        timestamp: row.sentAt,
        type: "text",
      },
    });
  },
};

export const prismaChatLog: ChatLog = {
  record: (input) => recordSentMessage(prismaChatLogDb, input),
};
