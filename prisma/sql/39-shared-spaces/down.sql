-- 39-shared-spaces / down.sql: exact reverse of up.sql. Run only after the code that reads these tables is gone.
-- It deletes the stored data: every space of every business and every link between a service and a space.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f down.sql
SET LOCAL lock_timeout = '5s';

DROP TABLE "product_resources";

DROP TABLE "resources";
