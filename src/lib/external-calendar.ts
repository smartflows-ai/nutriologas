// src/lib/external-calendar.ts
// Unified external calendar helper (Google Calendar & Microsoft Outlook)
import { getAppToken, getConnectedProvider } from "@/lib/connected-apps";
import { linkKey } from "@/lib/calendar-sync";
import { listGoogleCalendarEvents } from "@/lib/google-event-pages";
import { driftedImportEvents, hiddenImportEvents, linkedImportEvents, mismatchedImportEvents } from "@/lib/calendar-import-rule";
import { importLinksFor } from "@/lib/calendar-import-data";
import { CANCELLED_IN_CALENDAR, calendarEventStatus, type CalendarEventStatus } from "@/lib/agenda-calendar-rows";
import { cancelSettingFor } from "@/lib/calendar-cancel-data";
import { agendaCancelMarks, isPrimaryCalendar } from "@/lib/calendar-cancel-rule";
import { googleAllDaySpan, outlookAllDaySpan, type AllDaySpan } from "@/lib/calendar-all-day";
import { colorMarksOf, type ColorMarks } from "@/lib/visit-own-color";

/** The external rows, and the color and marks of every event on the primary Google calendar (plan color-de-cita). */
export interface ExternalAgenda {
  readonly items: ExternalAppointmentItem[];
  /** By event id; null when Google was not read (Outlook, no connection, a failure): no color is shown. */
  readonly eventMarks: ReadonlyMap<string, ColorMarks> | null;
  /**
   * The status, start and end of every event on the primary Google calendar, by id, read before any row is hidden
   * (#245): a visit made in the app compares its own event with these. Null when Google was not read.
   */
  readonly eventFacts: ReadonlyMap<string, PrimaryEventFacts> | null;
}

/** What the warning of a visit made in the app reads from its event (src/lib/native-calendar-mismatch.ts). */
export interface PrimaryEventFacts {
  readonly status?: string;
  readonly start?: { readonly dateTime?: string; readonly date?: string };
  readonly end?: { readonly dateTime?: string; readonly date?: string };
}

export interface ExternalAppointmentItem {
  id: string;
  source: "google" | "microsoft";
  externalEventId: string; // raw id in the external calendar
  tenantId: string;
  userId: string;
  productId: string;
  customerName: string;
  customerPhone: string | null;
  appointmentDate: string;
  durationMinutes: number;
  notes: string | null;
  internalNotes: string | null;
  /** Never a visit status (#210): an event only says whether its calendar cancelled it. */
  status: CalendarEventStatus;
  createdAt: string;
  htmlLink?: string;
  /** An imported visit links this event but it is not its exact double (#189): shown, it holds its hour. */
  importLinked?: boolean;
  /** That event was changed in Google after the import (a mark for #189 part 2). */
  importDrift?: boolean;
  /** A live imported visit links this event at another time: labelled "No coincide con la cita" (plan v14, Q28). */
  importMismatch?: boolean;
  /** #225: on a mismatched event, the id of its visit (the range read sends the visit as importVisit). */
  importVisitId?: string;
  /** #225: on a mismatched event, its real end (durationMinutes is rounded up to 15 for the list). */
  importEventEnd?: string;
  /** An all-day event's own dates (#225): the agenda calendar paints it in its all-day row. */
  allDay?: AllDaySpan;
  /** The event is on the business's main calendar, the only one the import reads (#225 "Importar"). Google only. */
  onPrimary?: boolean;
  product: {
    id: string;
    name: string;
    price: number;
    durationMinutes: number | null;
    category: string | null;
  };
  user: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
  };
}

export async function fetchExternalAppointments(
  tenantId: string,
  timeMin?: string,
  timeMax?: string
): Promise<ExternalAppointmentItem[]> {
  return (await fetchExternalAgenda(tenantId, timeMin, timeMax)).items;
}

/** The same rows, with the color of each event on the primary Google calendar, read before any row is hidden. */
export async function fetchExternalAgenda(tenantId: string, timeMin?: string, timeMax?: string): Promise<ExternalAgenda> {
  const none: ExternalAgenda = { items: [], eventMarks: null, eventFacts: null };
  try {
    const provider = await getConnectedProvider(tenantId, ["GOOGLE", "MICROSOFT"]);
    if (!provider) return none;

    const accessToken = await getAppToken(tenantId, provider);
    if (!accessToken) return none;

    // Default time range: 3 months past to 3 months future
    const now = new Date();
    const min = timeMin || new Date(now.getTime() - 90 * 86400000).toISOString();
    const max = timeMax || new Date(now.getTime() + 90 * 86400000).toISOString();

    if (provider === "GOOGLE") {
      const google = await fetchGoogleCalendarAppointments(tenantId, accessToken, min, max);
      // The color goes with its visit (plan color-de-cita, arch 6): read here, before linked events are hidden.
      return {
        items: await withoutImportedEvents(tenantId, google),
        eventMarks: primaryEventMarks(google),
        eventFacts: primaryEventFacts(google),
      };
    }
    return { items: await fetchMicrosoftCalendarAppointments(tenantId, accessToken, min, max), eventMarks: null, eventFacts: null };
  } catch (err) {
    console.warn("[fetchExternalAppointments] Error loading external appointments:", err);
    return none;
  }
}

/** The color and our marks of each event on the primary calendar, the only one the app writes. */
function primaryEventMarks(items: GoogleItem[]): Map<string, ColorMarks> {
  return new Map(
    items.flatMap((item) => {
      const event = item._event as { onPrimary?: boolean; colorId?: string | null; marks?: Record<string, unknown> | null } | undefined;
      if (!event?.onPrimary) return [];
      return [[item.externalEventId, colorMarksOf({ colorId: event.colorId, extendedProperties: { private: event.marks } })] as const];
    }),
  );
}

/** The time and status of each event on the primary calendar, the only one the app writes (#245). */
function primaryEventFacts(items: GoogleItem[]): Map<string, PrimaryEventFacts> {
  return new Map(
    items.flatMap((item) => {
      const event = item._event as ({ onPrimary?: boolean } & PrimaryEventFacts) | undefined;
      if (!event?.onPrimary) return [];
      return [[item.externalEventId, { status: event.status, start: event.start, end: event.end }] as const];
    }),
  );
}

type GoogleItem = ExternalAppointmentItem & { _event?: unknown };

/** The mark of a mismatched event, with what its two fixes need (#225): its visit and its real end. */
function mismatchFieldsOf(event: any, visitId: string | undefined) {
  const end = typeof event?.end?.dateTime === "string" ? new Date(event.end.dateTime) : null;
  return {
    importMismatch: true as const,
    ...(visitId ? { importVisitId: visitId } : {}),
    ...(end && !Number.isNaN(end.getTime()) ? { importEventEnd: end.toISOString() } : {}),
  };
}

/**
 * The calendar rules (#189, owner 30-nov): the event of an imported visit is hidden only while it is the visit's exact
 * double. Deleted or moved in the app, the event shows and holds its hour. Cancelled (P12, owner 18-dic, reverses
 * 30-nov for this case): the event is hidden behind the visit's own card and its hour is free, and with "Mantener con color" an event no
 * visit links in the cancel color reads "Cancelado en tu calendario". The raw event fields are dropped.
 */
async function withoutImportedEvents(tenantId: string, items: GoogleItem[]): Promise<ExternalAppointmentItem[]> {
  const events = items.map((item) => item._event);
  let links: Awaited<ReturnType<typeof importLinksFor>> = [];
  try {
    links = await importLinksFor(tenantId, "GOOGLE", items.map((item) => item.externalEventId));
  } catch (err) {
    console.warn("[Google Calendar] Could not read imported links; showing every event:", err);
  }
  const hidden = hiddenImportEvents("GOOGLE", events, links);
  const linked = linkedImportEvents("GOOGLE", events, links);
  const drifted = driftedImportEvents("GOOGLE", events, links);
  const mismatched = mismatchedImportEvents("GOOGLE", events, links);
  // A mismatch is only marked for a live visit, so the live link names it (#225).
  const visitIdByEvent = new Map(
    links.flatMap((link) => (link.deletedAt === null && link.id && link.externalEventId ? [[link.externalEventId, link.id] as const] : [])),
  );
  const marks = agendaCancelMarks(
    await cancelSettingFor(tenantId),
    events.map((event: any) => ({ id: event.id, colorId: event.colorId ?? null, onPrimary: event.onPrimary === true })),
    links.filter((link) => link.deletedAt === null),
  );
  return items.flatMap(({ _event, ...item }) => {
    const key = linkKey("GOOGLE", item.externalEventId);
    if (hidden.has(key) || marks.freedByState.has(item.externalEventId)) return [];
    if (marks.paintedCancelled.has(item.externalEventId)) return [{ ...item, status: CANCELLED_IN_CALENDAR }];
    if (!linked.has(key)) return [item];
    return [
      {
        ...item,
        importLinked: true,
        ...(drifted.has(key) ? { importDrift: true } : {}),
        ...(mismatched.has(key) ? mismatchFieldsOf(_event, visitIdByEvent.get(item.externalEventId)) : {}),
      },
    ];
  });
}

async function fetchGoogleCalendarAppointments(
  tenantId: string,
  accessToken: string,
  timeMin: string,
  timeMax: string
): Promise<GoogleItem[]> {
  // Every page of every calendar (ticket #198): one page of 100 hid the end of a busy month.
  const { items: allItems, primaryCalEmail, truncated } = await listGoogleCalendarEvents({
    fetch,
    accessToken,
    timeMin,
    timeMax,
  });
  if (truncated) {
    console.warn(`[Google Calendar] Page cap reached for tenant ${tenantId}: later events are not shown.`);
  }

  return allItems.map((item: any) => {
    const isAllDay = !!item.start?.date;
    const startStr = isAllDay ? `${item.start.date}T09:00:00.000Z` : (item.start?.dateTime || new Date().toISOString());
    const endStr = isAllDay ? `${item.end?.date}T10:00:00.000Z` : (item.end?.dateTime || startStr);
    const startDate = new Date(startStr);
    const endDate = new Date(endStr);
    const durationMinutes = Math.max(15, Math.round((endDate.getTime() - startDate.getTime()) / 60000)) || 30;

    // Past or future, an event is not a visit (#210): no "confirmed" or "completed" until it is imported.
    const status = calendarEventStatus({ cancelled: item.status === "cancelled" });

    // Extract patient name or attendee name
    const attendee = item.attendees?.find((a: any) => !a.self) || item.attendees?.[0];
    const customerName = attendee?.displayName || item.summary || "Cita de Google Calendar";
    const customerEmail = attendee?.email || item.creator?.email || primaryCalEmail || "";

    // Extract phone if mentioned in description
    let phone: string | null = null;
    if (item.description) {
      const match = item.description.match(/(?:Tel|WhatsApp|Cel|Teléfono)?[:\s]*([+0-9]{8,15})/i);
      if (match) phone = match[1];
    }

    return {
      id: `google_${item.id}`,
      source: "google",
      externalEventId: item.id,
      // The raw fields the import rule reads (#189); removed before the item leaves this module.
      _event: {
        id: item.id,
        status: item.status,
        updated: item.updated,
        start: item.start,
        end: item.end,
        colorId: item.colorId ?? null,
        onPrimary: isPrimaryCalendar(item._calendarId, primaryCalEmail),
        // Our hidden color marks (plan color-de-cita): who put the color.
        marks: item.extendedProperties?.private ?? null,
      },
      tenantId,
      userId: `ext_google_${item.id}`,
      productId: `ext_google`,
      customerName,
      customerPhone: phone,
      appointmentDate: startDate.toISOString(),
      durationMinutes,
      notes: item.description || (item.summary ? `Evento: ${item.summary}` : null),
      internalNotes: item.location ? `Ubicación: ${item.location}` : null,
      status,
      createdAt: item.created || startDate.toISOString(),
      htmlLink: item.htmlLink || undefined,
      allDay: googleAllDaySpan(item) ?? undefined,
      onPrimary: isPrimaryCalendar(item._calendarId, primaryCalEmail),
      product: {
        id: `ext_google`,
        name: item.summary || "Evento Google Calendar",
        price: 0,
        durationMinutes,
        category: "Google Calendar",
      },
      user: {
        id: `ext_google_${item.id}`,
        name: customerName,
        email: customerEmail,
        image: null,
      },
    };
  });
}

async function fetchMicrosoftCalendarAppointments(
  tenantId: string,
  accessToken: string,
  timeMin: string,
  timeMax: string
): Promise<ExternalAppointmentItem[]> {
  try {
    const res = await fetch(
      `https://graph.microsoft.com/v1.0/me/calendarView?` +
      new URLSearchParams({
        startDateTime: timeMin,
        endDateTime: timeMax,
        $top: "200",
        $orderby: "start/dateTime",
      }).toString(),
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );

    if (!res.ok) return [];

    const data = await res.json();
    const items: any[] = data.value ?? [];

    return items.map((item: any) => {
      const isAllDay = item.isAllDay ?? false;
      const startStr = item.start?.dateTime
        ? (item.start.dateTime.endsWith("Z") ? item.start.dateTime : `${item.start.dateTime}Z`)
        : new Date().toISOString();
      const endStr = item.end?.dateTime
        ? (item.end.dateTime.endsWith("Z") ? item.end.dateTime : `${item.end.dateTime}Z`)
        : startStr;
      const startDate = new Date(startStr);
      const endDate = new Date(endStr);
      const durationMinutes = Math.max(15, Math.round((endDate.getTime() - startDate.getTime()) / 60000)) || 30;

      // Same rule as Google (#210): the calendar's own cancel mark is the only status an event carries.
      const status = calendarEventStatus({ cancelled: item.isCancelled === true });

      const customerName = item.subject || "Cita de Outlook";

      return {
        id: `ms_${item.id}`,
        source: "microsoft",
        externalEventId: item.id,
        tenantId,
        userId: `ext_ms_${item.id}`,
        productId: `ext_ms`,
        customerName,
        customerPhone: null,
        appointmentDate: startDate.toISOString(),
        durationMinutes,
        notes: item.bodyPreview || null,
        internalNotes: item.location?.displayName ? `Ubicación: ${item.location.displayName}` : null,
        status,
        createdAt: item.createdDateTime || startDate.toISOString(),
        htmlLink: item.webLink || undefined,
        allDay: outlookAllDaySpan(item) ?? undefined,
        product: {
          id: `ext_ms`,
          name: item.subject || "Evento Outlook",
          price: 0,
          durationMinutes,
          category: "Outlook Calendar",
        },
        user: {
          id: `ext_ms_${item.id}`,
          name: customerName,
          email: item.organizer?.emailAddress?.address || "",
          image: null,
        },
      };
    });
  } catch (err) {
    console.warn("[Microsoft Calendar] Error fetching events:", err);
    return [];
  }
}

/**
 * Drops external events that a native appointment already mirrors, so each booking shows once.
 */
export function dropLinkedExternal<T extends { source: "google" | "microsoft"; externalEventId: string; importLinked?: boolean }>(
  items: T[],
  linked: Set<string>
): T[] {
  return items.filter((item) => {
    // An imported visit's event that is not its exact double shows and holds its hour (#189).
    if (item.importLinked) return true;
    const provider = item.source === "google" ? "GOOGLE" : "MICROSOFT";
    return !linked.has(linkKey(provider, item.externalEventId));
  });
}
