-- Reverts 40-confirmation-facts. Run it only after the code that reads these columns is rolled back.
ALTER TABLE "appointments" DROP COLUMN IF EXISTS "confirmationRequestedAt";
ALTER TABLE "appointments" DROP COLUMN IF EXISTS "confirmationDeadlineAt";
ALTER TABLE "appointments" DROP COLUMN IF EXISTS "timeSetAt";
