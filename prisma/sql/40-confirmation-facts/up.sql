-- 40-confirmation-facts: what was asked, until when, and when a visit got its current time.
-- Three nullable columns on "appointments"; no existing column changes, so the old code keeps working.
-- The new code reads them, so this runs before it is deployed (database first).
-- The UPDATE keeps today's behavior for visits already asked: a "si" still counts and they stay in Confirmations.
-- They get no deadline, so they are never released automatically. It is safe to run again after the deploy, to catch
-- reminders the old code sent in between.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f up.sql
ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "confirmationRequestedAt" TIMESTAMP(3);
ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "confirmationDeadlineAt" TIMESTAMP(3);
ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "timeSetAt" TIMESTAMP(3);

UPDATE "appointments"
SET "confirmationRequestedAt" = "reminderSentAt"
WHERE "confirmationRequestedAt" IS NULL
  AND "reminderSentAt" IS NOT NULL
  AND "customerConfirmedAt" IS NULL
  AND "autoReleasedAt" IS NULL
  AND "deletedAt" IS NULL
  AND "status" IN ('PENDING', 'CONFIRMED')
  AND "appointmentDate" > (now() AT TIME ZONE 'utc')
  AND "tenantId" IN (SELECT "id" FROM "tenants" WHERE "confirmationRequired");
