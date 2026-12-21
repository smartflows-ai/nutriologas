// src/lib/visit-chat-link-data.ts
// The agenda read for #245 D10: the chat of each visit's phone, in one query per load. The rule is pure
// (visit-chat-link.ts). The permission is decided here, on the server: a person without `whatsapp.chats` never
// receives a chat id. "Connected" is the stored status of the business's WhatsApp line (no call to the WhatsApp server).
import { prisma } from "@/lib/db";
import { candidateJidsOf, chatIdsByKey, chatLinkAllowed } from "@/lib/visit-chat-link";

const WHATSAPP_CONNECTED = "connected";

export async function chatIdsForVisits(
  tenantId: string,
  canSeeChats: boolean,
  phones: readonly (string | null | undefined)[]
): Promise<Map<string, string>> {
  const none = new Map<string, string>();
  if (!tenantId || !canSeeChats) return none;
  const jids = candidateJidsOf(phones);
  if (jids.length === 0) return none;
  // Both reads are filtered by the business; they run together, the chats are dropped when the line is not connected.
  const [app, chats] = await Promise.all([
    prisma.connectedApp.findUnique({
      where: { tenantId_provider: { tenantId, provider: "WHATSAPP" } },
      select: { waStatus: true },
    }),
    prisma.whatsAppChat.findMany({
      where: { tenantId, remoteJid: { in: jids } },
      select: { id: true, remoteJid: true, updatedAt: true },
    }),
  ]);
  return chatLinkAllowed({ canSeeChats, connected: app?.waStatus === WHATSAPP_CONNECTED }) ? chatIdsByKey(chats) : none;
}
