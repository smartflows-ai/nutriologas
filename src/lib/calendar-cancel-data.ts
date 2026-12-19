// src/lib/calendar-cancel-data.ts
// Reads for the cancel setting (plan importadas-mover-google, P12): the business's choice, stored in its Google
// connection, and the visits linked to some events. Every query is limited by tenantId. Rules: calendar-cancel-mode.ts
// and calendar-cancel-rule.ts.
import type { AppProvider } from "@prisma/client";
import { prisma } from "@/lib/db";
import { cancelSettingOf, DELETE_SETTING, type CancelSetting } from "@/lib/calendar-cancel-mode";
import type { EventLinkState } from "@/lib/calendar-cancel-rule";

/** The business's choice. No Google connection, or it cannot be read: delete, as today. */
export async function cancelSettingFor(tenantId: string): Promise<CancelSetting> {
  try {
    const row = await prisma.connectedApp.findUnique({
      where: { tenantId_provider: { tenantId, provider: "GOOGLE" } },
      select: { metadata: true },
    });
    return cancelSettingOf(row?.metadata ?? null);
  } catch (err) {
    console.error("[calendar-cancel] Could not read the cancel setting; using delete:", err instanceof Error ? err.message : "error");
    return DELETE_SETTING;
  }
}

/** The visits (not deleted, any channel) linked to these events, with their status. */
export async function eventLinkStatesFor(
  tenantId: string,
  provider: AppProvider,
  eventIds: readonly string[],
): Promise<EventLinkState[]> {
  const ids = Array.from(new Set(eventIds.filter((id) => typeof id === "string" && id)));
  if (ids.length === 0) return [];
  return prisma.appointment.findMany({
    where: { tenantId, externalProvider: provider, externalEventId: { in: ids }, deletedAt: null },
    select: { externalEventId: true, status: true },
  });
}
