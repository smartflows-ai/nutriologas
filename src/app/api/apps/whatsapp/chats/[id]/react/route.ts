// src/app/api/apps/whatsapp/chats/[id]/react/route.ts
// POST: a person of the business reacts to a message of a chat from the panel (ticket #250, rule 7). Body:
// { messageId, emoji } where emoji is one of the six of the panel, or "" to remove the reaction. The business comes from
// the session. The reaction goes out through the same messaging service as a reply (policy, opt-out, outbox, breaker) and
// is never held. It does not pause the bot. Every rule is in src/lib/chat-react.ts.
import { requirePermission } from "@/lib/permission-guard";
import { apiError } from "@/lib/api-errors";
import { reactToMessage } from "@/lib/chat-react";
import { realReactDeps } from "@/lib/chat-react-data";

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const access = await requirePermission("whatsapp.chats");
  if (!access.ok) return access.response;
  const { tenantId } = access;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || typeof body.messageId !== "string") return apiError("whatsapp_invalid_body", 400);

  const result = await reactToMessage(realReactDeps, { tenantId, chatId: params.id, messageId: body.messageId, emoji: body.emoji });
  if (!result.ok) return apiError(result.code, result.status);
  return Response.json({ ok: true, emoji: result.emoji });
}
