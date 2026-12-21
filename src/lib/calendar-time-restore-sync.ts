// src/lib/calendar-time-restore-sync.ts
// The real calls behind calendar-time-restore.ts: the visit (by the session's tenant, never deleted) and Google.
import { prisma } from "@/lib/db";
import { restoreImportedEvent, restoreNativeEvent } from "@/lib/calendar-import-move-sync";
import { calendarTimeCore, type CalendarTimeDeps, type CalendarTimeOutcome } from "@/lib/calendar-time-restore";

const DEPS: CalendarTimeDeps = {
  findVisit: (tenantId, id) =>
    prisma.appointment.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: {
        id: true,
        status: true,
        appointmentDate: true,
        durationMinutes: true,
        externalProvider: true,
        externalEventId: true,
        bookingChannel: true,
        createdAt: true,
      },
    }),
  restore: restoreImportedEvent,
  restoreNative: restoreNativeEvent,
};

/** Puts the visit's Google event back at the visit's stored time. */
export function restoreCalendarTime(tenantId: string, id: string, now: Date): Promise<CalendarTimeOutcome> {
  return calendarTimeCore(DEPS, tenantId, id, now);
}
