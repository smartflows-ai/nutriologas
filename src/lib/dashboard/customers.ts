// src/lib/dashboard/customers.ts
// Which visits and customers the dashboard counts. An imported visit nobody has confirmed yet is left out until it is:
// the business copied it from its calendar, the patient has not answered. Pure filters for Prisma (no database here).
import type { Prisma } from "@prisma/client";
import { IMPORT_CHANNEL } from "@/lib/calendar-import-rule";
import { clinicDateKeyOf, clinicDateTime } from "@/lib/clinic-time";

/** A visit the dashboard counts. Null-safe: a NULL channel is a native visit (the same care as NOT_IMPORTED). */
export const COUNTED_VISIT = {
  OR: [
    { bookingChannel: null },
    { bookingChannel: { not: IMPORT_CHANNEL } },
    { customerConfirmedAt: { not: null } },
    { status: { not: "PENDING" } },
  ],
} satisfies Prisma.AppointmentWhereInput;

/**
 * The visits the dashboard counts at `now`: COUNTED_VISIT, and a visit still pending or confirmed on a day already gone
 * is left out too, imported or not, until someone closes it (completed, no-show or cancelled). The same rule for both
 * kinds, so an old open native visit and an old open imported one are treated alike.
 */
export function countedVisits(now: Date, zone: string): Prisma.AppointmentWhereInput {
  const startOfToday = new Date(clinicDateTime(clinicDateKeyOf(now, zone), "00:00", zone));
  return {
    AND: [COUNTED_VISIT, { NOT: { status: { in: ["PENDING", "CONFIRMED"] }, appointmentDate: { lt: startOfToday } } }],
  };
}

/** A customer the dashboard counts: not one whose every live visit is an imported visit nobody has confirmed. */
export function countedCustomer(tenantId: string): Prisma.UserWhereInput {
  return {
    tenantId,
    role: "CUSTOMER",
    NOT: {
      appointments: {
        some: { deletedAt: null },
        every: { OR: [{ deletedAt: { not: null } }, { NOT: COUNTED_VISIT }] },
      },
    },
  };
}

/**
 * A new customer in the period: the account was made in the period and no counted visit came before it. So an old
 * history imported today does not make its people new today; a first visit imported this week does.
 */
export function newCustomerWhere(tenantId: string, period: { start: Date; end: Date }): Prisma.UserWhereInput {
  return {
    AND: [
      countedCustomer(tenantId),
      {
        createdAt: { gte: period.start, lt: period.end },
        NOT: { appointments: { some: { deletedAt: null, ...COUNTED_VISIT, appointmentDate: { lt: period.start } } } },
      },
    ],
  };
}
