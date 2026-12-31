// src/lib/appointment-import-data.ts
// Ticket #201: the database and calendar side of "import from your calendar". Every query is limited by the
// tenantId the route took from the session; the calendar is only ever read (GET), and only the main calendar.
import { effectiveTiming } from "@/lib/reminders";
import { prisma } from "@/lib/db";
import { TEAM_BOOKABLE_WHERE } from "@/lib/bookable";
import { createAppointment } from "@/lib/appointments-service";
import { ACTIVE_APPOINTMENT_STATUSES } from "@/lib/bot";
import { addClinicDays, clinicDateKeyOf, clinicDateTime } from "@/lib/clinic-time";
import { getAppToken, getConnectedProvider } from "@/lib/connected-apps";
import { fetchEventPages, type CalendarFetch } from "@/lib/google-event-pages";
import { importAvailable, isPlaceholderAccount } from "@/lib/import-access";
import { overlapsShownEvent, type AppBusy } from "@/lib/import-view";
import { guestEmailFor } from "@/lib/patient-intake";
import { getKnownPatient } from "@/lib/patients";
import { loadTeamNumbers } from "@/lib/team-numbers-data";
import { usableTimeZone } from "@/lib/tenant-time-zone";
import { minorsPolicyOf, type MinorsPolicy } from "@/lib/minors-policy";
import type { ImportCoreDeps } from "@/lib/appointment-import";

const GOOGLE_CALENDAR_API = "https://www.googleapis.com/calendar/v3";
const DAY_MS = 86_400_000;

export interface ImportTenant {
  readonly id: string;
  readonly timeZone: string;
  readonly reminderLeadMinutes: number;
  readonly whatsappNumber: string | null;
  /** Minors policy (#177): import warns, never blocks. */
  readonly minorsPolicy: MinorsPolicy;
}

/** The business when the import is on for it; null when it is off (the screen and the routes do not exist). */
export async function loadImportTenant(tenantId: string): Promise<ImportTenant | null> {
  const [tenant, google] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, isBookingEnabled: true, timeZone: true, reminderLeadMinutes: true, confirmationRequired: true, confirmationLeadMinutes: true, whatsappNumber: true, minorsPolicy: true },
    }),
    getConnectedProvider(tenantId, ["GOOGLE"]),
  ]);
  if (!tenant) return null;
  const on = importAvailable({
    isBookingEnabled: tenant.isBookingEnabled,
    hasGoogleCalendar: google === "GOOGLE",
  });
  if (!on) return null;
  return {
    id: tenant.id,
    timeZone: usableTimeZone(tenant.timeZone),
    // The time of the reminder as the job uses it.
    reminderLeadMinutes: effectiveTiming(tenant).reminderLeadMinutes,
    whatsappNumber: tenant.whatsappNumber,
    minorsPolicy: minorsPolicyOf(tenant.minorsPolicy),
  };
}

/** A usable read permission for the business's Google calendar, or null. */
export function importCalendarToken(tenantId: string): Promise<string | null> {
  return getAppToken(tenantId, "GOOGLE");
}

/** The services the team can book (visible or not), for the service column. */
export function importServices(tenantId: string) {
  return prisma.product.findMany({
    where: { tenantId, deletedAt: null, ...TEAM_BOOKABLE_WHERE },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

/** Events of these ids that some visit of the business links, in any status and also deleted (never imported again). */
export async function linkedEventIdsFor(tenantId: string, eventIds: readonly string[]): Promise<Set<string>> {
  const ids = Array.from(new Set(eventIds.filter(Boolean)));
  if (ids.length === 0) return new Set();
  // soft-delete: includes deleted (a deleted imported visit keeps its link and its event never comes back as pending)
  const rows = await prisma.appointment.findMany({
    where: { tenantId, externalProvider: "GOOGLE", externalEventId: { in: ids } },
    select: { externalEventId: true },
  });
  return new Set(rows.flatMap((r) => (r.externalEventId ? [r.externalEventId] : [])));
}

/** Active, not deleted visits of the app in a range, as busy time for the overlap warning. */
export async function appBusyBetween(tenantId: string, from: Date, to: Date): Promise<AppBusy[]> {
  const visits = await prisma.appointment.findMany({
    where: {
      tenantId,
      deletedAt: null,
      status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
      // A visit that starts up to a day before the range can still reach into it.
      appointmentDate: { gte: new Date(from.getTime() - DAY_MS), lt: to },
    },
    select: { appointmentDate: true, durationMinutes: true, externalEventId: true },
  });
  return visits.map((v) => ({
    start: v.appointmentDate.getTime(),
    end: v.appointmentDate.getTime() + v.durationMinutes * 60_000,
    externalEventId: v.externalEventId,
  }));
}

/** The business's own numbers: profile, connected line and active staff (ticket #148 rule). */
async function teamNumbersOf(tenant: ImportTenant): Promise<(string | null)[]> {
  const [line, staff] = await Promise.all([
    prisma.connectedApp.findFirst({ where: { tenantId: tenant.id, provider: "WHATSAPP" }, select: { waPhoneNumber: true } }),
    loadTeamNumbers(tenant.id),
  ]);
  return [tenant.whatsappNumber, line?.waPhoneNumber ?? null, ...staff];
}

/** One event of the main calendar as it is now; null when Google says it is gone. Other failures are thrown. */
async function readEvent(fetchFn: CalendarFetch, token: string, eventId: string): Promise<any | null> {
  const reply = await fetchFn(`${GOOGLE_CALENDAR_API}/calendars/primary/events/${encodeURIComponent(eventId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (reply.status === 404 || reply.status === 410) return null;
  if (!reply.ok) throw new Error(`calendar read failed (${reply.status})`);
  return reply.json();
}

/** The main calendar's events of one business day, read once per day of a batch. */
function dayEventsReader(fetchFn: CalendarFetch, token: string, zone: string) {
  const days = new Map<string, Promise<any[]>>();
  return (start: Date): Promise<any[]> => {
    const day = clinicDateKeyOf(start, zone);
    if (!days.has(day)) {
      const timeMin = clinicDateTime(day, "00:00", zone);
      const timeMax = clinicDateTime(addClinicDays(day, 1), "00:00", zone);
      days.set(
        day,
        fetchEventPages({ fetch: fetchFn, accessToken: token, calendarId: "primary", timeMin, timeMax }).then((r) => {
          if (r.failure) throw new Error(`calendar day read failed (${r.failure.status})`);
          return r.items;
        })
      );
    }
    return days.get(day) as Promise<any[]>;
  };
}

export function realImportDeps(tenant: ImportTenant, token: string, fetchFn: CalendarFetch = fetch): ImportCoreDeps {
  const dayEvents = dayEventsReader(fetchFn, token, tenant.timeZone);
  return {
    readEvent: (eventId) => readEvent(fetchFn, token, eventId),
    linkedEventIds: (ids) => linkedEventIdsFor(tenant.id, ids),
    serviceIds: async () => new Set((await importServices(tenant.id)).map((p) => p.id)),
    teamNumbers: () => teamNumbersOf(tenant),
    knownPatient: async (phoneKey) => {
      const known = await getKnownPatient(tenant.id, phoneKey);
      return known ? { name: known.name } : null;
    },
    overlapsFor: async (start, end, eventId) => {
      const [app, events] = await Promise.all([appBusyBetween(tenant.id, start, end), dayEvents(start)]);
      return {
        app: app.some((b) => b.externalEventId !== eventId && b.start < end.getTime() && start.getTime() < b.end),
        calendar: overlapsShownEvent(events, eventId, start, end),
      };
    },
    // One guest account per phone, like the panel; upsert so two imports at once never collide. Only the app's own
    // placeholder account is used (isPlaceholderAccount); any other fails the row.
    guestUserId: async (phoneKey, name) => {
      const email = guestEmailFor(phoneKey);
      const user = await prisma.user.upsert({
        where: { tenantId_email: { tenantId: tenant.id, email } },
        create: { tenantId: tenant.id, email, name, role: "CUSTOMER" },
        update: {},
        select: { id: true, role: true, passwordHash: true },
      });
      if (!isPlaceholderAccount(user)) throw new Error("The phone's account is not a placeholder");
      return user.id;
    },
    create: (input) => createAppointment(input),
  };
}

export interface CalendarColors {
  /** Google's event color number → its background color. */
  readonly event: Readonly<Record<string, string>>;
  /** The main calendar's own color (events with no color of their own). */
  readonly calendar: string | null;
}

const HEX = /^#[0-9a-f]{6}$/i;

/** The colors this account uses, read from Google (never written in the code). A failed read gives no colors. */
export async function calendarColors(fetchFn: CalendarFetch, token: string): Promise<CalendarColors> {
  const headers = { Authorization: `Bearer ${token}` };
  const [palette, primary] = await Promise.all([
    fetchFn(`${GOOGLE_CALENDAR_API}/colors`, { headers }).then((r) => (r.ok ? r.json() : null), () => null),
    fetchFn(`${GOOGLE_CALENDAR_API}/users/me/calendarList/primary`, { headers }).then((r) => (r.ok ? r.json() : null), () => null),
  ]);
  const event = Object.fromEntries(
    Object.entries((palette?.event ?? {}) as Record<string, { background?: unknown }>).flatMap(([id, c]) =>
      typeof c?.background === "string" && HEX.test(c.background) ? [[id, c.background]] : []
    )
  );
  const own = primary?.backgroundColor;
  return { event, calendar: typeof own === "string" && HEX.test(own) ? own : null };
}
