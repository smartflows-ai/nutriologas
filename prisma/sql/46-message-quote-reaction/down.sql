-- 46-message-quote-reaction, reverse: removes the five columns. It deletes what was saved in them since the change
-- (quotes, reaction links and the real keys of bot replies): run it only to undo the change, and only after the code
-- that reads them is gone.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f down.sql
-- AlterTable
ALTER TABLE "whatsapp_messages" DROP COLUMN "quotedFromMe",
DROP COLUMN "quotedKeyId",
DROP COLUMN "quotedPreview",
DROP COLUMN "reactionToKeyId",
DROP COLUMN "waKeyId";
