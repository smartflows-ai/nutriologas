-- Exact reverse of up.sql: drops the request time and the reminder switch each business saved. Only after the code that reads it is gone.
-- Run before-revert.sql first.
ALTER TABLE "tenants" DROP COLUMN IF EXISTS "confirmationLeadMinutes";
ALTER TABLE "tenants" DROP COLUMN IF EXISTS "visitReminderEnabled";
