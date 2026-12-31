-- Run BEFORE going back to the previous code. That code sends its single message to any visit with no
-- "reminderSentAt", so a visit already asked by the new code would be asked again. This marks those as sent.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f before-revert.sql
UPDATE "appointments"
SET "reminderSentAt" = "confirmationRequestedAt"
WHERE "reminderSentAt" IS NULL
  AND "confirmationRequestedAt" IS NOT NULL
  AND "deletedAt" IS NULL
  AND "status" IN ('PENDING', 'CONFIRMED')
  AND "appointmentDate" > (now() AT TIME ZONE 'utc');
