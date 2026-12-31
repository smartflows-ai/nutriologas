// src/app/api/internal/whatsapp/sync/route.ts
import { prisma } from "@/lib/db";
import { answeredPatch, ownerTookOverPatch, resolvePatch } from "@/lib/help-actions";
import { isOptOut } from "@/lib/wa-optout";
import { messageContentOf } from "@/lib/wa-message-content";
import { echoPatchOf, messageLinksOf } from "@/lib/wa-message-links";
import { fetchMediaAtArrival, noteMediaFromSync } from "@/lib/wa-media-data";
import { mediaStoreConfigured } from "@/lib/wa-media-storage";
import { OPTED_OUT_PAUSE } from "@/lib/help-actions";
import { raiseHelpOnChat, type HelpChatRow, type HelpTenant } from "@/lib/help-requests";
import { customerWroteAboutHelp } from "@/lib/help-state";
import { HELP_CHAT_SELECT, HELP_TENANT_SELECT, realHelpDeps } from "@/lib/help-data";
import { REACTION_MESSAGE_TYPE, unreadChange } from "@/lib/chat-unread";
import { releaseTurn } from "@/lib/bot-turn-data";
import { markConfirmed } from "@/lib/reminder-actions";
import { ACTIVE_APPOINTMENT_STATUSES } from "@/lib/bot";
import { patientKeyOf } from "@/lib/patient-key";
import { visitsConfirmedByReaction } from "@/lib/reaction-confirm";
import { clinicLongDate, clinicTime } from "@/lib/reminder-messages";
import { usableTimeZone } from "@/lib/tenant-time-zone";
import { NextRequest } from "next/server";

/**
 * A customer's reaction to our confirmation request confirms the waiting visits of that customer. The target is the
 * message the reaction is stuck to (by its key or the real key of a bot reply); the rule is pure (`reaction-confirm.ts`).
 */
async function confirmByReaction(input: { tenantId: string; remoteJid: string; data: any }): Promise<void> {
  const emoji = input.data.message?.reactionMessage?.text;
  const targetKey = input.data.message?.reactionMessage?.key?.id;
  if (typeof targetKey !== "string" || typeof emoji !== "string" || emoji.trim() === "") return;
  const key = patientKeyOf(input.remoteJid.split("@")[0]);
  if (!key) return;

  const target = await prisma.whatsAppMessage.findFirst({
    where: { tenantId: input.tenantId, OR: [{ keyId: targetKey }, { waKeyId: targetKey }] },
    select: { fromMe: true, timestamp: true, content: true },
  });
  if (!target) return;

  const visits = await prisma.appointment.findMany({
    where: {
      tenantId: input.tenantId,
      patientKey: key,
      deletedAt: null,
      status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
      customerConfirmedAt: null,
      autoReleasedAt: null,
      appointmentDate: { gt: new Date() },
    },
    select: { id: true, appointmentDate: true, customerConfirmedAt: true, confirmationRequestedAt: true, autoReleasedAt: true },
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: input.tenantId }, select: { messageLanguage: true, timeZone: true } });
  const language = tenant?.messageLanguage ?? "es";
  const zone = usableTimeZone(tenant?.timeZone);
  const labelsOf = (v: { appointmentDate: Date }) => ({ date: clinicLongDate(v.appointmentDate, language, zone), time: clinicTime(v.appointmentDate, language, zone) });
  const picked = visitsConfirmedByReaction({ emoji, target, visits, labelsOf });
  for (const visit of picked) await markConfirmed(input.tenantId, visit.id, new Date());
}

export async function POST(req: NextRequest) {
  const apiKey = req.headers.get("x-internal-key");
  if (apiKey !== process.env.INTERNAL_API_KEY) {
    return Response.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    let body = await req.json();
    
    // Si n8n manda un array [ { instance, data } ], tomamos el primer elemento
    if (Array.isArray(body)) {
      body = body[0];
    }

    const { instance, data } = body;
    if (!instance || !data || typeof data !== 'object') {
      return Response.json({ error: "Payload invalido o incompleto", received: body }, { status: 400 });
    }

    // Validar estructura mínima de Evolution
    if (!data.key || !data.key.remoteJid) {
      return Response.json({ error: "Estructura de data.key.remoteJid no encontrada" }, { status: 400 });
    }

    // Extraer tenantId del nombre de la instancia (ej. slug-UUID)
    const uuidRegex = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    const match = instance.match(uuidRegex);
    const tenantId = match ? match[0] : instance; // Fallback a instance completa si no hay match

    // One chat per contact: when Evolution gives the phone JID next to an @lid key, store under the phone JID.
    const alt = data.key.remoteJidAlt;
    const remoteJid = typeof alt === "string" && alt.endsWith("@s.whatsapp.net") ? alt : data.key.remoteJid;
    const fromMe = !!data.key.fromMe;
    const keyId = data.key.id;
    if (!keyId) return Response.json({ error: "Falta ID del mensaje (key.id)" }, { status: 400 });

    const pushName = data.pushName || null;
    const timestamp = data.messageTimestamp ? new Date(data.messageTimestamp * 1000) : new Date();

    // Extraer contenido del mensaje
    const content = messageContentOf(data.message);
    // #250: the message it answers (a quote) or the message a reaction is stuck to. contextInfo is read inside the
    // message and outside it (data.contextInfo).
    const links = messageLinksOf(data.message, data.contextInfo, remoteJid);

    // A bot reply to a patient who opted out was blocked by the send route and never delivered: it is not stored, so
    // the chat history and the last message do not show it (QA 2026-11-20).
    if (fromMe && keyId.startsWith("bot-")) {
      const existing = await prisma.whatsAppChat.findUnique({
        where: { tenantId_remoteJid: { tenantId, remoteJid } },
        select: { optedOutAt: true },
      });
      if (existing?.optedOutAt) return Response.json({ ok: true, skipped: "opted_out" });
    }

    // 1. Asegurar que el Chat existe (o actualizarlo)
    const chat = await (prisma as any).whatsAppChat.upsert({
      where: {
        tenantId_remoteJid: { tenantId, remoteJid }
      },
      update: {
        pushName: fromMe ? undefined : pushName, // No sobrescribir pushName si nosotros mandamos el mensaje
        lastMessage: content,
        updatedAt: timestamp,
      },
      create: {
        tenantId,
        remoteJid,
        pushName: fromMe ? null : pushName,
        lastMessage: content,
        updatedAt: timestamp,
      }
    });

    // A customer who writes again while a person is needed and nobody took the chat, or who writes after the chat was
    // marked handled (so the flag shows when the bot escalates again): the panel says so.
    const wroteAboutHelp = customerWroteAboutHelp(
      { priority: chat.helpPriority, takenAt: chat.helpTakenAt, resolvedAt: chat.helpResolvedAt },
      timestamp,
      content,
    );
    if (!fromMe && !data.message?.reactionMessage && wroteAboutHelp) {
      await (prisma as any).whatsAppChat.update({ where: { id: chat.id }, data: { helpCustomerWroteAt: timestamp } });
    }

    // Opt-out (ban prevention): the customer asked to stop. Record it, so proactive messages (reminders,
    // confirmations) skip them, and turn the bot off for this contact. A later message never re-enables it;
    // only an explicit new consent does. The chat also lands in "Necesitan ayuda" (reason opted_out), so a person
    // reads it: a detection can be wrong, and only "Reactivar mensajes" (after confirming with the patient) lifts it.
    if (!fromMe && !chat.optedOutAt && isOptOut(content)) {
      const optedOut = await prisma.whatsAppChat.update({
        where: { id: chat.id },
        data: { optedOutAt: timestamp, optedOutSource: "inbound_keyword", botEnabled: false, botPausedReason: OPTED_OUT_PAUSE },
        select: HELP_CHAT_SELECT,
      });
      const helpTenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: HELP_TENANT_SELECT });
      if (helpTenant) {
        await raiseHelpOnChat(realHelpDeps, helpTenant as HelpTenant, optedOut as HelpChatRow, "opted_out", new Date()).catch(
          (error: unknown) => console.error("[whatsapp/sync] opt-out help request failed", error instanceof Error ? error.name : "error"),
        );
      }
    }

    // 2. Guardar el Mensaje.
    // Messages the owner sends (from the phone) pause the bot for this contact. Bot replies do not:
    // the bot stores its reply under a "bot-" key before sending, and Evolution's echo of that reply
    // (a different key) is matched by content in the same chat within the last minute.
    const isBotRecord = fromMe && keyId.startsWith("bot-");
    let isEcho = false;
    if (fromMe && !isBotRecord) {
      const alreadyStored = await prisma.whatsAppMessage.findUnique({
        where: { tenantId_keyId: { tenantId, keyId } },
        select: { id: true },
      });
      // A bot reply is stored under the phone JID, while an @lid contact's echo arrives under the raw JID.
      // Match on either JID of this contact.
      const contactJids = [remoteJid, data.key.remoteJidAlt].filter(
        (jid): jid is string => typeof jid === "string" && jid.includes("@")
      );
      const botRecord = alreadyStored
        ? null
        : await (prisma as any).whatsAppMessage.findFirst({
            where: {
              tenantId,
              remoteJid: { in: contactJids },
              fromMe: true,
              keyId: { startsWith: "bot-" },
              content,
              timestamp: { gte: new Date(Date.now() - 60_000) },
            },
            select: { id: true, waKeyId: true },
          });
      isEcho = !!alreadyStored || !!botRecord;
      // #250: the echo of a bot reply carries the real WhatsApp key. It is noted on the bot's own row (no new row), so
      // a reaction or a quote that points to this message finds it.
      const echoPatch = botRecord ? echoPatchOf(botRecord, keyId) : null;
      if (botRecord && echoPatch) {
        await prisma.whatsAppMessage.update({ where: { id: botRecord.id }, data: echoPatch }).catch((error: unknown) =>
          console.error("[whatsapp/sync] echo key note failed", error instanceof Error ? error.name : "error"),
        );
      }
    }
    // A reaction is not a written message, so it never pauses the bot.
    const isReaction = !!data.message?.reactionMessage;
    const ownerWroteToContact = fromMe && !isBotRecord && !isEcho && !isReaction;

    // #182: the row of a file noted below; its download runs last, after every write of the chat's state.
    let mediaId: string | null = null;
    if (!isEcho) {
      // One row per business and WhatsApp id (a retry does nothing). Until 35-message-key-drop-global is applied,
      // the old global index can still refuse a message another business stored: log it, keep the sync going.
      // The new-message count (W2): "new" is decided by the insert itself, not by a read before it, so the same
      // message arriving twice at once adds one. The count changes in the same transaction as the insert.
      const unread = unreadChange({ fromMe, isReaction, isNew: true, personWrote: ownerWroteToContact });
      const stored = await prisma
        .$transaction(async (tx) => {
          const row = await tx.whatsAppMessage.create({
            data: {
              chatId: chat.id,
              tenantId,
              remoteJid,
              keyId,
              content,
              fromMe,
              timestamp,
              type: isReaction ? REACTION_MESSAGE_TYPE : data.message?.imageMessage ? "image" : "text",
              quotedKeyId: links.quotedKeyId,
              quotedPreview: links.quotedPreview,
              quotedFromMe: links.quotedFromMe,
              reactionToKeyId: links.reactionToKeyId,
            },
            select: { id: true },
          });
          if (unread !== "none") {
            await tx.whatsAppChat.update({
              where: { id: chat.id },
              data: { unreadCount: unread === "increment" ? { increment: 1 } : 0 },
            });
          }
          return row;
        })
        .catch(async (error: unknown) => {
          if ((error as { code?: string })?.code !== "P2002") throw error;
          // Already stored (a retry): nothing is counted again. Until 35-message-key-drop-global is applied, the old
          // global index can also refuse a message another business stored: log it, keep the sync going.
          const existing = await prisma.whatsAppMessage.findUnique({
            where: { tenantId_keyId: { tenantId, keyId } },
            select: { id: true },
          });
          if (!existing) console.warn("[whatsapp/sync] message id already stored by another business; skipped until migration 35");
          return existing;
        });

      // #182 / #213: the file a message carries gets its row, for any business, only when the store is configured
      // (without it nothing is kept, so nothing is noted). Only its shape is read, never the file: a base64 in the
      // event is not stored. A failure here never breaks the sync of the message.
      if (stored && mediaStoreConfigured()) {
        mediaId = await noteMediaFromSync({ tenantId, chatId: chat.id, messageId: stored.id, keyId, fromMe, message: data.message, receivedAt: timestamp })
          .catch((error: unknown) => {
            console.error("[whatsapp/sync] media row failed", error instanceof Error ? error.name : "error");
            return null;
          });
      }
    }

    // The bot's own reply is stored: the chat's reply lock is released (one reply per turn, plan fix/bot-un-solo-turno).
    // A reply to a file ("bot-media-") holds no lock. A failure here never breaks the sync.
    if (fromMe && keyId.startsWith("bot-") && !keyId.startsWith("bot-media-")) {
      await releaseTurn(tenantId, chat.id).catch((error: unknown) =>
        console.error("[whatsapp/sync] turn release failed", error instanceof Error ? error.name : "error"),
      );
    }

    // A customer's 👍 / ✅ / 👌 on OUR confirmation request confirms the waiting visit (plan fix/bot-un-solo-turno). No
    // reply is sent and the bot does not run. A failure here never breaks the sync.
    if (!fromMe && isReaction && !isEcho) {
      await confirmByReaction({ tenantId, remoteJid, data }).catch((error: unknown) =>
        console.error("[whatsapp/sync] reaction confirmation failed", error instanceof Error ? error.name : "error"),
      );
    }

    if (ownerWroteToContact && chat.botEnabled) {
      await (prisma as any).whatsAppChat.update({
        where: { id: chat.id },
        data: { botEnabled: false, botPausedReason: "owner_reply" },
      });
    }

    // A person answering from their phone means the chat was taken care of; any reply (the bot's included) ends an
    // "unanswered" help request, because its cause is gone.
    const replied = fromMe && !isEcho && !isReaction;
    // A person's answer from the phone stops the escalation and keeps the request open until it is marked handled
    // (answeredPatch). Only the "no reply" request clears completely, because its cause is gone with any reply.
    const unanswered = String(chat.helpReason ?? "").startsWith("unanswered");
    if (replied && chat.helpPriority > 0 && (ownerWroteToContact || unanswered)) {
      const helpPatch = unanswered ? resolvePatch() : answeredPatch(timestamp);
      await (prisma as any).whatsAppChat.update({
        where: { id: chat.id },
        // A person writing into a chat paused by a hand-off: it stays paused, as "a person is writing".
        data: {
          ...helpPatch,
          // An "unanswered" request is cleared by this same write, so it does not keep the hand-off reason.
          ...(ownerWroteToContact && !chat.botEnabled
            ? ownerTookOverPatch(chat.botPausedReason, chat.helpPriority > 0 && !unanswered)
            : {}),
        },
      });
    }

    // 3. Loop guard: si el bot ya envió ≥3 mensajes a este JID en los últimos 60s,
    //    asumimos un loop runaway y dejamos de responder.
    let shouldRespond = true;
    let loopReason: string | null = null;

    if (!fromMe) {
      const cutoff = new Date(Date.now() - 60_000);

      const recentBotMessages = await (prisma as any).whatsAppMessage.count({
        where: {
          tenantId,
          remoteJid,
          fromMe: true,
          timestamp: { gte: cutoff },
        },
      });

      if (recentBotMessages >= 3) {
        shouldRespond = false;
        loopReason = `loop_detected: ${recentBotMessages} bot messages in last 60s`;
        console.warn(`[whatsapp/sync] Loop guard triggered for ${remoteJid} — ${loopReason}`);
      }
    }

    // #182, LAST: a light file is fetched right away, inside one deadline (INLINE_DEADLINE_MS, 6 s for the whole
    // attempt). Everything above (the bot pause when the owner writes, the end of a help request, the loop guard) is
    // already written, so a slow download or a cut request never puts them at risk. A heavier file, or one that does
    // not make it, waits for the 15-minute round. A failure here never breaks the sync.
    if (mediaId) {
      await fetchMediaAtArrival(mediaId)
        .catch((error: unknown) => console.error("[whatsapp/sync] media fetch failed", error instanceof Error ? error.name : "error"));
    }

    return Response.json({ success: true, chatId: chat.id, shouldRespond, loopReason });
  } catch (error: any) {
    console.error("Error syncing WhatsApp message:", error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}
