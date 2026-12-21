// src/lib/calendar-sync.ts
// Keeps the tenant's connected calendar (Google or Outlook) in step with native appointments.
// The DB row is the source of truth. The sync helpers are best-effort: a calendar failure is
// logged and never fails a booking.
import { AppProvider, Prisma } from "@prisma/client";
import { categoriesChange } from "@/lib/calendar-color";
import { colorContextOf, colorMarksOf, confirmColorPatch, createColorOf, respectedOwnColor } from "@/lib/visit-own-color";
import { prisma } from "@/lib/db";
import { getAppToken, getConnectedProvider } from "@/lib/connected-apps";
import { createCalendarEvent, getCalendarEvent, setCalendarEventColor, deleteCalendarEvent, fetchCalendarEvents, updateCalendarEvent } from "@/lib/google-calendar";
import {
  createMicrosoftEvent, getMicrosoftEventCategories, setMicrosoftEventCategories,
  deleteMicrosoftEvent,
  fetchMicrosoftEvents,
  parseGraphDateTime,
  updateMicrosoftEvent,
} from "@/lib/microsoft-calendar";
import { ACTIVE_APPOINTMENT_STATUSES } from "@/lib/bot";
import { clinicDateKeyOf, clinicDateTime } from "@/lib/clinic-time";
import { getTenantTimeZone } from "@/lib/tenant-time-zone";
import { hiddenImportEvents, isImported } from "@/lib/calendar-import-rule";
import { exactMirroredEventIds, mirroredEventIds, withoutMirroredEvents } from "@/lib/calendar-mirror-rule";
import { importLinksFor } from "@/lib/calendar-import-data";
import { calendarColorSettingsFor, calendarColorsFor, cancelSettingFor, eventLinkStatesFor } from "@/lib/calendar-cancel-data";
import { confirmedColorFor } from "@/lib/calendar-event-color";
import { freedEventIds } from "@/lib/calendar-cancel-rule";
import type { BusySpan } from "@/lib/slot-capacity";

export const CALENDAR_PROVIDERS: AppProvider[] = ["GOOGLE", "MICROSOFT"];

export interface CalendarLink {
  externalProvider: AppProvider | null;
  externalEventId: string | null;
}

/**
 * A visit whose event may be written. The channel is required so every caller says where the visit came from:
 * an imported visit (ticket #189) is never written to the calendar, whatever path asks.
 */
export interface SyncTarget extends CalendarLink {
  readonly bookingChannel: string | null;
}

export interface CalendarEventInput {
  summary: string;
  description: string;
  start: Date;
  end: Date;
  attendeeEmail?: string;
  /** In person events get no video link; null (older callers) keeps the previous behavior. */
  modality?: "IN_PERSON" | "ONLINE" | null;
  /** Where an in person visit happens (the business address). */
  location?: string | null;
  /** Channel of the visit the event is for: an imported visit never gets a new event. */
  bookingChannel: string | null;
  /** An own color carried from the event this one replaces (plan color-de-cita, arch 3). */
  ownColorId?: string | null;
}

/** A busy stretch: a booked visit (with its patient and the spaces it uses) or an event of the connected calendar. */
export type BusyPeriod = BusySpan;

/** Key that identifies one calendar event across providers. */
export function linkKey(provider: AppProvider, eventId: string): string {
  return `${provider}:${eventId}`;
}

/** Keys of every external event that a native appointment already mirrors. */
export function linkedEventKeys(rows: CalendarLink[]): Set<string> {
  return new Set(
    rows.flatMap((r) =>
      r.externalProvider && r.externalEventId ? [linkKey(r.externalProvider, r.externalEventId)] : []
    )
  );
}

/** Calendar date (YYYY-MM-DD) of an instant in the business's time zone. */
export function dateKeyInClinicZone(date: Date, zone: string): string {
  return clinicDateKeyOf(date, zone);
}

/** First and last instant of a business day, in its own zone. */
function dayRange(date: string, zone: string): { dayStart: Date; dayEnd: Date } {
  return {
    dayStart: new Date(clinicDateTime(date, "00:00", zone)),
    dayEnd: new Date(new Date(clinicDateTime(addOneDay(date), "00:00", zone)).getTime() - 1000),
  };
}

function addOneDay(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

/** Active native appointments for one clinic day. Pass a transaction client to read under a lock. */
export async function getNativeBusyPeriods(
  db: Pick<Prisma.TransactionClient, "appointment">,
  tenantId: string,
  date: string,
  zone: string
): Promise<BusyPeriod[]> {
  const { dayStart, dayEnd } = dayRange(date, zone);

  const appointments = await db.appointment.findMany({
    where: {
      tenantId,
      // A deleted visit frees its slot (ticket #103).
      deletedAt: null,
      status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
      appointmentDate: { gte: dayStart, lte: dayEnd },
    },
    select: {
      id: true,
      externalEventId: true,
      appointmentDate: true,
      durationMinutes: true,
      patientKey: true,
      product: { select: { resources: { select: { resourceId: true, units: true } } } },
    },
  });

  return appointments.map((a) => {
    const start = a.appointmentDate.getTime();
    return {
      start,
      end: start + a.durationMinutes * 60000,
      appointmentId: a.id,
      externalEventId: a.externalEventId ?? undefined,
      patientKey: a.patientKey,
      pools: a.product.resources,
    };
  });
}

/** Events on the tenant's connected calendar for one clinic day. Failures return no events. */
export async function getExternalBusyPeriods(tenantId: string, date: string, zone: string): Promise<BusyPeriod[]> {
  const { dayStart, dayEnd } = dayRange(date, zone);
  return fetchExternalBusy(tenantId, dayStart, dayEnd, zone);
}

/**
 * Busy periods for one day: active native appointments plus events on the tenant's connected
 * calendar. Calendar failures fall back to the DB only.
 */
export async function getBusyPeriods(tenantId: string, date: string, zone: string): Promise<BusyPeriod[]> {
  const [native, external] = await Promise.all([
    getNativeBusyPeriods(prisma, tenantId, date, zone),
    getExternalBusyPeriods(tenantId, date, zone),
  ]);
  return [...native, ...external];
}

/**
 * Events of this provider that a live visit made in the app already mirrors (imported visits excluded: their own rule
 * decides). A Google event is a mirror only while it keeps its visit's exact hour: a moved one holds its new hour
 * (ticket #245). Outlook still drops by id. If the lookup fails, no event is dropped: the safe side, the same as an
 * unreadable import link.
 */
async function mirrorsOrNone(tenantId: string, provider: AppProvider, events: any[]): Promise<ReadonlySet<string>> {
  const ids = events.map((e) => e?.id).filter((id): id is string => typeof id === "string" && id.length > 0);
  if (ids.length === 0) return new Set();
  try {
    const rows = await prisma.appointment.findMany({
      where: {
        tenantId,
        externalProvider: provider,
        externalEventId: { in: ids },
        deletedAt: null,
        status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
      },
      select: { externalEventId: true, bookingChannel: true, appointmentDate: true, durationMinutes: true },
    });
    return provider === "GOOGLE" ? exactMirroredEventIds(rows, events) : mirroredEventIds(rows);
  } catch (err) {
    console.error("[calendar-sync] Could not read the app's visits for the events; counting every event:", err);
    return new Set();
  }
}

/** Imported links of these Google events. If they cannot be read, every event stays busy (the safe side). */
async function importLinksOrNone(tenantId: string, events: any[]) {
  try {
    return await importLinksFor(tenantId, "GOOGLE", events.map((e) => e?.id));
  } catch (err) {
    console.error("[calendar-sync] Could not read imported links; counting every event as busy:", err);
    return [];
  }
}

/**
 * Events that do not hold their hour (P12): linked to a cancelled visit, or in the business's cancel color with no
 * active visit. If the visits cannot be read, none is freed: the safe side.
 */
async function freedOrNone(tenantId: string, events: any[]): Promise<ReadonlySet<string>> {
  try {
    const ids = events.map((e) => e?.id).filter((id): id is string => typeof id === "string" && id.length > 0);
    const [setting, links] = await Promise.all([cancelSettingFor(tenantId), eventLinkStatesFor(tenantId, "GOOGLE", ids)]);
    return freedEventIds(setting, events.filter((e) => typeof e?.id === "string"), links);
  } catch (err) {
    console.error("[calendar-sync] Could not read the cancelled links; counting every event as busy:", err);
    return new Set();
  }
}

async function fetchExternalBusy(tenantId: string, dayStart: Date, dayEnd: Date, zone: string): Promise<BusyPeriod[]> {
  try {
    const provider = await getConnectedProvider(tenantId, CALENDAR_PROVIDERS);
    if (!provider) return [];
    const token = await getAppToken(tenantId, provider);
    if (!token) return [];

    if (provider === "GOOGLE") {
      const fetched = await fetchCalendarEvents(token, dayStart.toISOString(), dayEnd.toISOString());
      // A visit made in the app already holds its hour as a native row: its own event is not counted twice (2026-12-10).
      const events = withoutMirroredEvents(fetched, await mirrorsOrNone(tenantId, "GOOGLE", fetched));
      // An imported visit already holds its hour as a native row: its own event is not counted twice (#189).
      const hidden = hiddenImportEvents("GOOGLE", events, await importLinksOrNone(tenantId, events));
      // A cancelled visit's event, or one in the business's cancel color, leaves its hour free (P12).
      const freed = await freedOrNone(tenantId, events);
      return events.flatMap((e: any): BusyPeriod[] => {
        if (!e.start || e.transparency === "transparent" || e.status === "cancelled") return [];
        if (hidden.has(linkKey("GOOGLE", e.id)) || freed.has(e.id)) return [];
        const start = e.start.dateTime
          ? new Date(e.start.dateTime).getTime()
          : new Date(clinicDateTime(e.start.date, "00:00", zone)).getTime();
        const end = e.end?.dateTime
          ? new Date(e.end.dateTime).getTime()
          : new Date(clinicDateTime(e.end?.date ?? e.start.date, "00:00", zone)).getTime();
        return [{ start, end, externalEventId: e.id }];
      });
    }

    const fetchedMicrosoft = await fetchMicrosoftEvents(token, dayStart.toISOString(), dayEnd.toISOString());
    const events = withoutMirroredEvents(fetchedMicrosoft, await mirrorsOrNone(tenantId, "MICROSOFT", fetchedMicrosoft));
    return events.flatMap((e: any): BusyPeriod[] => {
      if (!e.start?.dateTime || e.isCancelled || e.showAs === "free") return [];
      const start = parseGraphDateTime(e.start.dateTime).getTime();
      const end = e.end?.dateTime ? parseGraphDateTime(e.end.dateTime).getTime() : start;
      return [{ start, end, externalEventId: e.id }];
    });
  } catch (err) {
    console.error(`[calendar-sync] Busy lookup failed for ${dayStart.toISOString()}:`, err);
    return [];
  }
}

/**
 * True when [start, end) overlaps no busy period, ignoring the appointment being edited
 * (its own row and its own mirrored event).
 */

/** Whether the business has a calendar connected (Google or Outlook), to tell "no calendar" from a failed sync. */
export async function hasConnectedCalendar(tenantId: string): Promise<boolean> {
  return Boolean(await getConnectedProvider(tenantId, CALENDAR_PROVIDERS));
}

/**
 * Creates the mirror event on the connected calendar. Returns the link to store, or null when
 * no calendar is connected or the provider call failed.
 */
export async function syncCalendarCreate(
  tenantId: string,
  input: CalendarEventInput
): Promise<(CalendarLink & { meetLink: string | null }) | null> {
  // An imported visit copies an event the business owns: it never gets a new one (#189).
  if (isImported(input)) return null;
  try {
    const provider = await getConnectedProvider(tenantId, CALENDAR_PROVIDERS);
    if (!provider) return null;
    const token = await getAppToken(tenantId, provider);
    if (!token) return null;

    if (provider === "GOOGLE") {
      const timeZone = await getTenantTimeZone(tenantId);
      // The visits' color chosen by the admin (plan §C): new, restored and rebuilt events all pass here. A rebuilt event
      // keeps the visit's own color (plan color-de-cita). Each color carries its mark.
      const { eventColorId } = await calendarColorsFor(tenantId);
      const color = createColorOf(input.ownColorId ?? null, eventColorId);
      const event = await createCalendarEvent(token, {
        summary: input.summary,
        description: input.description,
        startDateTime: input.start.toISOString(),
        endDateTime: input.end.toISOString(),
        attendeeEmail: input.attendeeEmail ?? "",
        withMeet: input.modality !== "IN_PERSON",
        location: input.modality === "IN_PERSON" ? input.location ?? undefined : undefined,
        timeZone,
        colorId: color.colorId,
        privateMarks: color.private,
      });
      return { externalProvider: "GOOGLE", externalEventId: event.id, meetLink: event.hangoutLink ?? null };
    }

    const event = await createMicrosoftEvent(token, {
      subject: input.summary,
      body: input.description,
      start: input.start,
      end: input.end,
      attendeeEmail: input.attendeeEmail,
      location: input.modality === "IN_PERSON" ? input.location ?? undefined : undefined,
    });
    return { externalProvider: "MICROSOFT", externalEventId: event.id, meetLink: null };
  } catch (err) {
    console.error("[calendar-sync] Could not create calendar event:", err);
    return null;
  }
}

/**
 * D8 (#245, owner 2026-12-20): the event of an imported visit that is alive and has none. Its own path, used only by the
 * route behind the button "Crear el evento de nuevo" and only when a person presses it; `syncCalendarCreate` still
 * refuses an imported visit for every other path (import, recover, reopen). The business owns the calendar: the event
 * has no guest, so Google tells nobody, and no video call. It gets the visits' color like any event the app makes.
 * Google only; returns null when there is no key or Google refused.
 */
export async function createEventForImportedVisit(
  tenantId: string,
  input: { summary: string; description: string; start: Date; end: Date },
): Promise<{ externalProvider: "GOOGLE"; externalEventId: string } | null> {
  try {
    const token = await getAppToken(tenantId, "GOOGLE");
    if (!token) return null;
    const timeZone = await getTenantTimeZone(tenantId);
    const { eventColorId } = await calendarColorsFor(tenantId);
    const color = createColorOf(null, eventColorId);
    const event = await createCalendarEvent(token, {
      summary: input.summary,
      description: input.description,
      startDateTime: input.start.toISOString(),
      endDateTime: input.end.toISOString(),
      attendeeEmail: "",
      withMeet: false,
      timeZone,
      colorId: color.colorId,
      privateMarks: color.private,
    });
    return { externalProvider: "GOOGLE", externalEventId: event.id };
  } catch (err) {
    console.error("[calendar-sync] Could not create the event of an imported visit:", err instanceof Error ? err.message : "error");
    return null;
  }
}

/**
 * Moves the mirror event of a linked appointment. Uses the provider the row was linked with,
 * even if the tenant has since connected a different calendar.
 */
export async function syncCalendarUpdate(
  tenantId: string,
  link: SyncTarget,
  range: { start: Date; end: Date },
  /** New title and description after an edit from the panel (ticket #103); omitted, the event keeps its text. */
  text?: { summary: string; description: string }
): Promise<boolean> {
  // An imported visit is never written to the business's calendar: nothing to do, and that is not a failure (#189).
  if (isImported(link)) return true;
  // No mirror event: nothing to update. Returns false only when a connected calendar could not be updated.
  if (!link.externalProvider || !link.externalEventId) return true;
  try {
    const token = await getAppToken(tenantId, link.externalProvider);
    if (!token) return false;

    if (link.externalProvider === "GOOGLE") {
      await updateCalendarEvent(
        token,
        link.externalEventId,
        {
          startDateTime: range.start.toISOString(),
          endDateTime: range.end.toISOString(),
          timeZone: await getTenantTimeZone(tenantId),
        },
        text
      );
    } else {
      await updateMicrosoftEvent(token, link.externalEventId, range, text);
    }
    return true;
  } catch (err) {
    console.error("[calendar-sync] Could not update calendar event:", err);
    return false;
  }
}

/**
 * The own color to carry when the app rebuilds a Google event (plan color-de-cita, arch 3): a panel color, or a hand
 * color with the switch on. Null for any other event, or when Google cannot be read (the new event gets the visits'
 * color, as before).
 */
export async function ownColorToCarry(tenantId: string, link: SyncTarget): Promise<string | null> {
  if (link.externalProvider !== "GOOGLE" || !link.externalEventId) return null;
  try {
    const token = await getAppToken(tenantId, "GOOGLE");
    if (!token) return null;
    const event = await getCalendarEvent(token, link.externalEventId);
    if (!event) return null;
    const { colors, handColors } = await calendarColorSettingsFor(tenantId);
    return respectedOwnColor(colorMarksOf(event), colorContextOf(colors, handColors))?.colorId ?? null;
  } catch (err) {
    console.error("[calendar-sync] Could not read the event's color:", err instanceof Error ? err.message : "error");
    return null;
  }
}

/**
 * Removes the mirror event of a linked appointment. Returns false only when the provider call
 * failed, so the caller can keep the link for a retry.
 */
export async function syncCalendarDelete(tenantId: string, link: SyncTarget): Promise<boolean> {
  // The event of an imported visit belongs to the business: never deleted (#189). Callers keep the link.
  if (isImported(link)) return true;
  if (!link.externalProvider || !link.externalEventId) return true;
  try {
    const token = await getAppToken(tenantId, link.externalProvider);
    // No usable token: the event was NOT removed. Keep the link so a later run can retry.
    if (!token) {
      console.error("[calendar-sync] No valid token; calendar event not removed:", link.externalProvider);
      return false;
    }

    if (link.externalProvider === "GOOGLE") {
      await deleteCalendarEvent(token, link.externalEventId);
    } else {
      await deleteMicrosoftEvent(token, link.externalEventId);
    }
    return true;
  } catch (err) {
    console.error("[calendar-sync] Could not delete calendar event:", err);
    return false;
  }
}

/**
 * Marks the mirror event of a confirmed visit (the business color in Google, a category in Outlook), or removes the
 * mark. What the business set by hand stays. Best effort: it never fails the confirmation. An imported visit's event is never written (#189).
 */
export async function syncCalendarConfirmed(
  tenantId: string,
  link: SyncTarget,
  mark: { confirmed: boolean; primaryColor: string | null; label: string; ourLabels: readonly string[] },
): Promise<void> {
  if (isImported(link) || !link.externalProvider || !link.externalEventId) return;
  try {
    const token = await getAppToken(tenantId, link.externalProvider);
    if (!token) return;
    if (link.externalProvider === "GOOGLE") {
      const event = await getCalendarEvent(token, link.externalEventId);
      if (!event) return;
      // The chosen confirmed color, else the brand's tone skipping the cancel and visits' colors (owner, fb-215 and
      // v12); unconfirmed, back to the visits' color. A respected own color stays (plan color-de-cita).
      const { colors, handColors } = await calendarColorSettingsFor(tenantId);
      const ours = confirmedColorFor(mark.primaryColor, colors);
      const patch = confirmColorPatch(colorMarksOf(event), ours, mark.confirmed, colorContextOf(colors, handColors));
      if (patch) await setCalendarEventColor(token, link.externalEventId, patch);
    } else {
      const current = await getMicrosoftEventCategories(token, link.externalEventId);
      const next = categoriesChange(current, mark.label, mark.ourLabels, mark.confirmed);
      if (next) await setMicrosoftEventCategories(token, link.externalEventId, next);
    }
  } catch (err) {
    console.error("[calendar-sync] Could not mark the calendar event:", err instanceof Error ? err.message : "error");
  }
}
