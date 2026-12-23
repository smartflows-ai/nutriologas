// src/lib/calendar-cancel-sync.ts
// The real calls behind calendar-cancel-sync-core.ts: the business's setting, its Google key, Google itself and the
// visit's link. Every database write is limited by tenantId.
import { prisma } from "@/lib/db";
import { getAppToken } from "@/lib/connected-apps";
import { deleteCalendarEvent, getCalendarEvent, patchCalendarEvent } from "@/lib/google-calendar";
import { syncCalendarDelete } from "@/lib/calendar-sync";
import { calendarColorSettingsFor, calendarColorsFor, cancelSettingFor } from "@/lib/calendar-cancel-data";
import { isSyntheticEmail } from "@/lib/patient-intake";
import {
  cancelCalendarEventCore,
  reopenCalendarEventCore,
  type CancelSyncDeps,
  type CancelVisit,
  type ReopenEventOutcome,
} from "@/lib/calendar-cancel-sync-core";

const realDeps: CancelSyncDeps = {
  setting: cancelSettingFor,
  eventColor: async (tenantId) => (await calendarColorsFor(tenantId)).eventColorId,
  handColors: async (tenantId) => (await calendarColorSettingsFor(tenantId)).handColors,
  paintImported: async (tenantId) => (await calendarColorSettingsFor(tenantId)).paintImported,
  googleToken: (tenantId) => getAppToken(tenantId, "GOOGLE"),
  readEvent: getCalendarEvent,
  patchEvent: (token, eventId, patch, sendUpdates) => patchCalendarEvent(token, eventId, patch, sendUpdates),
  deleteGoogleEvent: deleteCalendarEvent,
  deleteNativeEvent: (tenantId, visit) =>
    syncCalendarDelete(tenantId, {
      externalProvider: visit.externalProvider as "GOOGLE" | "MICROSOFT" | null,
      externalEventId: visit.externalEventId,
      bookingChannel: visit.bookingChannel,
    }),
  clearLink: async (tenantId, visitId) => {
    // soft-delete: includes deleted (the event is gone either way; the link must not point at it)
    await prisma.appointment.updateMany({
      where: { id: visitId, tenantId },
      data: { externalProvider: null, externalEventId: null },
    });
  },
  patientEmail: async (tenantId, visitId) => {
    // soft-delete: includes deleted (only the email is read, for the guest list of an event that still exists)
    const row = await prisma.appointment.findFirst({ where: { id: visitId, tenantId }, select: { customerEmail: true } });
    const email = row?.customerEmail ?? null;
    return email && !isSyntheticEmail(email) ? email : null;
  },
  log: (message) => console.error(message),
};

/** Cancel or "No vino" from any path (panel, bot, automatic release): the event follows the business's setting. */
export function cancelCalendarEvent(tenantId: string, visit: CancelVisit, status: "CANCELLED" | "NO_SHOW"): Promise<void> {
  return cancelCalendarEventCore(realDeps, tenantId, visit, status);
}

/** Reopen: undoes our paint (and invites the patient of a native visit again). */
export function reopenCalendarEvent(tenantId: string, visit: CancelVisit): Promise<ReopenEventOutcome> {
  return reopenCalendarEventCore(realDeps, tenantId, visit);
}
