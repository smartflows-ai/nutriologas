-- 38-minors-policy / down.sql: exact reverse of up.sql (ticket #177). Run only after the code that reads these
-- columns is gone.
-- It deletes the stored data: every business's minors policy and every visit's companion name.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f down.sql
SET LOCAL lock_timeout = '5s';

ALTER TABLE "appointments" DROP COLUMN "companionName";

ALTER TABLE "tenants" DROP COLUMN "minorsPolicy";

DROP TYPE "MinorsPolicy";
