// src/lib/bot-turn-data.ts
// I/O of the one-reply-per-turn rule (bot-turn.ts holds the rules). Every query is scoped by tenantId and chatId.
import { prisma } from "@/lib/db";
import { LOCK_SECONDS, withAnswered } from "@/lib/bot-turn";

export interface TurnState {
  lockedUntil: Date | null;
  answeredKeyIds: string[];
}

function answeredOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** The turn state of a chat. A chat with no row yet has no lock and nothing answered. */
export async function loadTurn(tenantId: string, chatId: string): Promise<TurnState> {
  const row = await prisma.botReplyTurn.findFirst({
    where: { tenantId, chatId },
    select: { lockedUntil: true, answeredKeyIds: true },
  });
  return row ? { lockedUntil: row.lockedUntil, answeredKeyIds: answeredOf(row.answeredKeyIds) } : { lockedUntil: null, answeredKeyIds: [] };
}

/**
 * Takes the lock of the chat and records the messages this reply covers as answered. Atomic: the update only passes
 * when no lock is held (or it has expired), so two runs cannot both answer. Returns false when another run got it.
 */
export async function acquireTurn(tenantId: string, chatId: string, covers: readonly string[], now: Date): Promise<boolean> {
  await prisma.botReplyTurn.upsert({
    where: { chatId },
    create: { tenantId, chatId, answeredKeyIds: [] },
    update: {},
  });
  const current = await loadTurn(tenantId, chatId);
  const result = await prisma.botReplyTurn.updateMany({
    where: {
      tenantId,
      chatId,
      OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
    },
    data: {
      lockedUntil: new Date(now.getTime() + LOCK_SECONDS * 1000),
      answeredKeyIds: withAnswered(current.answeredKeyIds, covers),
    },
  });
  return result.count === 1;
}

/** Frees the lock once the reply is stored (called by whatsapp/sync when the bot's own message arrives). */
export async function releaseTurn(tenantId: string, chatId: string): Promise<void> {
  await prisma.botReplyTurn.updateMany({ where: { tenantId, chatId }, data: { lockedUntil: null } });
}
