-- 41-greeting-template, undo: drops the column, and with it every greeting a business wrote (they go back to the
-- default). Run only when no deployed code reads tenants."greetingTemplate" (revert the code first), and copy the
-- written greetings first if they must be kept.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f down.sql
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "tenants" DROP COLUMN "greetingTemplate";
