// src/lib/visit-own-color-sync.ts
// The real calls behind visit-own-color-core.ts: the visit (this business, not deleted), the color settings, the
// business's Google key and Google itself. Every query is limited by tenantId.
import { prisma } from "@/lib/db";
import { getAppToken } from "@/lib/connected-apps";
import { getCalendarEvent, setCalendarEventColor } from "@/lib/google-calendar";
import { calendarColorSettingsFor } from "@/lib/calendar-cancel-data";
import { setOwnColorCore, type OwnColorDeps, type SetOwnColorOutcome } from "@/lib/visit-own-color-core";

const realDeps: OwnColorDeps = {
  visit: (tenantId, visitId) =>
    prisma.appointment.findFirst({
      where: { id: visitId, tenantId, deletedAt: null },
      select: { id: true, status: true, appointmentDate: true, externalProvider: true, externalEventId: true, bookingChannel: true, customerConfirmedAt: true },
    }),
  settings: async (tenantId) => {
    const [{ colors, handColors, paintImported }, tenant] = await Promise.all([
      calendarColorSettingsFor(tenantId),
      prisma.tenant.findUnique({ where: { id: tenantId }, select: { theme: { select: { primaryColor: true } } } }),
    ]);
    return { colors, handColors, paintImported, brandHex: tenant?.theme?.primaryColor ?? null };
  },
  googleToken: (tenantId) => getAppToken(tenantId, "GOOGLE"),
  readEvent: getCalendarEvent,
  writeColor: setCalendarEventColor,
  log: (message) => console.error(message),
};

export function setOwnColor(tenantId: string, visitId: string, colorId: string | null, now: Date): Promise<SetOwnColorOutcome> {
  return setOwnColorCore(realDeps, tenantId, visitId, colorId, now);
}
