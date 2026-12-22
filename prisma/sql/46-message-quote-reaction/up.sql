-- 46-message-quote-reaction: a chat message can remember which message it answers and which message a reaction is stuck
-- to (ticket #250, plan whatsapp-vista-wa-ui). whatsapp/sync fills them from the event; the chats screen shows a quote
-- above the text and a reaction as a small badge on its message.
--   quotedKeyId     WhatsApp id of the message this one answers.
--   quotedPreview   short text of the quoted message, 200 characters at most. Text of the same chat: it goes with it.
--   quotedFromMe    who wrote the quoted message: true the business, false the contact, NULL when it cannot be told.
--   reactionToKeyId WhatsApp id of the message a reaction is stuck to (set also when the reaction was removed).
--   waKeyId         the real WhatsApp key of a bot reply, noted when its echo arrives (the bot stores its reply under
--                   a "bot-" key). A reaction or a quote finds a message by keyId OR waKeyId.
-- All nullable, no default: existing rows do not change and the table is not rewritten. No index: reactions and quotes
-- are matched in memory over the loaded messages, and the panel reacts to one message inside one chat (chatId is indexed).
-- Additive only. Apply BEFORE deploying the code that reads them (database first, code after): the new code selects
-- these columns on every message query, the old code ignores them.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f up.sql
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "whatsapp_messages" ADD COLUMN     "quotedFromMe" BOOLEAN,
ADD COLUMN     "quotedKeyId" TEXT,
ADD COLUMN     "quotedPreview" VARCHAR(200),
ADD COLUMN     "reactionToKeyId" TEXT,
ADD COLUMN     "waKeyId" TEXT;
