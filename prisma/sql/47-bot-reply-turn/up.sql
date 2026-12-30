-- 47-bot-reply-turn (plan fix/bot-un-solo-turno): one reply per turn. One row per chat: the lock of the reply being sent
-- and the keyIds of the customer messages already answered (the last 50). The bot answers the messages of a turn at once,
-- and a second run for the same messages finds them answered or locked.
--   lockedUntil      end of the lock of the reply being sent. A reply that never reaches sync frees the chat by itself.
--   answeredKeyIds   WhatsApp ids of the customer messages already answered, newest last, at most 50 (kept in the app).
-- The row goes with its chat (ON DELETE CASCADE). Additive only: a new table, no existing row changes. The old code
-- never reads it, so apply BEFORE deploying the code (database first, code after).
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f up.sql
SET LOCAL lock_timeout = '5s';

-- CreateTable
CREATE TABLE "bot_reply_turns" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "lockedUntil" TIMESTAMP(3),
    "answeredKeyIds" JSONB NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bot_reply_turns_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bot_reply_turns_chatId_key" ON "bot_reply_turns"("chatId");

-- CreateIndex
CREATE INDEX "bot_reply_turns_tenantId_idx" ON "bot_reply_turns"("tenantId");

-- AddForeignKey
ALTER TABLE "bot_reply_turns" ADD CONSTRAINT "bot_reply_turns_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "whatsapp_chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Written by hand (not generated) ─────────────────────────────────────────
-- Row level security, like the other tables of public (see 36-whatsapp-media). Check after applying: relrowsecurity = true.
ALTER TABLE "bot_reply_turns" ENABLE ROW LEVEL SECURITY;
