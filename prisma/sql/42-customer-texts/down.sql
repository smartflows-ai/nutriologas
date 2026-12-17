-- 42-customer-texts, undo: drops the ten columns, and with them every text a business wrote there and the state of the
-- switches (they go back to the default texts and the thanks message off). Run only when no deployed code reads
-- these columns (revert the code first), and copy the written texts first if they must be kept.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f down.sql
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "tenants" DROP COLUMN "autoReleaseEnabled",
DROP COLUMN "cancelledNoticeEnabled",
DROP COLUMN "cancelledTemplate",
DROP COLUMN "completionMessageEnabled",
DROP COLUMN "completionTemplate",
DROP COLUMN "confirmedNoticeEnabled",
DROP COLUMN "confirmedTemplate",
DROP COLUMN "deadlineNoticeTemplate",
DROP COLUMN "movedNoticeEnabled",
DROP COLUMN "movedTemplate";
