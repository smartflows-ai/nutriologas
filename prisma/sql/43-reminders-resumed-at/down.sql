-- 43-reminders-resumed-at, undo: drops the column. Run only after the code that reads it is reverted.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f down.sql
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "tenants" DROP COLUMN "remindersResumedAt";
