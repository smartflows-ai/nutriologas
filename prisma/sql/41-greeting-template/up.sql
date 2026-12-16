-- 41-greeting-template: the WhatsApp assistant's greeting, written by each business in "Mensajes al cliente"
-- (plan saludo-responsable). Null means the default greeting of the business language, which is exactly today's text,
-- so every business keeps greeting as today after this runs.
-- Additive only: one nullable column, no default, no rewrite of existing rows; the old code keeps working. The new code
-- reads the column in the bot context, so it must not be merged before this runs (database first).
-- Number: 40 is taken by the "confirmación sin cancelar" branch (40-release-unconfirmed); renumber if this ships first.
-- Generated with `prisma migrate diff` from the schema of main to the schema of this change; do not edit it by hand.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f up.sql
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "greetingTemplate" TEXT;
