// src/lib/calendar-native-recreate-sync.ts
// The real calls behind calendar-native-recreate.ts (#245, D6): the visit (by the session's tenant, never deleted),
// Google, and the one write that changes the link. The rule itself is tested with fakes.
import type { AppointmentStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { appointmentInclude, syncVisitColor } from "@/lib/appointments-service";
import { getAppToken, getConnectedProvider } from "@/lib/connected-apps";
import { getCalendarEvent } from "@/lib/google-calendar";
import { CALENDAR_PROVIDERS, createEventForImportedVisit, syncCalendarCreate, syncCalendarDelete } from "@/lib/calendar-sync";
import { isImported } from "@/lib/calendar-import-rule";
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
// The statuses a new link may be written on: the ones `isEditableStatus` accepts (a test keeps the two together).
const OPEN_STATUSES: AppointmentStatus[] = ["PENDING", "CONFIRMED"];

async function detailsOf(tenantId: string, visit: RecreateVisit) {
  const row = await prisma.appointment.findFirst({ where: { id: visit.id, tenantId, deletedAt: null }, include: appointmentInclude });
  if (!row) return null;
  const [product, tenant, pet] = await Promise.all([
    prisma.product.findFirst({ where: { id: row.productId, tenantId }, select: { name: true } }),
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { hasPhysicalLocation: true, address: true } }),
    row.petId ? prisma.pet.findFirst({ where: { id: row.petId, tenantId }, select: { name: true } }) : Promise.resolve(null),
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
        meetShortCode: true,
      },
    }),
  connectedProvider: (tenantId) => getConnectedProvider(tenantId, CALENDAR_PROVIDERS),
  detailsOf,
  readEvent: async (tenantId, eventId) => {
    const token = await getAppToken(tenantId, "GOOGLE");
    if (!token) throw new Error("no token");
    return getCalendarEvent(token, eventId);
  },
  createEvent: async (tenantId, visit, details) => {
    // D8: an imported visit has its own path (no guest, no video); `syncCalendarCreate` refuses it on every other path.
    if (isImported(visit)) {
      const made = await createEventForImportedVisit(tenantId, details);
      return made ? { ...made, meetLink: null } : null;
    }
    const synced = await syncCalendarCreate(tenantId, { ...details, bookingChannel: visit.bookingChannel });
    return synced ? { externalProvider: synced.externalProvider as string, externalEventId: synced.externalEventId as string, meetLink: synced.meetLink } : null;
  },
  relink: async (tenantId, visit, link, details) => {
    // Only an online visit keeps a video link; the old one died with the old event. The short link the patient already
    // has (/online/<code>) keeps working: it redirects to the stored meetUrl, so only the meetUrl changes. A new code
    // is drawn only when the visit had none.
    // An imported visit never gets a video call or a short code (D8): the event is the business's.
    const meetUrl = isImported(visit) || details.modality === "IN_PERSON" ? null : link.meetLink;
    let code = meetUrl ? visit.meetShortCode ?? newMeetShortCode() : null;
    for (let attempt = 0; ; attempt++) {
      try {
        const written = await prisma.appointment.updateMany({
          // The whole condition: another press, a delete, a restore or a cancel in between leaves this write at zero
          // rows (a cancelled visit must not get a live event: it would hold the hour).
          where: { id: visit.id, tenantId, deletedAt: null, status: { in: OPEN_STATUSES }, externalEventId: visit.externalEventId },
          data: {
            externalProvider: link.externalProvider as "GOOGLE",
            externalEventId: link.externalEventId,
            meetUrl,
            ...(code ? { meetShortCode: code } : {}),
          },
        });
        if (written.count === 1) await syncVisitColor(tenantId, visit.id);
        return written.count === 1;
      } catch (error) {
        const taken = (error as { code?: string })?.code === "P2002";
        if (!code || visit.meetShortCode || !taken || attempt >= SHORT_CODE_ATTEMPTS - 1) throw error;
        code = newMeetShortCode();
      }
    }
  },
  removeCreated: async (tenantId, link: CreatedEventLink) => {
    // The channel is null on purpose: this removes the event THIS press just made, which the imported-visit guard of
    // `syncCalendarDelete` (it protects the business's own events) must not block (D8).
    return syncCalendarDelete(tenantId, {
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
