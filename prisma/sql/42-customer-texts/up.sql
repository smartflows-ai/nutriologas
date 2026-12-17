-- 42-customer-texts: every message the app sends to a patient can be written by the business (plan customer-messages).
-- Five optional texts and one switch on "tenants". Null text = the default of the message language, which is exactly
-- today's text, and the switch is off, so every business behaves as today after this runs.
--   deadlineNoticeTemplate  the sentence "si no la confirmas antes de las [Hora límite], se cancelará"
--   confirmedTemplate       cita confirmada (Confirmar button, Confirmaciones tab, the bot's reply to "sí")
--   movedTemplate           cita movida desde el panel
--   cancelledTemplate       cita cancelada por el negocio o por el paciente (not the release for lack of confirmation)
--   completionTemplate      gracias al marcar "Atendida", with the link to book again
--   completionMessageEnabled  sends completionTemplate (or its default) on "Atendida"; off by default
-- Additive only: no existing column changes and no row is rewritten; the old code ignores the new columns. The new code
-- reads them, so this runs before it is deployed (database first).
-- Generated with `prisma migrate diff` from the schema of main to the schema of this change; do not edit it by hand.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f up.sql
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "cancelledTemplate" TEXT,
ADD COLUMN     "completionMessageEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "completionTemplate" TEXT,
ADD COLUMN     "confirmedTemplate" TEXT,
ADD COLUMN     "deadlineNoticeTemplate" TEXT,
ADD COLUMN     "movedTemplate" TEXT;
