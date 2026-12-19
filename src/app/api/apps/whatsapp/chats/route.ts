// src/app/api/apps/whatsapp/chats/route.ts
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/permission-guard";
import { NextRequest } from "next/server";
import { canAssignHelp } from "@/lib/help-actions";
import { compareChatsForViewer } from "@/lib/chat-order";
import { getTenantTimeZone } from "@/lib/tenant-time-zone";

export async function GET(req: NextRequest) {
  const access = await requirePermission("whatsapp.chats");
  if (!access.ok) return access.response;
  const { tenantId } = access;
  const viewerId = access.session.user.id ?? "";

  try {
    // Consultar chats guardados localmente. Every chat is listed; the order puts help priority first, then the chats
    // the viewer is in charge of, then other assistants' chats (see chat-order.ts).
    const found = await prisma.whatsAppChat.findMany({
      where: { tenantId },
      orderBy: [{ helpPriority: "desc" }, { updatedAt: "desc" }],
      select: {
        id: true,
        remoteJid: true,
        pushName: true,
        lastMessage: true,
        updatedAt: true,
        botEnabled: true,
        botPausedReason: true,
        helpReason: true,
        helpPriority: true,
        helpRequestedAt: true,
        helpTakenAt: true,
        helpCustomerWroteAt: true,
        helpProductId: true,
        optedOutAt: true,
        unreadCount: true,
        assignedToId: true,
        assignedTo: { select: { name: true, email: true } },
      }
    });
    // The name of the item each chat asked about, read with the same business filter.
    const askedIds = found.map((c) => c.helpProductId).filter((id): id is string => Boolean(id));
    const asked = askedIds.length
      ? await prisma.product.findMany({ where: { tenantId, id: { in: askedIds } }, select: { id: true, name: true } })
      : [];
    const nameOf = new Map(asked.map((p) => [p.id, p.name]));
    // The time of each chat's last message, in one query (W2). Not updatedAt: it also moves when the bot is switched
    // or help is asked, and would show a wrong time.
    const chatIds = found.map((c) => c.id);
    const lastTimes = chatIds.length
      ? await prisma.whatsAppMessage.groupBy({
          by: ["chatId"],
          where: { tenantId, chatId: { in: chatIds } },
          _max: { timestamp: true },
        })
      : [];
    const lastAt = new Map(lastTimes.map((row) => [row.chatId, row._max.timestamp]));
    const chats = [...found]
      .sort((a, b) => compareChatsForViewer(a, b, viewerId))
      .map((chat) => ({
        ...chat,
        helpProductName: chat.helpProductId ? nameOf.get(chat.helpProductId) ?? null : null,
        lastMessageAt: lastAt.get(chat.id) ?? null,
      }));

    // Only the owner assigns chats, so only the owner receives the list of assistants to choose from.
    const assistants = canAssignHelp(access.role)
      ? await prisma.user.findMany({
          where: { tenantId, role: "STAFF", isActive: true },
          select: { id: true, name: true, email: true, whatsappNumber: true },
          orderBy: { createdAt: "asc" },
        })
      : [];

    // The business's clock: the panel reads "Hoy", "Ayer" and the times on it (W2).
    const timeZone = await getTenantTimeZone(tenantId);
    return Response.json({ chats, assistants, viewerId, timeZone });
  } catch (error: any) {
    console.error("Error loading local WhatsApp chats:", error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}
