-- Exact reverse of up.sql. Deletes each product's handling and each chat's asked item (only run after the code that
-- reads them is gone). Items that were handled by a person go back to being sold and booked on their own.
ALTER TABLE "whatsapp_chats"
  DROP COLUMN "helpProductId";
ALTER TABLE "products"
  DROP COLUMN "botHandling";
DROP TYPE "BotHandling";
