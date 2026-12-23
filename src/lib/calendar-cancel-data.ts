// src/lib/calendar-cancel-data.ts
// Reads for the cancel setting (plan importadas-mover-google, P12): the business's choice, stored in its Google
// connection, and the visits linked to some events. Every query is limited by tenantId. Rules: calendar-cancel-mode.ts
// and calendar-cancel-rule.ts.
import type { AppProvider } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { CancelSetting } from "@/lib/calendar-cancel-mode";
import { calendarColorsOf, handColorsOf, NO_COLORS, paintImportedOf, type CalendarColors } from "@/lib/calendar-event-color";
import type { EventLinkState } from "@/lib/calendar-cancel-rule";

/**
 * The business's calendar colors: the cancel setting and the visits' color (plan §C). No Google connection, or it
 * cannot be read: delete and no color, as today; a confirm or a create is never blocked by it.
 */
export async function calendarColorsFor(tenantId: string): Promise<CalendarColors> {
  try {
    const row = await prisma.connectedApp.findUnique({
      where: { tenantId_provider: { tenantId, provider: "GOOGLE" } },
      select: { metadata: true },
    });
    return calendarColorsOf(row?.metadata ?? null);
  } catch (err) {
    console.error("[calendar-cancel] Could not read the calendar colors; using none:", err instanceof Error ? err.message : "error");
    return NO_COLORS;
  }
}

/** The business's choice. No Google connection, or it cannot be read: delete, as today. */
export async function cancelSettingFor(tenantId: string): Promise<CancelSetting> {
  return (await calendarColorsFor(tenantId)).cancel;
}

/**
 * The colors, the hand-colors switch (plan color-de-cita) and the imported-visits switch (plan colores-cita-espejo), in
 * one read. Unreadable: no colors, both switches off.
 */
export async function calendarColorSettingsFor(
  tenantId: string,
): Promise<{ colors: CalendarColors; handColors: boolean; paintImported: boolean }> {
  try {
    const row = await prisma.connectedApp.findUnique({
      where: { tenantId_provider: { tenantId, provider: "GOOGLE" } },
      select: { metadata: true },
    });
    const metadata = row?.metadata ?? null;
    return { colors: calendarColorsOf(metadata), handColors: handColorsOf(metadata), paintImported: paintImportedOf(metadata) };
  } catch (err) {
    console.error("[calendar-color] Could not read the calendar colors; using none:", err instanceof Error ? err.message : "error");
    return { colors: NO_COLORS, handColors: false, paintImported: false };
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
