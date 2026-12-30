// src/app/api/internal/bot/pending/route.ts
// POST: Customer messages that have not been answered yet, and whether this run holds the newest one.
// n8n waits a few seconds after each message. Only the run that holds the newest message answers,
// with all the pending text, so a customer who types in several messages gets one reply.
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { contactJids, isInternalKeyValid, normalizeCustomerPhone, resolveBotTenant } from "@/lib/bot";
import { answerWindowOf, beforeCutOff, decideTurn, pendingInput } from "@/lib/bot-turn";
import { acquireTurn, loadTurn } from "@/lib/bot-turn-data";

export async function POST(req: NextRequest) {
  if (!isInternalKeyValid(req)) return Response.json({ error: "No autorizado" }, { status: 401 });

  const { instance, customerPhone, remoteJid, remoteJidAlt, keyId, turns, waits } = await req.json().catch(() => ({}));
  const bot = await resolveBotTenant(instance);
  if (!bot) return Response.json({ error: "Instancia de WhatsApp no encontrada" }, { status: 404 });

  const digits =
    normalizeCustomerPhone(remoteJid, remoteJidAlt) ??
    (customerPhone ? String(customerPhone).replace(/\D/g, "") : null);
  const jids = contactJids(digits, remoteJid, remoteJidAlt);

  // Every chat row of this contact: messages may be split across them.
  const chats = jids.length
    ? await prisma.whatsAppChat.findMany({
        where: { tenantId: bot.tenantId, remoteJid: { in: jids } },
        select: { id: true, botEnabled: true, remoteJid: true, botPausedReason: true, helpRequestedAt: true },
      })
    : [];

  // No stored chat yet: answer the message this run was started for.
  if (chats.length === 0) return Response.json({ isLatest: true, botEnabled: true, text: null });

  // New flow: a pause caused only by a file the bot cannot read keeps the texts written before that file open for one
  // answer (answerWindowOf). Any other pause closes it, as before.
  if (turns === true) {
    const window = answerWindowOf(chats);
    if (!window.open) return Response.json({ turn: "skip", isLatest: false, botEnabled: false, text: null });
  } else if (chats.some((chat) => !chat.botEnabled)) {
    // The owner paused this contact while the run was waiting: do not answer.
    return Response.json({ isLatest: false, botEnabled: false, text: null });
  }

  const chatIds = chats.map((chat) => chat.id);

  // New flow (plan fix/bot-un-solo-turno): one reply per turn, decided by bot-turn.ts. Without `turns` the old
  // answer below is unchanged, so the workflow in production keeps working until its delivery is pasted.
  if (turns === true) {
    const phoneJid = digits ? `${digits}@s.whatsapp.net` : null;
    const canonical = chats.find((chat) => chat.remoteJid === phoneJid) ?? chats[0];
    const rows = await prisma.whatsAppMessage.findMany({
      where: { chatId: { in: chatIds } },
      orderBy: { timestamp: "desc" },
      take: 200,
      select: { keyId: true, content: true, type: true, fromMe: true, timestamp: true },
    });
    const state = await loadTurn(bot.tenantId, canonical.id);
    const now = new Date();
    const window = answerWindowOf(chats);
    const pending = beforeCutOff(pendingInput(rows.reverse(), new Set(state.answeredKeyIds), now), window.before);
    const decision = decideTurn({
      pending,
      keyId: String(keyId ?? ""),
      now,
      lockedUntil: state.lockedUntil,
      waits: Number(waits) || 0,
    });
    if (decision.action === "answer") {
      const won = await acquireTurn(bot.tenantId, canonical.id, decision.covers, now);
      if (!won) return Response.json({ turn: "wait", waitSeconds: 1, botEnabled: true, isLatest: false, text: null });
      const text = pending.map((m) => m.content).join("\n");
      return Response.json({ turn: "answer", isLatest: true, botEnabled: true, text });
    }
    if (decision.action === "wait") {
      return Response.json({ turn: "wait", waitSeconds: decision.waitSeconds, botEnabled: true, isLatest: false, text: null });
    }
    return Response.json({ turn: "skip", isLatest: false, botEnabled: true, text: null });
  }

  // Pending = customer text messages after the last message we sent (bot or owner).
  const lastOutgoing = await prisma.whatsAppMessage.findFirst({
    where: { chatId: { in: chatIds }, fromMe: true },
    orderBy: { timestamp: "desc" },
    select: { timestamp: true },
  });
  const inbound = await prisma.whatsAppMessage.findMany({
    where: {
      chatId: { in: chatIds },
      fromMe: false,
      ...(lastOutgoing ? { timestamp: { gt: lastOutgoing.timestamp } } : {}),
    },
    orderBy: { timestamp: "asc" },
    select: { keyId: true, content: true },
  });
  // Reactions and placeholders are not questions; leave them out of the reply input.
  const pending = inbound.filter(
    (m) => !m.content.startsWith("Reacción") && !m.content.startsWith("[")
  );

  // Only text counts: a reaction sent after the question must not cancel the answer.
  const newest = pending[pending.length - 1];
  const isLatest = !newest || newest.keyId === keyId;

  return Response.json({
    isLatest,
    botEnabled: true,
    text: pending.length ? pending.map((m) => m.content).join("\n") : null,
  });
}
