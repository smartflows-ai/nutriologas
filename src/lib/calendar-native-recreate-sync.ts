// src/lib/calendar-native-recreate-sync.ts
// The real calls behind calendar-native-recreate.ts (#245, D6): the visit (by the session's tenant, never deleted),
// Google, and the one write that changes the link. The rule itself is tested with fakes.
import { prisma } from "@/lib/db";
import { appointmentInclude, syncVisitColor } from "@/lib/appointments-service";
import { getAppToken } from "@/lib/connected-apps";
import { getCalendarEvent } from "@/lib/google-calendar";
import { syncCalendarCreate, syncCalendarDelete } from "@/lib/calendar-sync";
import { newMeetShortCode } from "@/lib/short-links";
import { eventDetailsOf, type VisitRow } from "@/lib/panel-appointments-core";
import {
  recreateNativeEventCore,
  type CreatedEventLink,
  type RecreateDeps,
  type RecreateOutcome,
  type RecreateVisit,
} from "@/lib/calendar-native-recreate";

const SHORT_CODE_ATTEMPTS = 3;

async function detailsOf(tenantId: string, visit: RecreateVisit) {
  const row = await prisma.appointment.findFirst({ where: { id: visit.id, tenantId, deletedAt: null }, include: appointmentInclude });
  if (!row) return null;
  const [product, tenant, pet] = await Promise.all([
    prisma.product.findFirst({ where: { id: row.productId, tenantId }, select: { name: true } }),
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { hasPhysicalLocation: true, address: true } }),
    row.petId ? prisma.pet.findUnique({ where: { id: row.petId }, select: { name: true } }) : Promise.resolve(null),
  ]);
  if (!product || !tenant) return null;
  return eventDetailsOf(row as unknown as VisitRow, product.name, pet?.name ?? null, tenant);
}

const DEPS: RecreateDeps = {
  findVisit: (tenantId, id) =>
    prisma.appointment.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: {
        id: true,
        status: true,
        appointmentDate: true,
        durationMinutes: true,
        bookingChannel: true,
        externalProvider: true,
        externalEventId: true,
      },
    }),
  detailsOf,
  readEvent: async (tenantId, eventId) => {
    const token = await getAppToken(tenantId, "GOOGLE");
    if (!token) throw new Error("no token");
    return getCalendarEvent(token, eventId);
  },
  createEvent: async (tenantId, visit, details) => {
    const synced = await syncCalendarCreate(tenantId, { ...details, bookingChannel: visit.bookingChannel });
    return synced ? { externalProvider: synced.externalProvider as string, externalEventId: synced.externalEventId as string, meetLink: synced.meetLink } : null;
  },
  relink: async (tenantId, visit, link, details) => {
    // Only an online visit keeps a video link; the old one died with the old event.
    const meetUrl = details.modality === "IN_PERSON" ? null : link.meetLink;
    for (let attempt = 0; ; attempt++) {
      try {
        const written = await prisma.appointment.updateMany({
          // The whole condition: another press, a delete or a restore in between leaves this write at zero rows.
          where: { id: visit.id, tenantId, deletedAt: null, externalEventId: visit.externalEventId },
          data: {
            externalProvider: link.externalProvider as "GOOGLE",
            externalEventId: link.externalEventId,
            meetUrl,
            meetShortCode: meetUrl ? newMeetShortCode() : null,
          },
        });
        if (written.count === 1) await syncVisitColor(tenantId, visit.id);
        return written.count === 1;
      } catch (error) {
        const taken = (error as { code?: string })?.code === "P2002";
        if (!meetUrl || !taken || attempt >= SHORT_CODE_ATTEMPTS - 1) throw error;
      }
    }
  },
  removeCreated: async (tenantId, link: CreatedEventLink) => {
    await syncCalendarDelete(tenantId, {
      externalProvider: link.externalProvider as "GOOGLE",
      externalEventId: link.externalEventId,
      bookingChannel: null,
    });
  },
  log: (message) => console.error(message),
};

/** Makes the visit's Google event again, only on a person's request. */
export function recreateNativeEvent(tenantId: string, id: string, now: Date): Promise<RecreateOutcome> {
  return recreateNativeEventCore(DEPS, tenantId, id, now);
}
