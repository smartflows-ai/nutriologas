// src/lib/assistant/today-data.ts
// The counts behind the rows of today. Every query is filtered by the business of the session.
import { prisma } from "@/lib/db";
import { confirmationState } from "@/lib/confirmation-state";
import { addClinicDays, clinicDateKeyOf, clinicDateTime } from "@/lib/clinic-time";
import type { DashboardBlocks } from "@/lib/dashboard/layout";
import { LOW_STOCK_THRESHOLD, type TodayCounts } from "@/lib/assistant/today";

/** Null when a count fails: the screen then hides the panel instead of saying everything is up to date. */
export async function loadTodayCounts(tenantId: string, blocks: DashboardBlocks, zone: string, now: Date): Promise<TodayCounts | null> {
  const todayKey = clinicDateKeyOf(now, zone);
  const startOf = (dateKey: string) => new Date(clinicDateTime(dateKey, "00:00", zone));
  const today = startOf(todayKey);
  const tomorrow = startOf(addClinicDays(todayKey, 1));
  const dayAfter = startOf(addClinicDays(todayKey, 2));

  try {
    const [visitsToday, tomorrowVisits, helpChats, pendingOrders, lowStock] = await Promise.all([
      blocks.booking
        ? prisma.appointment.count({
            where: { tenantId, deletedAt: null, status: { notIn: ["CANCELLED"] }, appointmentDate: { gte: today, lt: tomorrow } },
          })
        : 0,
      blocks.booking
        ? prisma.appointment.findMany({
            where: { tenantId, deletedAt: null, status: { in: ["PENDING", "CONFIRMED"] }, appointmentDate: { gte: tomorrow, lt: dayAfter } },
            select: { status: true, appointmentDate: true, confirmationRequestedAt: true, customerConfirmedAt: true, autoReleasedAt: true },
          })
        : [],
      blocks.whatsapp ? prisma.whatsAppChat.count({ where: { tenantId, helpPriority: { gt: 0 }, helpTakenAt: null } }) : 0,
      blocks.store ? prisma.order.count({ where: { tenantId, status: "PENDING" } }) : 0,
      blocks.store
        ? prisma.product.count({
            where: { tenantId, deletedAt: null, isActive: true, itemType: "PHYSICAL", stock: { lte: LOW_STOCK_THRESHOLD } },
          })
        : 0,
    ]);
    const unconfirmedTomorrow = tomorrowVisits.filter((visit) => confirmationState(visit) === "waiting").length;
    return { visitsToday, unconfirmedTomorrow, helpChats, pendingOrders, lowStock };
  } catch (error) {
    console.error("[assistant] Failed to load today's counts:", error);
    return null;
  }
}
