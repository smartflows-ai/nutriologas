-- 37-product-bot-handling: a catalog item can be handled by a person (src/lib/item-handoff.ts).
-- Every existing product defaults to AUTO, so nothing changes until an owner picks another value.
-- helpProductId: which item the customer asked about in a chat that needs a person. Plain column (no foreign key):
-- it is read with the tenant filter, so a deleted item just shows no name.
-- Additive only. Apply BEFORE deploying the code that reads it (database first, code after).
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f up.sql
CREATE TYPE "BotHandling" AS ENUM ('AUTO', 'INFO_THEN_STAFF', 'STAFF_ONLY');
ALTER TABLE "products"
  ADD COLUMN "botHandling" "BotHandling" NOT NULL DEFAULT 'AUTO';
ALTER TABLE "whatsapp_chats"
  ADD COLUMN "helpProductId" TEXT;
