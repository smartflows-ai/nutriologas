-- Exact reverse of up.sql. Forgets when each chat was marked handled (only run after the code that reads it is gone);
-- with the old code, a chat marked handled whose last message is the customer's raises the unanswered alert again.
ALTER TABLE "whatsapp_chats"
  DROP COLUMN "helpResolvedAt";
