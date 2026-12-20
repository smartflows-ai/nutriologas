// src/lib/calendar-import-data.ts
// Ticket #189 part 1: the stored imported visits that copy some calendar events, read so the agenda and the busy
// times can hide those events (rules in calendar-import-rule.ts). Every query is limited by tenantId.
import type { AppProvider } from "@prisma/client";
import { prisma } from "@/lib/db";
import { IMPORT_CHANNEL, type ImportLink } from "@/lib/calendar-import-rule";

/** Imported visits linked to these events, in every status and also the deleted ones (the rule reads both). */
export async function importLinksFor(tenantId: string, provider: AppProvider, eventIds: readonly string[]): Promise<ImportLink[]> {
  const ids = Array.from(new Set(eventIds.filter((id) => typeof id === "string" && id)));
  if (ids.length === 0) return [];
  // soft-delete: includes deleted (a deleted imported visit keeps its link; its event then holds the hour again)
  return prisma.appointment.findMany({
    where: { tenantId, bookingChannel: IMPORT_CHANNEL, externalProvider: provider, externalEventId: { in: ids } },
    select: {
      id: true,
      externalProvider: true,
      externalEventId: true,
      createdAt: true,
      appointmentDate: true,
      durationMinutes: true,
      status: true,
      deletedAt: true,
    },
  });
}
