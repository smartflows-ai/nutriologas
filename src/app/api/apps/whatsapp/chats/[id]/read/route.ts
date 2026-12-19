// src/app/api/apps/whatsapp/chats/[id]/read/route.ts
// Marks a chat read for the whole team (plan importadas-mover-google, W2; owner, 2026-12-19: one count per chat).
// Returns how many were unread, so the panel draws the "N mensajes no leídos" line. The panel calls it only while the
// page is visible and focused. Same permission as reading the chats; tenantId from the session.
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/permission-guard";
import { apiError } from "@/lib/api-errors";

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const access = await requirePermission("whatsapp.chats");
  if (!access.ok) return access.response;
  const { tenantId } = access;

  const chat = await prisma.whatsAppChat.findFirst({
    where: { id: params.id, tenantId },
    select: { id: true, unreadCount: true },
  });
  if (!chat) return apiError("whatsapp_chat_not_found", 404);
  if (chat.unreadCount > 0) {
    await prisma.whatsAppChat.updateMany({ where: { id: chat.id, tenantId }, data: { unreadCount: 0 } });
  }
  return Response.json({ wasUnread: chat.unreadCount });
}
