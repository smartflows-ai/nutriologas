-- 43-reminders-resumed-at: when the business turns the reminders back on, the moment is stored here.
-- A visit whose confirmation deadline passed while the reminders were off is not released by the job at that moment:
-- only visits whose deadline falls after this moment are released by the job. Null = never turned on again (as before).
-- Additive only: nothing existing changes and no row is rewritten; the old code ignores the column. Database first.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f up.sql
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN "remindersResumedAt" TIMESTAMP(3);
