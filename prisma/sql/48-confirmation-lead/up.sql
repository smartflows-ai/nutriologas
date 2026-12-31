-- 48-confirmation-lead: when the request to confirm goes out, apart from the reminder, and the switch of the reminder.
-- Two new columns (nullable, or with a default); no data changes, so the old code keeps working. The new code reads
-- them: database first.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f up.sql
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "confirmationLeadMinutes" INTEGER;
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "visitReminderEnabled" BOOLEAN NOT NULL DEFAULT true;
