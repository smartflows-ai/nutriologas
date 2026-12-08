-- 38-minors-policy (ticket #177): per-business policy for minors (under 18) when booking.
-- tenants.minorsPolicy: ALLOWED (as today, the default for every business), WITH_COMPANION (a minor comes with an
-- adult, whose first name and surname are asked on each visit) or NOT_SERVED (a minor is not booked).
-- appointments.companionName: that adult's name, kept only for a minor under WITH_COMPANION; null otherwise.
-- Additive only: one new enum and two new columns. Every existing business gets ALLOWED, which keeps today's
-- behaviour, and every existing visit gets null. The old code ignores both columns, so apply BEFORE deploying the
-- code (database first). The new code reads both in every appointment and tenant query, so it must not be merged
-- before this runs.
-- Generated with `prisma migrate diff` from the schema of main to the schema of this change; do not edit by hand.
-- No new table, so no row level security change.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f up.sql
-- The ALTER on "appointments" takes an exclusive lock: fail fast instead of queueing in front of the visit queries.
SET LOCAL lock_timeout = '5s';
-- CreateEnum
CREATE TYPE "MinorsPolicy" AS ENUM ('ALLOWED', 'WITH_COMPANION', 'NOT_SERVED');

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "minorsPolicy" "MinorsPolicy" NOT NULL DEFAULT 'ALLOWED';

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "companionName" TEXT;
