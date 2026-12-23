// src/lib/calendar-repaint-sync.ts
// The real calls behind calendar-repaint-core.ts: this business's upcoming visits (never another's, never a deleted
// one), its color settings, its Google key and Google itself. Every query is limited by the tenant of the session.
import { prisma } from "@/lib/db";
import { getAppToken } from "@/lib/connected-apps";
import { getCalendarEvent, setCalendarEventColor } from "@/lib/google-calendar";
import { calendarColorSettingsFor } from "@/lib/calendar-cancel-data";
import { countRepaintCore, runRepaintCore, type RepaintCount, type RepaintDeps, type RepaintResult } from "@/lib/calendar-repaint-core";

/**
 * The most upcoming visits one request looks at (soonest first): each one costs a read of its event, one by one, so the
 * cap keeps a request inside the function's time. A press paints what it looks at; the next press goes on.
 */
const VISITS_READ_LIMIT = 300;

const realDeps: RepaintDeps = {
  visits: (tenantId, now) =>
    prisma.appointment.findMany({
      where: {
        tenantId,
        deletedAt: null,
        status: { in: ["PENDING", "CONFIRMED"] },
        appointmentDate: { gt: now },
        externalProvider: "GOOGLE",
        externalEventId: { not: null },
      },
      select: { id: true, status: true, appointmentDate: true, externalProvider: true, externalEventId: true, bookingChannel: true, customerConfirmedAt: true },
      orderBy: { appointmentDate: "asc" },
      take: VISITS_READ_LIMIT,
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
  pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log: (message) => console.error(message),
};

export function countRepaint(tenantId: string, now: Date): Promise<RepaintCount> {
  return countRepaintCore(realDeps, tenantId, now);
}

export function runRepaint(tenantId: string, now: Date): Promise<RepaintResult> {
  return runRepaintCore(realDeps, tenantId, now);
}
