// src/lib/calendar-import-move-sync.ts
// The real calls behind calendar-import-move.ts: the business's Google key, Google itself and the visit's link.
// Every database write is limited by tenantId.
import { prisma } from "@/lib/db";
import { getAppToken } from "@/lib/connected-apps";
import { getCalendarEvent, patchCalendarEvent } from "@/lib/google-calendar";
import { getTenantTimeZone } from "@/lib/tenant-time-zone";
import { restoreNativeEventCore, type NativeRestoreResult } from "@/lib/calendar-native-restore";
import {
  moveImportedEventCore,
  restoreImportedEventCore,
  type ImportMoveDeps,
  type ImportMoveResult,
  type ImportMoveVisit,
  type RestoreResult,
  type VisitTimes,
} from "@/lib/calendar-import-move";

function depsFor(tenantId: string): ImportMoveDeps {
  return {
    googleToken: (id) => getAppToken(id, "GOOGLE"),
    readEvent: getCalendarEvent,
    patchTimes: async (token, eventId, range, sendUpdates = "none") => {
      const timeZone = await getTenantTimeZone(tenantId);
      // Only the time: color, marks, title, description and guests stay. An imported event's guests are the business's:
      // no email. A visit made in the app tells its guests (#245, D5).
      await patchCalendarEvent(
        token,
        eventId,
        {
          start: { dateTime: range.start.toISOString(), timeZone },
          end: { dateTime: range.end.toISOString(), timeZone },
        },
        sendUpdates,
      );
    },
    clearLink: async (id, visitId) => {
      await prisma.appointment.updateMany({
        where: { id: visitId, tenantId: id, deletedAt: null },
        data: { externalProvider: null, externalEventId: null },
      });
    },
    log: (message) => console.error(message),
  };
}

/** Moving an imported visit from the panel or the bot: its event follows (plan importadas-mover-google, part 1 v14). */
export function moveImportedEvent(tenantId: string, before: ImportMoveVisit, after: VisitTimes): Promise<ImportMoveResult> {
  return moveImportedEventCore(depsFor(tenantId), tenantId, before, after);
}

/** "Regresar tu calendario a la hora de la cita" (#225): the event goes back to the visit's stored time. */
export function restoreImportedEvent(tenantId: string, visit: ImportMoveVisit): Promise<RestoreResult> {
  return restoreImportedEventCore(depsFor(tenantId), tenantId, visit);
}

/** "Regresar tu calendario a la hora de la cita" on a visit made in the app (#245): guests are told, the link stays. */
export function restoreNativeEvent(tenantId: string, visit: ImportMoveVisit): Promise<NativeRestoreResult> {
  return restoreNativeEventCore(depsFor(tenantId), tenantId, visit);
}
