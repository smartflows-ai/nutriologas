-- 45-birth-year: a person may give a birth year instead of an age, and an age now carries the moment it was said
-- (ticket #247, plan edad-opcional-ano-nacimiento). The app counts the age every time from these columns, with the
-- business's "today" (src/lib/age-account.ts), so a stored age no longer stays old forever.
--   customerBirthYear   the birth year somebody said (1900 to the current year of the business).
--   customerAgeStatedOn when customerAge was said. NULL for every visit from before this change: such an age is
--                       read as it is, exactly as today.
-- Both nullable, no default: existing visits do not change and the table is not rewritten.
-- Additive only. Apply BEFORE deploying the code that reads them (database first, code after): the new code selects
-- these columns on every appointment query, the old code ignores them.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f up.sql
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "customerAgeStatedOn" TIMESTAMP(3),
ADD COLUMN     "customerBirthYear" INTEGER;
