-- 45-birth-year, reverse: removes the two columns. It deletes what was captured in them since the change (birth years
-- and the dates of stated ages): run it only to undo the change, and only after the code that reads them is gone.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f down.sql
-- AlterTable
ALTER TABLE "appointments" DROP COLUMN "customerAgeStatedOn",
DROP COLUMN "customerBirthYear";
