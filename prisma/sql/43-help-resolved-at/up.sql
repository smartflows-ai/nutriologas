-- 43-help-resolved-at: remember when a person marked a chat as handled (src/lib/help-actions.ts resolvePatch).
-- The unanswered-customer check (src/lib/help-requests.ts detectUnanswered, run every 15 minutes) ignores a customer
-- message sent before that moment, so marking a chat handled without writing a reply no longer raises the same alert
-- again. Only a message written after it can reopen the request.
-- Nullable, no default: existing chats stay as they are (NULL = never marked handled, today's behavior). A column that
-- is nullable and has no default is added without rewriting the table.
-- Additive only. Apply BEFORE deploying the code that reads it (database first, code after).
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f up.sql
ALTER TABLE "whatsapp_chats"
  ADD COLUMN "helpResolvedAt" TIMESTAMP(3);
